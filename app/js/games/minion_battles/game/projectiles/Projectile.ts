/**
 * Projectile - Moves in a straight line (or a constant-turn arc, see `turnRate`), collides with enemy units.
 *
 * Created by abilities (e.g. ThrowKnife). Travels a fixed distance,
 * dealing damage to the first enemy hit, then deactivating.
 */

import { attackInjuryOptions } from '../units/injury';
import { GameObject, generateGameObjectId } from '../GameObject';
import { Effect } from '../effects/Effect';
import type { TeamId } from '../teams';
import { canHit, cloneHitRule, parseHitRuleFromJSON, type HitRule } from '../hitRule';
import type { Unit } from '../units/Unit';
import { compareHitPriority, isBetterHitPick } from '../units/hitPriority';
import type { EventBus } from '../EventBus';
import { canAttackBeBlocked, dealAttackDamage, getBlockingArcForUnit, executeBlock } from '../../abilities/blockingHelpers';
import { getAbility } from '../../abilities/AbilityRegistry';
import { applyProjectileHitStop, applyUnitHitPause, resolveHitImpactSeconds } from '../../buffs/hitPause';
import { AbilityEventType, type AttackBlockedInfo } from '../../abilities/Ability';
import { getModifiedAbilityDamage } from '../../abilities/damageModifiers';
import { triggerAbilityEventFromAttack, triggerAbilityEventFromProjectileExpiry } from '../../abilities/events';
import {
    applyDirectionalKnockback,
    DEFAULT_REEL_DURATION_SEC,
    DEFAULT_REEL_MAX_DISTANCE_PX,
    knockbackCtxFromEngine,
    resolveHitKnockbackDirection,
    resolveReelLanding,
    tryApplyAimedKnockbackByTier,
    type KnockbackDirectionStrategy,
} from '../../crowdControl/knockbackKeywords';
import { baseTerrainOf, terrainListIncludes, TERRAIN_PROPERTIES, TerrainType } from '../../terrain/TerrainType';
import type { TerrainManager } from '../../terrain/TerrainManager';
import type { ProjectileModifierId } from './ProjectileTravelModifiers';
import { isTraversableByModifiers, shouldCountTraversalDistance } from './ProjectileTravelModifiers';
import type { SpriteProjectileConfig } from './projectile_defs';
import type { ProjectileParticleTrailDef } from '../effects/projectileParticleTrails';
import type { VisualEffectDef } from '../effects/visualEffectDef';
import type { EngineContext } from '../EngineContext';
import { applyVisualEffectDefs } from '../effects/applyVisualEffectDefs';
import { FIXED_DT, MAX_HELD_PROJECTILE_SECONDS } from '../gameConstants';
import { resolveTempo, type TimeModifier } from '../time/TimeModifier';
import { MAX_PIECE_TRAVEL_PX, MAX_STEP_PIECES_PER_TICK } from '../time/timeConstants';
import {
    cloneProjectileBuff,
    isProjectileBuffExpired,
    type ProjectileBuff,
} from './ProjectileBuff';
import { cellsAlongSegment } from '../../abilities/tileAreaHelpers';
import { bulletTrailSpawnRadius, DEFAULT_BULLET_TRAIL_RADIUS } from '../effect_defs/bulletTrail';
import { clearTerrainEffects, type TerrainClearSpec } from '../terrainEffects/terrainClearing';
import type { TerrainLayerManager } from '../TerrainLayerManager';
import { turnStep } from './projectileCurve';
import { getProjectileDef } from './projectile_defs';
import {
    cloneRadiusOverFlight,
    parseRadiusOverFlight,
    projectileFlightProgress,
    radiusAtFlightProgress,
    type ProjectileRadiusOverFlight,
} from './projectileRadiusCurve';
import {
    cloneGravityWellState,
    createGravityWellState,
    parseGravityWellState,
    tickProjectileGravityWell,
    type ProjectileGravityWell,
    type ProjectileGravityWellState,
} from './projectileGravityWell';

/** Identifies the cast that is holding a projectile before launch. */
export interface ProjectileHolder {
    unitId: string;
    abilityId: string;
}

/**
 * What happens to a projectile once it has used up its damaging hits.
 * - `stop`: deactivates on the hit that uses the last damaging hit.
 * - `passThrough`: keeps flying, no longer collides with anything, until max distance.
 * - `knockbackOnly`: keeps flying, and knocks back (no damage) every further unit it overlaps.
 */
export type ProjectileOverflowPolicy = 'stop' | 'passThrough' | 'knockbackOnly';

/**
 * After a projectile reaches its travel end, it stays put and pulses damage, then expires.
 * The first pulse is the moment it arrives. Later pulses are `pulseIntervalSec` apart.
 * `durationSec / pulseIntervalSec` pulses of `damageFraction` should add up to one extra copy of its damage.
 * Collision radius grows by `radiusScale` for the whole stay (the renderer scales the visual to match).
 * Serialized, so a checkpoint mid-stay resumes the same pulses.
 */
export interface ProjectileStation {
    durationSec: number;
    pulseIntervalSec: number;
    /** Fraction of the projectile's (modified) damage dealt on each pulse. */
    damageFraction: number;
    /** Collision and drawn size while stationed, relative to the radius it flew with. */
    radiusScale: number;
}

/** {@link ProjectileStation} plus the time already spent sitting. */
interface ProjectileStationState extends ProjectileStation {
    elapsed: number;
    pulses: number;
    started: boolean;
    /** Radius before {@link ProjectileStation.radiusScale} was applied. 0 until the stay begins. */
    baseRadius: number;
}

/** How a projectile hits: how many units take damage, what happens after, and the hit knockback. */
export interface ProjectileHitPolicy {
    /** Units that take damage before overflow applies. */
    damagingHits: number;
    overflow: ProjectileOverflowPolicy;
    /** Knockback applied to every unit the projectile hits (damaging or overflow). */
    knockback?: { tier: number; direction: KnockbackDirectionStrategy };
}

/** Legacy constructor options that `hitPolicy` replaces. See `hitPolicyFromLegacyOptions`. */
export interface LegacyProjectileHitOptions {
    /** Maps to `damagingHits = pierce + 1`. */
    pierce?: number;
    /** Maps to `overflow: 'passThrough'` (when `knockbackBeyondMaxHits` is not set). */
    continueAfterMaxHits?: boolean;
    /** Maps to `overflow: 'knockbackOnly'`. Overrides `continueAfterMaxHits`. */
    knockbackBeyondMaxHits?: boolean;
    /** Maps to `knockback.tier`. Ignored when 0 or unset (no knockback). */
    knockbackTier?: number;
    /** Maps to `knockback.direction`: 'side45' becomes `sideOfTravel` at 45 degrees; 'forward' is `travel`. */
    knockbackMode?: 'forward' | 'side45';
}

/**
 * Deprecated mapping from the old boolean/number constructor options onto a `ProjectileHitPolicy`.
 * Every existing projectile keeps its behaviour through this mapping.
 *
 * - `damagingHits` = `pierce + 1`.
 * - `overflow` = `knockbackOnly` if `knockbackBeyondMaxHits`, else `passThrough` if
 *   `continueAfterMaxHits`, else `stop`.
 * - `knockback` is set only when `knockbackTier` is truthy. The direction is `sideOfTravel` 45 for
 *   `knockbackMode: 'side45'`, and `travel` otherwise.
 */
export function hitPolicyFromLegacyOptions(options: LegacyProjectileHitOptions): ProjectileHitPolicy {
    const overflow: ProjectileOverflowPolicy = options.knockbackBeyondMaxHits
        ? 'knockbackOnly'
        : options.continueAfterMaxHits
            ? 'passThrough'
            : 'stop';
    const policy: ProjectileHitPolicy = {
        damagingHits: (options.pierce ?? 0) + 1,
        overflow,
    };
    if (options.knockbackTier) {
        policy.knockback = {
            tier: options.knockbackTier,
            direction: options.knockbackMode === 'side45'
                ? { kind: 'sideOfTravel', angleDeg: 45 }
                : { kind: 'travel' },
        };
    }
    return policy;
}

function cloneHitPolicy(policy: ProjectileHitPolicy): ProjectileHitPolicy {
    return {
        damagingHits: policy.damagingHits,
        overflow: policy.overflow,
        ...(policy.knockback
            ? { knockback: { tier: policy.knockback.tier, direction: { ...policy.knockback.direction } } }
            : {}),
    };
}

/** Ground/air effects a projectile erases from the tiles it sweeps over. */
export interface ProjectileTerrainClear {
    spec: TerrainClearSpec;
    /** Sweep half-width in px. Default: the projectile's `radius`. */
    sweepWidth?: number;
}

function cloneTerrainClear(clear: ProjectileTerrainClear): ProjectileTerrainClear {
    const { spec } = clear;
    return {
        spec: {
            layers: [...spec.layers],
            ...(spec.effectTypes ? { effectTypes: [...spec.effectTypes] } : {}),
            ...(spec.excludeEffectTypes ? { excludeEffectTypes: [...spec.excludeEffectTypes] } : {}),
            ...(spec.teams
                ? {
                    teams: {
                        ...(spec.teams.include ? { include: [...spec.teams.include] } : {}),
                        ...(spec.teams.exclude ? { exclude: [...spec.teams.exclude] } : {}),
                    },
                }
                : {}),
        },
        ...(clear.sweepWidth !== undefined ? { sweepWidth: clear.sweepWidth } : {}),
    };
}

/**
 * `sourceUnitId` of a projectile nobody shot (a trap in a wall). It is no unit's id: nobody gets the credit, the
 * resources, the hitstop or the retaliation for what it does, and the hit names no source unit.
 */
export const NOBODY_UNIT_ID = '';

export class Projectile extends GameObject {
    velocityX: number;
    velocityY: number;
    /**
     * Constant turn rate in rad/s (positive = counter-clockwise on screen, see `projectileCurve.ts`).
     * Non-zero makes the projectile fly a circular arc: each move follows the exact arc for its own dt,
     * so the path does not depend on how a tick is split. 0 = straight (the original code path).
     * A bounce resets it to 0. Serialized when non-zero.
     */
    turnRate: number = 0;
    damage: number;
    /** Dealt instead of `damage` to units no player controls. Absent = everybody takes `damage`. Serialized when set. */
    creatureDamage?: number;
    sourceTeamId: TeamId;
    /** Who shot it; {@link NOBODY_UNIT_ID} when nobody did. */
    sourceUnitId: string;
    /** Ability ID that created this projectile (e.g. throw_knife, 0001). Used to call that ability's onAttackBlocked when blocked. */
    sourceAbilityId: string;
    maxDistance: number;
    distanceTraveled: number = 0;
    /**
     * Set by a move that reached `maxDistance`: the projectile sits exactly at the end of its range and
     * expires once that step's collision check has run (`finishRangeExpiry`). Never outlives a step.
     */
    private reachedMaxDistance = false;
    radius: number = 5;
    /**
     * Hit-detection shape. 'circle' (default) collides via `radius` around the current point.
     * 'rect' sweeps a rectangular slice each tick from the previous tick's position to the
     * current one, with a width interpolated between `rectStartWidth` and `rectEndWidth` by
     * travel progress (distanceTraveled / maxDistance) — e.g. Burst's growing cone wave.
     */
    hitShape: 'circle' | 'rect' = 'circle';
    /** For hitShape 'rect': perpendicular width at spawn / at max distance. */
    rectStartWidth?: number;
    rectEndWidth?: number;
    /** For hitShape 'rect': position at the start of the current tick's movement (set each update()). */
    frameStartX: number;
    frameStartY: number;
    /** Optional visual trail type (e.g. 'bullet'). When set, update() will spawn matching effects as the projectile moves. */
    trailType?: 'bullet';
    /** Projectile look variant — key into the projectile def registry. */
    projectileType: string;
    /** Optional render-only arc apex height (px), set by the launching ability's CastBehaviour. */
    arcHeight?: number;
    /** Optional render-only spin speed (degrees/sec), set by the launching ability's CastBehaviour. */
    rotationSpeed?: number;
    /** Current accumulated visual rotation (degrees), driven by `rotationSpeed` each update(). */
    rotation: number = 0;
    /** Sprite-based config for sprite_projectile type. Travels with the instance and is serialized. */
    spriteConfig?: SpriteProjectileConfig;
    /** Render-only particles shed in flight (e.g. spirit motes). Travels with the instance and is serialized. */
    particleTrail?: ProjectileParticleTrailDef;
    /** Optional behavior modifiers (e.g. stonephase terrain traversal rules). */
    modifiers: ProjectileModifierId[];
    /**
     * Terrain types this projectile collides with and stops at (e.g. `[TerrainType.Rock]`), independent of
     * `TerrainProperties.blocksProjectiles`. Travel modifiers that traverse a type (stonephase) still win.
     * Empty = no per-type collision. Serialized.
     */
    collidesWithTerrain: TerrainType[];
    /**
     * When set, an intact rock that stops this projectile takes a chip that breaks a full-health rock in this
     * many hits (`TerrainManager.damageRockByHits`). Needs the projectile to stop at rock (`stopsAtWalls` or
     * `collidesWithTerrain: [Rock]`). Serialized.
     */
    rockHitsToBreak?: number;
    /**
     * Runtime-only: the tile and terrain that stopped this projectile (`stopsAtWalls` /
     * `collidesWithTerrain`), set just before it expires so `onProjectileExpired` can react to what it
     * hit. Null when it expired for any other reason. Not serialized (read in the same tick).
     */
    stoppedAtTerrain: { col: number; row: number; terrainType: TerrainType } | null = null;
    /** Runtime-only: visual effects fired when the projectile reaches its target. Not serialized. */
    onHitEffects?: VisualEffectDef[];

    /**
     * Key (`castKeyOf`) of the cast that fired this projectile. Stamped by `ProjectileManager.addProjectile`
     * only when the Active Frame Time Lock rule is on, so a lock can tell which projectiles belong to
     * a caster. Omitted otherwise, and from saved JSON. Serialized when set.
     */
    sourceCastId?: string;

    /**
     * Plain data the launching ability reads in `onProjectileExpired`.
     * Serialized, so a checkpoint mid-flight still delivers it. Scalars only.
     */
    expireData?: Record<string, unknown>;

    /**
     * After each damaging hit before the last, steer toward the nearest other enemy within this
     * range of the unit just hit. If none is in range, the projectile expires on that unit.
     * The last hit also expires there. Serialized.
     */
    bounceRange?: number;
    /** Bullet-trail thickness at the back of the flight. Omitted trails use {@link DEFAULT_BULLET_TRAIL_RADIUS}. */
    trailRadius?: number;
    /** When true, the trail narrows to a point at the projectile. Serialized. */
    trailTaper?: boolean;
    /** Bullet-trail colour. Omitted trails stay gray. Serialized. */
    trailColor?: number;

    /**
     * When true, does not collide with units; travels until max distance then expires
     * (e.g. seed pods that only spawn on landing).
     */
    passThroughEnemies: boolean;

    /**
     * Damaging hits, overflow behaviour and hit knockback. Serialized as-is. The deprecated
     * `pierce` / `continueAfterMaxHits` / `knockbackBeyondMaxHits` / `knockbackTier` /
     * `knockbackMode` constructor options map onto this (see `hitPolicyFromLegacyOptions`).
     */
    hitPolicy: ProjectileHitPolicy;

    /**
     * Unit IDs already hit this flight. Used to prevent re-hitting a unit on
     * consecutive frames while the projectile is still overlapping it.
     * Serialized (as an array) so a checkpoint restored mid-flight does not re-hit units.
     */
    readonly hitUnitIds: Set<string> = new Set();

    /**
     * Held state: set while the launching cast has not released the projectile yet. A held
     * projectile does not move, count distance, or collide. `null` once released or cancelled.
     */
    heldBy: ProjectileHolder | null;

    /**
     * Seconds spent held (counts up with game time while `heldBy` is set). Past
     * `MAX_HELD_PROJECTILE_SECONDS` the projectile is deleted with a warning as an orphan safeguard.
     */
    heldTime: number = 0;

    /**
     * Local time (seconds) this projectile has experienced. Advances by each piece's dt; flight,
     * held time and rotation run on it. Serialized only when non-zero.
     */
    localTime: number = 0;

    /** Local seconds owed from a previous tick (step-piece budget hit). Serialized only when non-zero. */
    timeDebt: number = 0;

    /** Projectile buffs (tempo modifiers, ...). Durations are in world time. Serialized when non-empty. */
    buffs: ProjectileBuff[] = [];

    /** Counter for generated buff ids; serialized with the buffs. */
    private nextBuffSeq: number = 0;

    /** Optional summons metadata (seed pods). */
    summonSeedWeak?: boolean;

    /** Unit IDs that got a knockback-only hit this flight (overflow `knockbackOnly`). Serialized like `hitUnitIds`. */
    readonly knockbackOnlyUnitIds: Set<string> = new Set();

    /**
     * Projectiles sharing a hit group (e.g. the parallel lanes of one launch) strike each unit once
     * between them: a contact by one is copied into every live sibling's `groupHitUnitIds`.
     * Serialized when set.
     */
    hitGroupId?: string;

    /**
     * Units a sibling in this projectile's hit group already struck (damage or knockback-only).
     * Skipped like `hitUnitIds`, but does not count against this projectile's damaging-hit budget.
     * Serialized like `hitUnitIds`.
     */
    readonly groupHitUnitIds: Set<string> = new Set();

    /** When set, erases matching ground/air effects from tiles along the flight path. Serialized. */
    clearsTerrainEffects?: ProjectileTerrainClear;

    /** Tile keys (`col,row`) already swept for terrain clearing this flight. Serialized as an array. */
    readonly clearedTerrainCells: Set<string> = new Set();

    /** Who this projectile may hit. Absent = `hostile` (units on a team hostile to the source). Serialized when set. */
    hitRule?: HitRule;

    /**
     * Stay at the end of the flight and pulse damage before expiring. Null when the projectile
     * expires on arrival, as usual. See {@link ProjectileStation}.
     */
    station: ProjectileStationState | null = null;

    /** Set for one step when a station's duration has elapsed, so `finishRangeExpiry` can expire it. */
    private stationFinished = false;

    /**
     * Hit radius that changes over the flight (`projectileRadiusCurve.ts`): `radius` follows it every
     * flight step. Null = fixed radius. Serialized.
     */
    radiusOverFlight: ProjectileRadiusOverFlight | null = null;

    /**
     * Tugs nearby units toward the centre in flight (`projectileGravityWell.ts`), with per-unit nudge
     * counts. Null = no pull. Serialized with its progress.
     */
    gravityWell: ProjectileGravityWellState | null = null;

    constructor(config: {
        id?: string;
        x: number;
        y: number;
        velocityX: number;
        velocityY: number;
        /** See {@link Projectile.turnRate}. Default 0 (straight). */
        turnRate?: number;
        damage: number;
        /** See {@link Projectile.creatureDamage}. */
        creatureDamage?: number;
        sourceTeamId: TeamId;
        sourceUnitId: string;
        sourceAbilityId: string;
        maxDistance: number;
        trailType?: 'bullet';
        projectileType?: string;
        arcHeight?: number;
        rotationSpeed?: number;
        spriteConfig?: SpriteProjectileConfig;
        particleTrail?: ProjectileParticleTrailDef;
        modifiers?: ProjectileModifierId[];
        /** Terrain types the projectile stops at; see `Projectile.collidesWithTerrain`. */
        collidesWithTerrain?: TerrainType[];
        /** See `Projectile.rockHitsToBreak`. */
        rockHitsToBreak?: number;
        passThroughEnemies?: boolean;
        pierce?: number;
        summonSeedWeak?: boolean;
        hitShape?: 'circle' | 'rect';
        rectStartWidth?: number;
        rectEndWidth?: number;
        /** Damage/overflow/knockback policy. When set, the legacy hit options below are ignored. */
        hitPolicy?: ProjectileHitPolicy;
        /** @deprecated Use `hitPolicy`. Still accepted; see `hitPolicyFromLegacyOptions`. */
        knockbackTier?: number;
        /** @deprecated Use `hitPolicy.overflow: 'passThrough'`. */
        continueAfterMaxHits?: boolean;
        /** @deprecated Use `hitPolicy.knockback.direction`. */
        knockbackMode?: 'forward' | 'side45';
        /** @deprecated Use `hitPolicy.overflow: 'knockbackOnly'`. */
        knockbackBeyondMaxHits?: boolean;
        /** Start held by a cast (not moving or colliding) until `release()` or `cancelHeld()`. */
        heldBy?: ProjectileHolder;
        /** Erase ground/air effects from tiles along the flight path. */
        clearsTerrainEffects?: ProjectileTerrainClear;
        /** Plain data for `onProjectileExpired`. See `expireData`. */
        expireData?: Record<string, unknown>;
        /** See {@link Projectile.bounceRange}. */
        bounceRange?: number;
        /** See {@link Projectile.trailRadius}. */
        trailRadius?: number;
        /** See {@link Projectile.trailTaper}. */
        trailTaper?: boolean;
        /** See {@link Projectile.trailColor}. */
        trailColor?: number;
        /** See {@link Projectile.hitRule}. */
        hitRule?: HitRule;
        /** See {@link Projectile.station}. */
        station?: ProjectileStation;
        /** See {@link Projectile.radiusOverFlight}. Sets `radius` to its start radius. */
        radiusOverFlight?: ProjectileRadiusOverFlight;
        /** See {@link Projectile.gravityWell}. */
        gravityWell?: ProjectileGravityWell;
        /** See {@link Projectile.sourceCastId}. */
        sourceCastId?: string;
    }) {
        super(config.id ?? generateGameObjectId('proj'), config.x, config.y);
        this.velocityX = config.velocityX;
        this.velocityY = config.velocityY;
        if (config.turnRate) this.turnRate = config.turnRate;
        this.damage = config.damage;
        if (config.creatureDamage !== undefined) this.creatureDamage = config.creatureDamage;
        this.sourceTeamId = config.sourceTeamId;
        this.sourceUnitId = config.sourceUnitId;
        this.sourceAbilityId = config.sourceAbilityId;
        this.maxDistance = config.maxDistance;
        this.trailType = config.trailType;
        this.projectileType = config.projectileType ?? 'default';
        this.arcHeight = config.arcHeight;
        this.rotationSpeed = config.rotationSpeed;
        this.spriteConfig = config.spriteConfig;
        if (config.particleTrail) this.particleTrail = config.particleTrail;
        this.modifiers = [...(config.modifiers ?? [])];
        this.collidesWithTerrain = [...(config.collidesWithTerrain ?? [])];
        this.rockHitsToBreak = config.rockHitsToBreak;
        this.passThroughEnemies = config.passThroughEnemies ?? false;
        this.summonSeedWeak = config.summonSeedWeak;
        this.hitShape = config.hitShape ?? 'circle';
        this.rectStartWidth = config.rectStartWidth;
        this.rectEndWidth = config.rectEndWidth;
        this.hitPolicy = cloneHitPolicy(config.hitPolicy ?? hitPolicyFromLegacyOptions(config));
        this.heldBy = config.heldBy ? { unitId: config.heldBy.unitId, abilityId: config.heldBy.abilityId } : null;
        this.clearsTerrainEffects = config.clearsTerrainEffects
            ? cloneTerrainClear(config.clearsTerrainEffects)
            : undefined;
        this.frameStartX = config.x;
        this.frameStartY = config.y;
        if (config.expireData) this.expireData = { ...config.expireData };
        if (config.hitRule && config.hitRule.kind !== 'hostile') this.hitRule = cloneHitRule(config.hitRule);
        if (config.bounceRange != null) this.bounceRange = config.bounceRange;
        if (config.trailRadius != null) this.trailRadius = config.trailRadius;
        if (config.trailTaper) this.trailTaper = true;
        if (config.trailColor != null) this.trailColor = config.trailColor;
        if (config.station) {
            this.station = {
                durationSec: config.station.durationSec,
                pulseIntervalSec: config.station.pulseIntervalSec,
                damageFraction: config.station.damageFraction,
                radiusScale: config.station.radiusScale,
                elapsed: 0,
                pulses: 0,
                started: false,
                baseRadius: 0,
            };
        }
        if (config.radiusOverFlight) {
            this.radiusOverFlight = cloneRadiusOverFlight(config.radiusOverFlight);
            this.radius = this.radiusOverFlight.startRadius;
        }
        if (config.gravityWell) this.gravityWell = createGravityWellState(config.gravityWell);
        if (config.sourceCastId) this.sourceCastId = config.sourceCastId;
    }

    /** True while the launching cast still holds this projectile (before release). */
    get isHeld(): boolean {
        return this.heldBy !== null;
    }

    /**
     * Launch a held projectile with the given velocity. It moves and collides from the next
     * `update()` / `checkCollision()`. No-op when the projectile is not held.
     */
    release(velocityX: number, velocityY: number): void {
        if (!this.heldBy) return;
        this.heldBy = null;
        this.velocityX = velocityX;
        this.velocityY = velocityY;
    }

    /**
     * Remove the projectile at once, with no expire effect, no `onProjectileExpired` and no hit: it was
     * blocked out of the air (e.g. by a spinning blade, `abilities/projectileBlock.ts`).
     */
    erase(): void {
        this.heldBy = null;
        this.active = false;
    }

    /**
     * Remove a held projectile without any expire effect or `onProjectileExpired` (the cast's
     * interrupt handler is responsible for any replacement, such as a rock). No-op when not held.
     */
    cancelHeld(): void {
        if (!this.heldBy) return;
        this.heldBy = null;
        this.active = false;
    }

    /**
     * Add a buff. `appliedAtTime` is world time (`engine.gameTime`); `duration` is world seconds
     * (`null` = until removed). Returns the stored buff.
     */
    addBuff(input: {
        sourceId: string;
        appliedAtTime: number;
        duration: number | null;
        timeModifier?: TimeModifier;
        id?: string;
    }): ProjectileBuff {
        const buff: ProjectileBuff = cloneProjectileBuff({
            id: input.id ?? `${this.id}_pbuff_${this.nextBuffSeq++}`,
            sourceId: input.sourceId,
            appliedAtTime: input.appliedAtTime,
            duration: input.duration,
            ...(input.timeModifier ? { timeModifier: input.timeModifier } : {}),
        });
        this.buffs.push(buff);
        return buff;
    }

    /** Remove every buff applied by `sourceId`. Returns how many were removed. */
    removeBuffsFromSource(sourceId: string): number {
        const before = this.buffs.length;
        this.buffs = this.buffs.filter((b) => b.sourceId !== sourceId);
        return before - this.buffs.length;
    }

    /**
     * Drop buffs that have ended. World-time buffs use `gameTime`. A hit-pause buff uses
     * `hitPauseSteps`: it stays for the step about to run, then the count drops, so the projectile
     * is frozen for exactly that many steps even though expiry runs before the step.
     */
    expireBuffs(gameTime: number): void {
        if (this.buffs.length === 0) return;
        const kept: ProjectileBuff[] = [];
        for (const buff of this.buffs) {
            if (buff.hitPauseSteps !== undefined) {
                if (buff.hitPauseSteps <= 0) continue;
                buff.hitPauseSteps -= 1;
                kept.push(buff);
                continue;
            }
            if (!isProjectileBuffExpired(buff, gameTime)) kept.push(buff);
        }
        this.buffs = kept;
    }

    /** Time modifiers carried by this projectile's buffs (projectiles start at tempo 1, not the caster's). */
    getTimeModifiers(): TimeModifier[] {
        const mods: TimeModifier[] = [];
        for (const b of this.buffs) if (b.timeModifier) mods.push(b.timeModifier);
        return mods;
    }

    /** Product of the projectile's tempo modifiers, clamped; 0 while frozen. 1 with no buffs. */
    getTempo(): number {
        return this.buffs.length === 0 ? 1 : resolveTempo(this.getTimeModifiers());
    }

    /**
     * Advance this projectile by `stepDt` local seconds (plus carried `timeDebt`), cutting the step
     * into pieces of at most `MAX_PIECE_TRAVEL_PX` of travel. Wall stop and unit collision run per
     * piece, so a fast projectile cannot tunnel. A step of at most `FIXED_DT` with no debt is a single
     * piece (pace-1 invariance). Leftover beyond `MAX_STEP_PIECES_PER_TICK` becomes `timeDebt`.
     */
    advance(stepDt: number, ctx: EngineContext): void {
        if (!this.active) return;
        const total = stepDt + this.timeDebt;
        this.timeDebt = 0;
        if (total <= 0) return;

        let pieces = 1;
        let pieceDt = total;
        if (total > FIXED_DT && !this.heldBy) {
            const speed = Math.hypot(this.velocityX, this.velocityY);
            const maxPieceDt = speed > 0 ? MAX_PIECE_TRAVEL_PX / speed : total;
            const needed = Math.max(1, Math.ceil(total / maxPieceDt));
            if (needed > MAX_STEP_PIECES_PER_TICK) {
                pieces = MAX_STEP_PIECES_PER_TICK;
                pieceDt = maxPieceDt;
                this.timeDebt = total - pieceDt * pieces;
            } else {
                pieces = needed;
                pieceDt = needed === 1 ? total : total / needed;
            }
        }

        for (let i = 0; i < pieces; i++) {
            if (!this.active) break;
            this.localTime += pieceDt;
            this.update(pieceDt, ctx, { deferRangeExpiry: true });
            // The last step still collides: it ends exactly at max range, as far as the forecast line reaches.
            this.checkCollision(ctx.units, ctx.eventBus, ctx.gameTime, ctx);
            this.finishRangeExpiry(ctx);
        }
        if (!this.active) this.timeDebt = 0;
    }

    /**
     * Move one step; a step that reaches max range stops exactly there and expires. `advance` passes
     * `deferRangeExpiry` so that last step's collision check runs before the expiry (`finishRangeExpiry`).
     */
    update(dt: number, engine: unknown, opts?: { deferRangeExpiry?: boolean }): void {
        this.move(dt, engine);
        if (!opts?.deferRangeExpiry) this.finishRangeExpiry(engine);
    }

    /**
     * Expire a projectile whose last move reached `maxDistance` (if nothing it hit already ended it).
     * A station stays instead: the arrival collision has already run at the flight radius, then the
     * stay begins and its first pulse uses the grown radius.
     */
    private finishRangeExpiry(engine: unknown): void {
        if (this.stationFinished) {
            this.stationFinished = false;
            if (!this.active) return;
            this.triggerExpireEffect(engine);
            this.active = false;
            return;
        }
        if (!this.reachedMaxDistance) return;
        this.reachedMaxDistance = false;
        if (!this.active) return;
        if (this.station && !this.station.started) {
            this.beginStation(engine);
            return;
        }
        this.triggerExpireEffect(engine);
        this.active = false;
    }

    private move(dt: number, engine: unknown): void {
        if (!this.active) return;

        if (this.heldBy) {
            this.updateHeld(dt, engine);
            return;
        }

        if (this.station?.started) {
            this.dwellInStation(dt, engine);
            return;
        }

        const prevX = this.x;
        const prevY = this.y;
        this.frameStartX = prevX;
        this.frameStartY = prevY;

        // A curved flight moves along the exact arc for this dt and turns its velocity by its own share
        // of the turn; a straight one (turnRate 0) keeps the original maths.
        const curved = this.turnRate !== 0;
        const startVX = this.velocityX;
        const startVY = this.velocityY;
        let moveX: number;
        let moveY: number;
        if (curved) {
            const step = turnStep(startVX, startVY, this.turnRate, dt);
            moveX = step.dx;
            moveY = step.dy;
            this.velocityX = step.vx;
            this.velocityY = step.vy;
        } else {
            moveX = this.velocityX * dt;
            moveY = this.velocityY * dt;
        }
        this.x += moveX;
        this.y += moveY;
        if (this.rotationSpeed) {
            this.rotation = (this.rotation + this.rotationSpeed * dt) % 360;
        }
        const terrainManager = (engine as { terrainManager?: TerrainManager | null })?.terrainManager ?? null;
        const stopsAtTerrain = this.modifiers.includes('stopsAtWalls') || this.collidesWithTerrain.length > 0;
        if (terrainManager && stopsAtTerrain && (moveX !== 0 || moveY !== 0)) {
            const stop = this.findWallStop(prevX, prevY, this.x, this.y, terrainManager);
            if (stop) {
                // Stops at the last sample before the obstruction: the resting position is
                // decided by the ability's onProjectileExpired, not snapped here.
                this.x = stop.x;
                this.y = stop.y;
                this.distanceTraveled += this.calculateDistanceContribution(prevX, prevY, stop.x, stop.y, terrainManager);
                this.clearTerrainAlongPath(prevX, prevY, engine);
                const wall = this.stoppedAtTerrain;
                // Rock variants (Brick) count; damageRockByHits refuses gated rock the source may not affect.
                if (this.rockHitsToBreak !== undefined && wall && baseTerrainOf(wall.terrainType) === TerrainType.Rock) {
                    terrainManager.damageRockByHits(wall.col, wall.row, this.rockHitsToBreak, this.sourceUnitId);
                }
                if (wall) {
                    // Durable terrain (Briar) takes the same opt-in chip as rock; worn terrain (Tangle) always wears.
                    if (this.rockHitsToBreak !== undefined) {
                        terrainManager.damageDurableTerrainByHits(wall.col, wall.row, this.rockHitsToBreak, this.sourceUnitId);
                    }
                    terrainManager.wearTerrainByProjectile(wall.col, wall.row, this.sourceUnitId);
                }
                this.triggerExpireEffect(engine);
                this.active = false;
                return;
            }
        }
        const prevDistance = this.distanceTraveled;
        let contribution = this.calculateDistanceContribution(prevX, prevY, this.x, this.y, terrainManager);
        if (curved) {
            // Range counts the arc flown, not the shorter chord between the step's ends.
            const chord = Math.hypot(moveX, moveY);
            if (chord > 0) contribution *= (Math.hypot(startVX, startVY) * dt) / chord;
        }
        this.distanceTraveled += contribution;
        if (this.distanceTraveled >= this.maxDistance) {
            // Stop exactly at the end of range instead of overshooting it.
            const share = contribution > 0 ? Math.max(0, Math.min(1, (this.maxDistance - prevDistance) / contribution)) : 1;
            if (curved) {
                // Stop on the arc: replay the step for its share of dt.
                const partial = turnStep(startVX, startVY, this.turnRate, dt * share);
                this.x = prevX + partial.dx;
                this.y = prevY + partial.dy;
                this.velocityX = partial.vx;
                this.velocityY = partial.vy;
            } else {
                this.x = prevX + (this.x - prevX) * share;
                this.y = prevY + (this.y - prevY) * share;
            }
            this.distanceTraveled = this.maxDistance;
            this.reachedMaxDistance = true;
        }
        this.clearTerrainAlongPath(prevX, prevY, engine);
        if (this.radiusOverFlight) {
            this.radius = radiusAtFlightProgress(this.radiusOverFlight, projectileFlightProgress(this));
        }
        if (this.gravityWell) {
            tickProjectileGravityWell(this, dt, engine, (unit, amount) => this.dealGravityWellPulse(engine, unit, amount));
        }

        if (this.trailType === 'bullet' || this.spriteConfig?.trail) {
            const eng = engine as { addEffect?: (effect: Effect) => void };
            if (typeof eng.addEffect === 'function') {
                const dx = this.x - prevX;
                const dy = this.y - prevY;
                if (dx !== 0 || dy !== 0) {
                    const progress = this.maxDistance > 0
                        ? Math.min(1, this.distanceTraveled / this.maxDistance)
                        : 0;
                    const baseRadius = this.trailRadius ?? DEFAULT_BULLET_TRAIL_RADIUS;
                    const trail = new Effect({
                        x: prevX,
                        y: prevY,
                        duration: 0.2,
                        effectType: 'BulletTrail',
                        effectRadius: bulletTrailSpawnRadius(baseRadius, progress, this.trailTaper === true),
                        effectData: {
                            dx,
                            dy,
                            ...(this.trailTaper ? { lockWidth: true } : {}),
                            ...(this.trailColor != null ? { color: this.trailColor } : {}),
                        },
                    });
                    eng.addEffect(trail);
                }
            }
        }

    }

    /**
     * Erases terrain effects on tiles within the sweep width of the segment from (`fromX`, `fromY`) to the
     * current position. Tiles already swept this flight are skipped. Does nothing when the projectile has no
     * `clearsTerrainEffects`, or when the engine lacks `terrainLayers` / `eventBus` (stub engines in tests).
     */
    private clearTerrainAlongPath(fromX: number, fromY: number, engine: unknown): void {
        const clear = this.clearsTerrainEffects;
        if (!clear) return;
        const eng = engine as { terrainLayers?: TerrainLayerManager | null; eventBus?: EventBus | null } | null | undefined;
        const terrainLayers = eng?.terrainLayers;
        const bus = eng?.eventBus;
        if (!terrainLayers || !bus) return;

        const swept = cellsAlongSegment({ x: fromX, y: fromY }, { x: this.x, y: this.y }, clear.sweepWidth ?? this.radius);
        const fresh = swept.filter((cell) => {
            const key = `${cell.col},${cell.row}`;
            if (this.clearedTerrainCells.has(key)) return false;
            this.clearedTerrainCells.add(key);
            return true;
        });
        if (fresh.length === 0) return;
        clearTerrainEffects({ terrainLayers, eventBus: bus }, fresh, clear.spec, {
            unitId: this.sourceUnitId,
            abilityId: this.sourceAbilityId,
        });
    }

    /**
     * For `stopsAtWalls` / `collidesWithTerrain`: sample the swept segment from `from` to `to` one pixel at a time (so no
     * wall is skipped, however fast the projectile moves). Returns the last sample before the first
     * sample that is obstructed and not traversed by another modifier, or null if the segment is
     * clear. Stonephase therefore flies through rock, and stops at the first obstruction it does
     * not cover.
     */
    private findWallStop(
        fromX: number,
        fromY: number,
        toX: number,
        toY: number,
        terrainManager: TerrainManager,
    ): { x: number; y: number } | null {
        const dx = toX - fromX;
        const dy = toY - fromY;
        const totalDistance = Math.sqrt(dx * dx + dy * dy);
        if (totalDistance === 0) return null;

        const steps = Math.max(1, Math.ceil(totalDistance));
        const stopsAtWalls = this.modifiers.includes('stopsAtWalls');
        // Stonephase passes gated rock (Brick) only when the shooter holds its access.
        const access = terrainManager.getUnitTerrainAccess(this.sourceUnitId);
        let prevSampleX = fromX;
        let prevSampleY = fromY;
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const sampleX = fromX + dx * t;
            const sampleY = fromY + dy * t;
            const terrainType = terrainManager.getProjectileTerrainAt(sampleX, sampleY);
            const obstructs =
                (stopsAtWalls && TERRAIN_PROPERTIES[terrainType].blocksProjectiles) ||
                terrainListIncludes(this.collidesWithTerrain, terrainType);
            if (obstructs && !isTraversableByModifiers(terrainType, this.modifiers, access)) {
                const cell = terrainManager.grid.worldToGrid(sampleX, sampleY);
                this.stoppedAtTerrain = { col: cell.col, row: cell.row, terrainType };
                return { x: prevSampleX, y: prevSampleY };
            }
            prevSampleX = sampleX;
            prevSampleY = sampleY;
        }
        return null;
    }

    /** Held tick: no movement, no distance, no trail. Deletes the projectile past the orphan limit. */
    private updateHeld(dt: number, engine: unknown): void {
        this.frameStartX = this.x;
        this.frameStartY = this.y;
        this.heldTime += dt;
        if (this.heldTime <= MAX_HELD_PROJECTILE_SECONDS) return;
        this.warnOrphaned(engine);
        this.heldBy = null;
        this.active = false;
    }

    /** Logs the diagnostics needed to find the cast that lost its held projectile. */
    private warnOrphaned(engine: unknown): void {
        const holder = this.heldBy;
        if (!holder) return;
        const eng = engine as {
            gameTick?: number;
            gameTime?: number;
            getUnit?: (id: string) => Unit | undefined;
        } | null | undefined;
        const holderUnit = eng?.getUnit?.(holder.unitId);
        console.warn(
            `[Projectile] held projectile orphaned: projectile=${this.id} heldBy=${holder.unitId}/${holder.abilityId} heldTime=${this.heldTime.toFixed(2)}s`,
            {
                projectileId: this.id,
                projectileType: this.projectileType,
                sourceAbilityId: this.sourceAbilityId,
                sourceUnitId: this.sourceUnitId,
                heldBy: { ...holder },
                heldTime: this.heldTime,
                x: this.x,
                y: this.y,
                gameTick: eng?.gameTick,
                gameTime: eng?.gameTime,
                holderExists: holderUnit !== undefined,
                holderAlive: holderUnit?.isAlive() ?? false,
                holderHasActiveCast: holderUnit?.activeAbilities.some((a) => a.abilityId === holder.abilityId) ?? false,
            },
        );
    }

    /** The unit that shot it, as an attack names it: undefined when nobody did. */
    private get shooterId(): string | undefined {
        return this.sourceUnitId === NOBODY_UNIT_ID ? undefined : this.sourceUnitId;
    }

    /** What a hit on `unit` deals, before the shooter's modifiers. */
    private damageTo(unit: Unit): number {
        return this.creatureDamage !== undefined && !unit.isPlayerControlled() ? this.creatureDamage : this.damage;
    }

    /** This projectile as an attack at its current position (block and shield hooks). */
    private attackInfoAt(): AttackBlockedInfo {
        return {
            type: 'projectile',
            projectile: this,
            sourceUnitId: this.shooterId,
            attackSourceX: this.x,
            attackSourceY: this.y,
            abilityId: this.sourceAbilityId,
        };
    }

    /**
     * Check collision against a list of units and deal damage to hit enemies.
     *
     * The projectile damages up to `hitPolicy.damagingHits` units, then applies `hitPolicy.overflow`.
     * When multiple units overlap the projectile in a single frame, only
     * `damagingHits - already_hit` of them take damage, choosing the closest first.
     *
     * Units with IFrames or an active block immediately consume the projectile.
     * A contact that is neither of those — a damaging hit or a knockback-only overflow —
     * freezes this projectile (hitstop) and that unit (hitstun). The caster is not frozen.
     * Returns the last unit hit this frame, or null.
     */
    checkCollision(units: Unit[], eventBus: EventBus, gameTime: number, engine?: unknown): Unit | null {
        if (!this.active) return null;
        if (this.heldBy) return null;
        // A station's pulses own the damage. The flight collision already ran, at the small radius,
        // on the tick the stay began.
        if (this.station?.started) return null;
        if (this.passThroughEnemies) return null;

        const maxHits = this.hitPolicy.damagingHits;
        const knockbackOverflow = this.hitPolicy.overflow === 'knockbackOnly';
        const continuesAfterMaxHits = this.hitPolicy.overflow !== 'stop';
        const hitsRemaining = maxHits - this.hitUnitIds.size;
        if (hitsRemaining <= 0 && !knockbackOverflow) {
            if (!continuesAfterMaxHits) this.active = false;
            return null;
        }

        // Collect colliding enemies not already hit, sorted closest-first.
        const candidates: Array<{ unit: Unit; dist: number }> = [];
        if (this.hitShape === 'rect') {
            // Sweep a thin rectangular slice from where this tick started to where it ended,
            // widening over travel progress. Contiguous ticks union into the full swept shape.
            const stepLen = Math.hypot(this.x - this.frameStartX, this.y - this.frameStartY);
            const travelLen = Math.hypot(this.velocityX, this.velocityY) || 1;
            const dirX = this.velocityX / travelLen;
            const dirY = this.velocityY / travelLen;
            const perpX = -dirY;
            const perpY = dirX;
            const progress = this.maxDistance > 0 ? Math.min(1, this.distanceTraveled / this.maxDistance) : 1;
            const startWidth = this.rectStartWidth ?? 0;
            const endWidth = this.rectEndWidth ?? 0;
            const halfWidth = (startWidth + (endWidth - startWidth) * progress) / 2;
            for (const unit of units) {
                if (!unit.isAlive() || unit.isUntargetable()) continue;
                if (!canHit(this.hitRule, this.sourceTeamId, unit)) continue;
                if (this.hasStruck(unit.id)) continue;
                const relX = unit.x - this.frameStartX;
                const relY = unit.y - this.frameStartY;
                const along = relX * dirX + relY * dirY;
                if (along < -unit.radius || along > stepLen + unit.radius) continue;
                const perp = relX * perpX + relY * perpY;
                if (Math.abs(perp) > halfWidth + unit.radius) continue;
                const dist = Math.hypot(unit.x - this.x, unit.y - this.y);
                candidates.push({ unit, dist });
            }
        } else {
            for (const unit of units) {
                if (!unit.isAlive() || unit.isUntargetable()) continue;
                if (!canHit(this.hitRule, this.sourceTeamId, unit)) continue;
                if (this.hasStruck(unit.id)) continue;
                const dx = unit.x - this.x;
                const dy = unit.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist <= this.radius + unit.radius) {
                    candidates.push({ unit, dist });
                }
            }
        }

        if (candidates.length === 0) return null;
        candidates.sort((a, b) => compareHitPriority(a.unit, b.unit) || a.dist - b.dist);

        const bouncing = (this.bounceRange ?? 0) > 0;
        const toHit = candidates.slice(0, Math.max(0, bouncing ? Math.min(1, hitsRemaining) : hitsRemaining));
        let lastHit: Unit | null = null;

        // Overflow targets: knocked back but not damaged (overflow `knockbackOnly`).
        if (knockbackOverflow && engine) {
            for (const { unit } of candidates.slice(toHit.length)) {
                if (unit.hasIFrames(gameTime)) continue;
                this.knockbackOnlyUnitIds.add(unit.id);
                this.shareHitWithGroup(unit.id, engine);
                this.applyHitKnockback(unit, engine);
                this.applyStrikeContactPauses(unit, gameTime, engine);
            }
        }

        for (const { unit } of toHit) {
            if (unit.hasIFrames(gameTime)) {
                continue;
            }
            if (engine && canAttackBeBlocked(unit, this.x, this.y, gameTime)) {
                const block = getBlockingArcForUnit(unit, gameTime);
                if (block) {
                    executeBlock(
                        engine,
                        unit,
                        {
                            type: 'projectile',
                            projectile: this,
                            sourceUnitId: this.shooterId,
                            attackSourceX: this.x,
                            attackSourceY: this.y,
                        },
                        this.sourceAbilityId,
                        block,
                    );
                    return null;
                }
            }

            const sourceUnit = (engine as { getUnit?: (id: string) => Unit | undefined } | undefined)?.getUnit?.(this.sourceUnitId);
            const sourceAbility = getAbility(this.sourceAbilityId);
            const modifiedDamage = getModifiedAbilityDamage(
                sourceUnit,
                this.damageTo(unit),
                sourceAbility?.damageModifierMultiplier,
            );
            // Shields that absorb part of the hit fire their granting ability's ON_BLOCK_SUCCESS rules
            // (e.g. Gravity Shield's refund). ON_ATTACK_HIT still fires below regardless of absorption.
            dealAttackDamage(
                engine,
                unit,
                modifiedDamage,
                this.attackInfoAt(),
                eventBus,
                attackInjuryOptions(sourceAbility),
            );
            if (engine) {
                triggerAbilityEventFromAttack({
                    engine: engine as {
                        gameTime: number;
                        roundNumber: number;
                        getUnit(id: string): Unit | undefined;
                        generateRandomInteger(min: number, max: number): number;
                        eventBus: EventBus;
                        getPlayerResearchNodes?: (playerId: string, treeId: string) => string[];
                        interruptUnitAndRefundAbilities?: (unit: Unit) => void;
                    },
                    attackingAbilityId: this.sourceAbilityId,
                    sourceUnitId: this.sourceUnitId,
                    eventType: AbilityEventType.ON_ATTACK_HIT,
                    hitResult: 'hit',
                    primaryTarget: unit,
                });
            }
            if (engine) {
                this.applyHitKnockback(unit, engine);
            }
            this.applyStrikeContactPauses(unit, gameTime, engine);
            eventBus.emit('projectile_hit', {
                projectileId: this.id,
                targetUnitId: unit.id,
                damage: modifiedDamage,
            });

            this.hitUnitIds.add(unit.id);
            this.shareHitWithGroup(unit.id, engine);
            lastHit = unit;
        }

        if (bouncing && lastHit) {
            this.resolveBounce(units, lastHit, engine, maxHits);
            return lastHit;
        }

        // Deactivate when all damaging hits are spent — unless the overflow policy keeps the
        // projectile flying, in which case it stops colliding but its expire effect/visual
        // still waits for the real end of flight (maxDistance, handled in update()).
        if (this.hitUnitIds.size >= maxHits && !continuesAfterMaxHits) {
            if (engine) this.triggerExpireEffect(engine, lastHit?.id);
            this.active = false;
        }

        return lastHit;
    }

    /** True when this projectile, or a sibling in its hit group, already struck `unitId`. */
    private hasStruck(unitId: string): boolean {
        return this.hitUnitIds.has(unitId) || this.knockbackOnlyUnitIds.has(unitId) || this.groupHitUnitIds.has(unitId);
    }

    /** Tells every live projectile in this one's hit group that `unitId` has been struck. */
    private shareHitWithGroup(unitId: string, engine: unknown): void {
        if (!this.hitGroupId) return;
        const projectiles = (engine as { projectiles?: readonly Projectile[] } | undefined)?.projectiles ?? [];
        for (const other of projectiles) {
            if (other !== this && other.active && other.hitGroupId === this.hitGroupId) other.groupHitUnitIds.add(unitId);
        }
    }

    /**
     * Steer toward the next enemy, or expire on the unit just hit when this is the last hit
     * or no other enemy is in {@link Projectile.bounceRange}.
     */
    private resolveBounce(units: Unit[], lastHit: Unit, engine: unknown, maxHits: number): void {
        if (this.hitUnitIds.size >= maxHits) {
            this.expireOnUnit(lastHit, engine);
            return;
        }
        const range = this.bounceRange ?? 0;
        let nearest: Unit | null = null;
        let nearestDist = range;
        for (const unit of units) {
            if (!unit.isAlive() || unit.isUntargetable()) continue;
            if (!canHit(this.hitRule, this.sourceTeamId, unit)) continue;
            if (this.hitUnitIds.has(unit.id)) continue;
            const dist = Math.hypot(unit.x - lastHit.x, unit.y - lastHit.y);
            if (dist > range) continue;
            if (isBetterHitPick(unit, dist, nearest, nearestDist)) {
                nearest = unit;
                nearestDist = dist;
            }
        }
        if (!nearest) {
            this.expireOnUnit(lastHit, engine);
            return;
        }
        const dx = nearest.x - this.x;
        const dy = nearest.y - this.y;
        const len = Math.hypot(dx, dy) || 1;
        const speed = Math.hypot(this.velocityX, this.velocityY) || 1;
        this.velocityX = (dx / len) * speed;
        this.velocityY = (dy / len) * speed;
        // A bounce flies straight at its new target.
        this.turnRate = 0;
        this.maxDistance = this.distanceTraveled + range;
    }

    /** Stop on `unit` and run the expire hook so the launcher can drop a token there. */
    private expireOnUnit(unit: Unit, engine: unknown): void {
        this.x = unit.x;
        this.y = unit.y;
        if (engine) this.triggerExpireEffect(engine, unit.id);
        this.active = false;
    }

    /**
     * A landed contact (damaging hit or knockback-only overflow). Hitstop freezes this projectile;
     * hitstun freezes `unit`. Lengths come from `sourceAbilityId`; each body's tempo scales its own
     * pause. The caster (`sourceUnitId`) is not frozen. World time is `gameTime`. An iFrame miss and
     * a facing block never reach here. Stub collisions with no engine round apply nothing.
     */
    private applyStrikeContactPauses(unit: Unit, gameTime: number, engine: unknown): void {
        const { roundNumber, timeManager } = (engine ?? {}) as Partial<Pick<EngineContext, 'roundNumber' | 'timeManager'>>;
        if (roundNumber === undefined) return;
        const impact = resolveHitImpactSeconds(getAbility(this.sourceAbilityId));
        applyProjectileHitStop(this, impact.hitstopSeconds, gameTime, timeManager?.basePace);
        applyUnitHitPause(unit, { seconds: impact.hitstunSeconds, kind: 'hit_stun' }, gameTime, roundNumber);
    }

    /** Knock `unit` back per `hitPolicy.knockback` (no-op when the policy has no knockback). */
    private applyHitKnockback(unit: Unit, engine: unknown): void {
        const knockback = this.hitPolicy.knockback;
        if (!knockback || !knockback.tier) return;
        const kbCtx = knockbackCtxFromEngine(engine as {
            gameTime: number;
            roundNumber?: number;
            eventBus: EventBus;
            interruptUnitAndRefundAbilities?: (unit: Unit) => void;
        });
        const strategy = knockback.direction;
        if (strategy.kind === 'reelToSource') {
            const source = (engine as { getUnit?: (id: string) => Unit | undefined }).getUnit?.(this.sourceUnitId);
            if (source?.isAlive()) {
                const landing = resolveReelLanding(source, unit, strategy.standoffPx);
                tryApplyAimedKnockbackByTier(
                    unit,
                    knockback.tier,
                    landing,
                    { unitId: this.sourceUnitId, abilityId: this.sourceAbilityId },
                    kbCtx,
                    {
                        landingMinDistance: 0,
                        landingMaxDistance: strategy.maxDistancePx ?? DEFAULT_REEL_MAX_DISTANCE_PX,
                        distanceScale: 1,
                        durationOverride: strategy.durationSec ?? DEFAULT_REEL_DURATION_SEC,
                    },
                );
                return;
            }
        }
        const travelLen = Math.hypot(this.velocityX, this.velocityY) || 1;
        const direction = resolveHitKnockbackDirection(
            knockback.direction,
            { x: this.velocityX / travelLen, y: this.velocityY / travelLen },
            { x: this.x, y: this.y },
            { x: unit.x, y: unit.y },
        );
        applyDirectionalKnockback(
            unit,
            knockback.tier,
            direction,
            { unitId: this.sourceUnitId, abilityId: this.sourceAbilityId },
            kbCtx,
        );
    }

    toJSON(): Record<string, unknown> {
        return {
            _type: 'projectile',
            id: this.id,
            x: this.x,
            y: this.y,
            active: this.active,
            velocityX: this.velocityX,
            velocityY: this.velocityY,
            ...(this.turnRate !== 0 ? { turnRate: this.turnRate } : {}),
            damage: this.damage,
            ...(this.creatureDamage !== undefined ? { creatureDamage: this.creatureDamage } : {}),
            sourceTeamId: this.sourceTeamId,
            sourceUnitId: this.sourceUnitId,
            sourceAbilityId: this.sourceAbilityId,
            maxDistance: this.maxDistance,
            distanceTraveled: this.distanceTraveled,
            radius: this.radius,
            trailType: this.trailType,
            projectileType: this.projectileType,
            spriteConfig: this.spriteConfig,
            ...(this.particleTrail ? { particleTrail: this.particleTrail } : {}),
            modifiers: this.modifiers,
            ...(this.collidesWithTerrain.length > 0 ? { collidesWithTerrain: [...this.collidesWithTerrain] } : {}),
            ...(this.rockHitsToBreak !== undefined ? { rockHitsToBreak: this.rockHitsToBreak } : {}),
            passThroughEnemies: this.passThroughEnemies,
            hitPolicy: cloneHitPolicy(this.hitPolicy),
            hitShape: this.hitShape,
            rectStartWidth: this.rectStartWidth,
            rectEndWidth: this.rectEndWidth,
            heldBy: this.heldBy ? { ...this.heldBy } : null,
            heldTime: this.heldTime,
            ...(this.localTime !== 0 ? { localTime: this.localTime } : {}),
            ...(this.timeDebt !== 0 ? { timeDebt: this.timeDebt } : {}),
            ...(this.buffs.length > 0
                ? { buffs: this.buffs.map(cloneProjectileBuff), nextBuffSeq: this.nextBuffSeq }
                : this.nextBuffSeq > 0 ? { nextBuffSeq: this.nextBuffSeq } : {}),
            hitUnitIds: [...this.hitUnitIds],
            knockbackOnlyUnitIds: [...this.knockbackOnlyUnitIds],
            ...(this.hitGroupId ? { hitGroupId: this.hitGroupId, groupHitUnitIds: [...this.groupHitUnitIds] } : {}),
            ...(this.clearsTerrainEffects
                ? {
                    clearsTerrainEffects: cloneTerrainClear(this.clearsTerrainEffects),
                    clearedTerrainCells: [...this.clearedTerrainCells],
                }
                : {}),
            ...(this.summonSeedWeak !== undefined ? { summonSeedWeak: this.summonSeedWeak } : {}),
            ...(this.arcHeight !== undefined ? { arcHeight: this.arcHeight } : {}),
            ...(this.rotationSpeed !== undefined ? { rotationSpeed: this.rotationSpeed, rotation: this.rotation } : {}),
            ...(this.expireData ? { expireData: { ...this.expireData } } : {}),
            ...(this.bounceRange != null ? { bounceRange: this.bounceRange } : {}),
            ...(this.trailRadius != null ? { trailRadius: this.trailRadius } : {}),
            ...(this.trailTaper ? { trailTaper: true } : {}),
            ...(this.trailColor != null ? { trailColor: this.trailColor } : {}),
            ...(this.hitRule ? { hitRule: cloneHitRule(this.hitRule) } : {}),
            ...(this.station ? { station: { ...this.station } } : {}),
            ...(this.radiusOverFlight ? { radiusOverFlight: cloneRadiusOverFlight(this.radiusOverFlight) } : {}),
            ...(this.gravityWell ? { gravityWell: cloneGravityWellState(this.gravityWell) } : {}),
            ...(this.sourceCastId ? { sourceCastId: this.sourceCastId } : {}),
        };
    }

    static fromJSON(data: Record<string, unknown>): Projectile {
        const heldBy = data.heldBy as ProjectileHolder | null | undefined;
        const proj = new Projectile({
            id: data.id as string,
            x: data.x as number,
            y: data.y as number,
            velocityX: data.velocityX as number,
            velocityY: data.velocityY as number,
            turnRate: typeof data.turnRate === 'number' ? data.turnRate : 0,
            damage: data.damage as number,
            creatureDamage: typeof data.creatureDamage === 'number' ? data.creatureDamage : undefined,
            sourceTeamId: data.sourceTeamId as TeamId,
            sourceUnitId: data.sourceUnitId as string,
            sourceAbilityId: (data.sourceAbilityId as string) ?? 'throw_knife',
            maxDistance: data.maxDistance as number,
            modifiers: (data.modifiers as ProjectileModifierId[] | undefined) ?? [],
            collidesWithTerrain: data.collidesWithTerrain as TerrainType[] | undefined,
            rockHitsToBreak: typeof data.rockHitsToBreak === 'number' ? data.rockHitsToBreak : undefined,
            heldBy: heldBy ?? undefined,
            clearsTerrainEffects: data.clearsTerrainEffects as ProjectileTerrainClear | undefined,
            // Saves from before `hitPolicy` carry the legacy fields, which the constructor maps.
            hitPolicy: (data.hitPolicy as ProjectileHitPolicy | undefined) ?? undefined,
            pierce: data.pierce as number | undefined,
            knockbackTier: data.knockbackTier as number | undefined,
            continueAfterMaxHits: data.continueAfterMaxHits as boolean | undefined,
            knockbackBeyondMaxHits: data.knockbackBeyondMaxHits as boolean | undefined,
            knockbackMode: data.knockbackMode as 'forward' | 'side45' | undefined,
        });
        proj.heldTime = (data.heldTime as number | undefined) ?? 0;
        proj.localTime = (data.localTime as number | undefined) ?? 0;
        proj.timeDebt = (data.timeDebt as number | undefined) ?? 0;
        proj.buffs = ((data.buffs as ProjectileBuff[] | undefined) ?? []).map(cloneProjectileBuff);
        proj.nextBuffSeq = (data.nextBuffSeq as number | undefined) ?? 0;
        for (const id of (data.hitUnitIds as string[] | undefined) ?? []) proj.hitUnitIds.add(id);
        for (const id of (data.knockbackOnlyUnitIds as string[] | undefined) ?? []) proj.knockbackOnlyUnitIds.add(id);
        if (typeof data.hitGroupId === 'string') proj.hitGroupId = data.hitGroupId;
        for (const id of (data.groupHitUnitIds as string[] | undefined) ?? []) proj.groupHitUnitIds.add(id);
        for (const key of (data.clearedTerrainCells as string[] | undefined) ?? []) proj.clearedTerrainCells.add(key);
        proj.active = data.active as boolean;
        proj.distanceTraveled = data.distanceTraveled as number;
        proj.radius = (data.radius as number) ?? 5;
        proj.trailType = (data.trailType as 'bullet' | undefined) ?? undefined;
        proj.projectileType = (data.projectileType as string | undefined) ?? 'default';
        proj.spriteConfig = data.spriteConfig as SpriteProjectileConfig | undefined;
        if (data.particleTrail) proj.particleTrail = data.particleTrail as ProjectileParticleTrailDef;
        proj.passThroughEnemies = (data.passThroughEnemies as boolean | undefined) ?? false;
        proj.hitShape = (data.hitShape as 'circle' | 'rect' | undefined) ?? 'circle';
        proj.rectStartWidth = data.rectStartWidth as number | undefined;
        proj.rectEndWidth = data.rectEndWidth as number | undefined;
        if (data.summonSeedWeak !== undefined) proj.summonSeedWeak = data.summonSeedWeak as boolean;
        if (data.arcHeight !== undefined) proj.arcHeight = data.arcHeight as number;
        if (data.rotationSpeed !== undefined) proj.rotationSpeed = data.rotationSpeed as number;
        if (data.rotation !== undefined) proj.rotation = data.rotation as number;
        if (data.expireData && typeof data.expireData === 'object') {
            proj.expireData = { ...(data.expireData as Record<string, unknown>) };
        }
        if (typeof data.bounceRange === 'number') proj.bounceRange = data.bounceRange;
        if (typeof data.trailRadius === 'number') proj.trailRadius = data.trailRadius;
        if (data.trailTaper === true) proj.trailTaper = true;
        if (typeof data.trailColor === 'number') proj.trailColor = data.trailColor;
        const hitRule = parseHitRuleFromJSON(data.hitRule);
        if (hitRule) proj.hitRule = hitRule;
        const station = data.station as ProjectileStationState | undefined;
        if (station && typeof station.durationSec === 'number') {
            proj.station = {
                durationSec: station.durationSec,
                pulseIntervalSec: station.pulseIntervalSec,
                damageFraction: station.damageFraction,
                radiusScale: station.radiusScale,
                elapsed: station.elapsed ?? 0,
                pulses: station.pulses ?? 0,
                started: station.started === true,
                baseRadius: station.baseRadius ?? 0,
            };
        }
        proj.radiusOverFlight = parseRadiusOverFlight(data.radiusOverFlight);
        proj.gravityWell = parseGravityWellState(data.gravityWell);
        if (typeof data.sourceCastId === 'string' && data.sourceCastId) proj.sourceCastId = data.sourceCastId;
        return proj;
    }

    /** Grow to the station size and deal the arrival pulse. Heading (velocity) is kept for nudges. */
    private beginStation(engine: unknown): void {
        const station = this.station;
        if (!station || station.started) return;
        station.started = true;
        station.baseRadius = this.radius;
        station.elapsed = 0;
        station.pulses = 0;
        this.radius = station.baseRadius * station.radiusScale;
        this.runStationPulses(engine);
    }

    /** Sit still. Local time still advances, so haste and hitstop scale the stay with the flight. */
    private dwellInStation(dt: number, engine: unknown): void {
        const station = this.station;
        if (!station) return;
        station.elapsed += dt;
        this.runStationPulses(engine);
        if (station.elapsed + 1e-6 >= station.durationSec) this.stationFinished = true;
    }

    /** Fire every pulse whose quarter (or whatever the interval is) has come due, including the one at elapsed 0. */
    private runStationPulses(engine: unknown): void {
        const station = this.station;
        if (!station?.started || station.pulseIntervalSec <= 0) return;
        const maxPulses = Math.round(station.durationSec / station.pulseIntervalSec);
        while (
            station.pulses < maxPulses
            && station.elapsed + 1e-4 >= station.pulses * station.pulseIntervalSec
        ) {
            this.dealStationPulse(engine, station.damageFraction);
            station.pulses++;
        }
    }

    /**
     * One pulse: every enemy overlapping the (already grown) radius takes `damageFraction` of what a hit of the
     * projectile deals it. Separate from the flight's hit-once list, so an enemy the blade already
     * cut still takes the stay. A block on one enemy does not end the stay.
     * No hitstop here: the pulses are a cadence, and freezing the projectile would bunch them.
     */
    private dealStationPulse(engine: unknown, damageFraction: number): void {
        const eng = engine as {
            units?: Unit[];
            eventBus?: EventBus;
            gameTime?: number;
            getUnit?: (id: string) => Unit | undefined;
        } | null;
        const units = eng?.units;
        const eventBus = eng?.eventBus;
        if (!units || !eventBus) return;
        const gameTime = eng?.gameTime ?? 0;
        const sourceUnit = eng?.getUnit?.(this.sourceUnitId);
        const sourceAbility = getAbility(this.sourceAbilityId);
        const hit: { unit: Unit; amount: number }[] = [];
        for (const unit of units) {
            if (!unit.isAlive() || unit.isUntargetable()) continue;
            if (!canHit(this.hitRule, this.sourceTeamId, unit)) continue;
            if (unit.hasIFrames(gameTime)) continue;
            const dist = Math.hypot(unit.x - this.x, unit.y - this.y);
            if (dist > this.radius + unit.radius) continue;
            const full = getModifiedAbilityDamage(sourceUnit, this.damageTo(unit), sourceAbility?.damageModifierMultiplier);
            const amount = full * damageFraction;
            if (amount > 0) hit.push({ unit, amount });
        }
        hit.sort((a, b) => (a.unit.id < b.unit.id ? -1 : a.unit.id > b.unit.id ? 1 : 0));

        for (const { unit, amount } of hit) this.landPulseHit(engine, unit, amount, gameTime);
    }

    /**
     * A gravity well pulse's damage (`projectileGravityWell.ts`): `amount` before the caster's damage modifiers,
     * landed like a station pulse. True when it counts against the unit (landed or blocked); false on i-frames.
     */
    private dealGravityWellPulse(engine: unknown, unit: Unit, amount: number): boolean {
        const eng = engine as { gameTime?: number; getUnit?: (id: string) => Unit | undefined; eventBus?: EventBus } | null;
        if (!eng?.eventBus) return false;
        const gameTime = eng.gameTime ?? 0;
        if (unit.hasIFrames(gameTime)) return false;
        const sourceAbility = getAbility(this.sourceAbilityId);
        const modified = getModifiedAbilityDamage(eng.getUnit?.(this.sourceUnitId), amount, sourceAbility?.damageModifierMultiplier);
        if (modified <= 0) return false;
        this.landPulseHit(engine, unit, modified, gameTime);
        return true;
    }

    /**
     * One pulse's damage on one unit, shared by station pulses and gravity well pulses: a block stops it,
     * otherwise it lands as the projectile's attack (hit events and `projectile_hit`). No hitstop: pulses are a
     * cadence. Not added to the flight's hit-once list.
     */
    private landPulseHit(engine: unknown, unit: Unit, amount: number, gameTime: number): void {
        const eventBus = (engine as { eventBus?: EventBus } | null)?.eventBus;
        if (!eventBus) return;
        const sourceAbility = getAbility(this.sourceAbilityId);
        if (unit.activeAbilities && canAttackBeBlocked(unit, this.x, this.y, gameTime)) {
            const block = getBlockingArcForUnit(unit, gameTime);
            if (block) {
                executeBlock(
                    engine,
                    unit,
                    {
                        type: 'projectile',
                        projectile: this,
                        sourceUnitId: this.shooterId,
                        attackSourceX: this.x,
                        attackSourceY: this.y,
                    },
                    this.sourceAbilityId,
                    block,
                );
                return;
            }
        }
        dealAttackDamage(engine, unit, amount, this.attackInfoAt(), eventBus, attackInjuryOptions(sourceAbility));
        triggerAbilityEventFromAttack({
            engine: engine as {
                gameTime: number;
                roundNumber: number;
                getUnit(id: string): Unit | undefined;
                generateRandomInteger(min: number, max: number): number;
                eventBus: EventBus;
                getPlayerResearchNodes?: (playerId: string, treeId: string) => string[];
                interruptUnitAndRefundAbilities?: (unit: Unit) => void;
            },
            attackingAbilityId: this.sourceAbilityId,
            sourceUnitId: this.sourceUnitId,
            eventType: AbilityEventType.ON_ATTACK_HIT,
            hitResult: 'hit',
            primaryTarget: unit,
        });
        eventBus.emit('projectile_hit', {
            projectileId: this.id,
            targetUnitId: unit.id,
            damage: amount,
        });
    }

    private triggerExpireEffect(engine: unknown, hitUnitId?: string): void {
        if (!this.active) return;
        triggerAbilityEventFromProjectileExpiry({ engine, projectile: this, hitUnitId });
        getProjectileDef(this.projectileType).onExpire?.(this, engine as { addEffect?: (effect: Effect) => void });
        const caster = (engine as { getUnit?: (id: string) => Unit | undefined }).getUnit?.(this.sourceUnitId);
        if (!caster) {
            // The caster died and was cleared mid-flight: only abilities that opt in still land.
            getAbility(this.sourceAbilityId)?.onProjectileExpiredWithoutCaster?.(engine, this, hitUnitId);
            return;
        }
        const ability = getAbility(this.sourceAbilityId);
        ability?.onProjectileExpired?.(engine, caster, this, hitUnitId);
        if (this.onHitEffects?.length) {
            const hitUnit = hitUnitId
                ? (engine as { getUnit?: (id: string) => Unit | undefined }).getUnit?.(hitUnitId)
                : undefined;
            const impactTarget = hitUnit
                ? { x: hitUnit.x, y: hitUnit.y, radius: hitUnit.radius }
                : { x: this.x, y: this.y, radius: 0 };
            applyVisualEffectDefs(
                this.onHitEffects,
                { x: caster.x, y: caster.y, radius: caster.radius, characterId: '' },
                engine as EngineContext,
                { target: impactTarget },
            );
        }
    }

    private calculateDistanceContribution(
        fromX: number,
        fromY: number,
        toX: number,
        toY: number,
        terrainManager: TerrainManager | null,
    ): number {
        const dx = toX - fromX;
        const dy = toY - fromY;
        const totalDistance = Math.sqrt(dx * dx + dy * dy);
        if (totalDistance === 0) return 0;
        if (!terrainManager || this.modifiers.length === 0) return totalDistance;

        const steps = Math.max(1, Math.ceil(totalDistance));
        const segmentDistance = totalDistance / steps;
        let countedDistance = 0;

        for (let i = 0; i < steps; i++) {
            const tStart = i / steps;
            const tEnd = (i + 1) / steps;
            const sampleT = (tStart + tEnd) / 2;
            const sampleX = fromX + dx * sampleT;
            const sampleY = fromY + dy * sampleT;
            const terrainType = terrainManager.getTerrainAt(sampleX, sampleY) ?? TerrainType.Grass;
            if (shouldCountTraversalDistance({ terrainType, segmentDistance }, this.modifiers)) {
                countedDistance += segmentDistance;
            }
        }

        return countedDistance;
    }
}
