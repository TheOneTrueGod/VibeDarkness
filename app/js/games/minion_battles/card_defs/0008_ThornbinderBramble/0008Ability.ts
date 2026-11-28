/**
 * Thornbinder - AoE bramble slam: damage + a slowing patch that persists on the terrain
 * layer (owned by the terrain system, not this unit) until it naturally expires.
 *
 * Tile-based: the impact snaps to the tile the projectile lands on, and the footprint is a fixed
 * tile disc around it (`THORNBINDER_IMPACT_SHAPE`). Damage, thorns and both previews (windup and
 * in-flight) all read `resolveThornbinderImpactCells`, so the telegraph shows exactly the tiles that
 * get thorns. Light Hate weakens damage and slow, not the footprint, so the preview stays exact.
 */

import type { AbilityRecoveryRule, AbilityStatic, AbilityStateEntry, AttackBlockedInfo, IAbilityPreviewGraphics } from '../../abilities/Ability';
import type { ActiveAbility } from '../../game/types';
import { Projectile } from '../../game/projectiles/Projectile';
import { Effect } from '../../game/effects/Effect';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import type { Unit } from '../../game/units/Unit';
import { HitboxSpec } from '../../hitboxes';
import type { HitboxEngineContext, HitboxPreviewCaster } from '../../hitboxes';
import { type CardDef } from '../types';
import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';
import { getPixelTargetPosition, damageEnemiesInTiles, placeJitteredGroundThorns } from '../../abilities/targetHelpers';
import { cellsAroundPoint, tileShapes } from '../../hitboxes/TileAreaHitboxSpec';
import { tileCentre, worldToTile, type TileCoord } from '../../abilities/tileAreaHelpers';
import { clampToMaxRange, drawTileAreaTelegraph } from '../../abilities/previewHelpers';
import { TELEGRAPH_STYLES } from '../../abilities/telegraphStyles';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { tryDamageOrBlock } from '../../abilities/blockingHelpers';
import { knockbackCtxFromEngine, tryApplyKnockbackByTier } from '../../crowdControl/knockbackKeywords';
import type { KnockbackSource } from '../../game/units/unitTypes';
import type { EventBus } from '../../game/EventBus';
import { isLightHateWeakened } from '../../game/lightHate';
import type { TerrainLayerManager } from '../../game/TerrainLayerManager';
import { ROUND_DURATION } from '../../game/gameConstants';
import { DARK_THORN_DURATION_ROUNDS } from '../../game/terrainEffects/tileTransitions';
import { getCastElapsedAt } from '../../game/time/actorClock';

export const THORNBINDER_ABILITY_ID = `${formatGroupId(AbilityGroupId.Enemy)}08`;

// Once per round: the AI falls back to Slime Shot (0001) the rest of the time.
const MAX_USES = 1;
const RECOVERIES: AbilityRecoveryRule[] = [
    { chargeType: 'staminaCharge', chargesPerRecovery: 1, usesRecovered: 1 },
];
/** Base windup before the +50% reactability stretch. */
const THORNBINDER_BASE_WINDUP = 1.3;
/** Windup ends / projectile launches at this elapsed time (seconds). */
export const THORNBINDER_LOCK_TIME = THORNBINDER_BASE_WINDUP * 1.5;
const LOCK_TIME = THORNBINDER_LOCK_TIME;
/** Original max-range flight window before {@link THORNBINDER_PROJECTILE_SLOWDOWN}. */
const THORNBINDER_BASE_FLIGHT_DURATION = 0.55;
/** Projectile speed divisor — flight time scales by this factor. */
export const THORNBINDER_PROJECTILE_SLOWDOWN = 4;
/** Projectile flight window after lock at max range (kept when windup was stretched). */
export const THORNBINDER_FLIGHT_DURATION =
    THORNBINDER_BASE_FLIGHT_DURATION * THORNBINDER_PROJECTILE_SLOWDOWN;
const STRIKE_TIME = LOCK_TIME + THORNBINDER_FLIGHT_DURATION;
// A tiny amount over half a round, so back-to-back banked uses land just past the round midpoint.
const COOLDOWN_END = ROUND_DURATION / 2 + 0.1;
/** Impact AoE radius in px (VFX size + the tile disc radius below). */
export const THORNBINDER_BASE_RADIUS = 95;
const BASE_RADIUS = THORNBINDER_BASE_RADIUS;
/**
 * Tile footprint of the impact: every tile whose centre is within BASE_RADIUS of the landing tile's
 * centre (95px / 40px = 2.375 tiles -> 5x5 minus the corners, 21 tiles). Same cells the old circle
 * covered when it landed on a tile centre.
 */
export const THORNBINDER_IMPACT_SHAPE = tileShapes.disc(BASE_RADIUS / CELL_SIZE);

/** The tiles a bramble landing at `landing` covers (damage, thorns and previews share this). */
export function resolveThornbinderImpactCells(landing: { x: number; y: number }): TileCoord[] {
    return cellsAroundPoint(landing, THORNBINDER_IMPACT_SHAPE);
}

const THORN_TELEGRAPH = TELEGRAPH_STYLES.danger;
const BASE_DAMAGE = 3;
const WEAKENED_DAMAGE = 2;
const SLOW_MULT_NORMAL = 0.52;
const SLOW_MULT_WEAKENED = 0.72;
const BRAMBLE_CLEAR_BEFORE_NEXT_SEC = 0.15;
const KNOCKBACK_TIER = 1;
export const THORNBINDER_TARGETING_RANGE = 320;
const TARGETING_RANGE = THORNBINDER_TARGETING_RANGE;
const DURATION_JITTER_IN_SECONDS = 1;
// Flight time = THORNBINDER_FLIGHT_DURATION at max range; faster for closer targets.
export const THORN_PROJECTILE_SPEED = TARGETING_RANGE / THORNBINDER_FLIGHT_DURATION;
const ARC_HEIGHT = 100;

class ThornbinderHitboxSpec extends HitboxSpec {
    get maxRange(): number { return TARGETING_RANGE; }
    renderTargetingPreview(gr: IAbilityPreviewGraphics, caster: HitboxPreviewCaster, _mouseWorld: { x: number; y: number }, _units: Unit[]): Unit[] {
        gr.circle(caster.x, caster.y, TARGETING_RANGE);
        gr.stroke({ width: 1, color: 0xef4444, alpha: 0.35 });
        return [];
    }
    resolveTargets(_caster: Unit, _aimPoint: { x: number; y: number }, _units: Unit[]): Unit[] { return []; }
    // Targeting range only - impact hits use the tile footprint (damageEnemiesInTiles).
    resolveHits(_engine: HitboxEngineContext, _caster: Unit, _aimX: number, _aimY: number): Unit[] { return []; }
}
const THORNBINDER_HITBOX = new ThornbinderHitboxSpec();

interface EngineLike {
    units: Unit[];
    gameTime: number;
    eventBus: EventBus;
    terrainLayers: TerrainLayerManager;
    lightLevelEnabled: boolean;
    globalLightLevel: number;
    terrainManager: { grid: import('../../terrain/TerrainGrid').TerrainGrid } | null;
    addEffect(effect: Effect): void;
    getAllLightSources(): import('../../game/LightGrid').LightSource[];
    generateRandomInteger(min: number, max: number): number;
}

export const ThornbinderBrambleAbility: AbilityStatic = {
    id: THORNBINDER_ABILITY_ID,
    name: 'Thornbinder Bramble',
    image: '',
    resourceCost: null,
    rechargeTurns: 1,
    maxUses: MAX_USES,
    recoveries: RECOVERIES,
    durationJitterInSeconds: DURATION_JITTER_IN_SECONDS,
    prefireTime: STRIKE_TIME,
    windupMovement: 'swift',
    abilityTimings: [
        { id: 'windup', start: 0, end: LOCK_TIME, abilityPhase: AbilityPhase.Windup },
        {
            id: 'strike',
            start: LOCK_TIME,
            end: STRIKE_TIME,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: { kind: 'select', label: 'Ground', hitbox: THORNBINDER_HITBOX, filter: 'any', allowMiss: true },
            behaviour: CastBehaviours.ProjectileLaunch()
                .withSpeed(THORN_PROJECTILE_SPEED)
                .withMaxRange(TARGETING_RANGE)
                .withProjectileType('bramble_spike')
                .withPassThroughEnemies()
                .withArcHeight(ARC_HEIGHT),
        },
        { id: 'cooldown', start: STRIKE_TIME, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [],
    aiSettings: {
        minRange: 0,
        maxRange: TARGETING_RANGE,
        // Beats the Slime Shot fallback (priority 0) while it has a use left; Thorn Stomp (2) still wins.
        priority: 1,
        // One bramble per round; once spent the AI picks the fallback instead of re-queueing this.
        maxUsesPerRound: 1,
        // This is a ground-target cast (targets: []); without this the AI would treat it as
        // always valid regardless of distance to the locked pursuit target.
        enforceRangeWhenUntargeted: true,
    },

    /** Base damage per hit (before modifiers); read by damage-per-round estimates. */
    getDamage(): number {
        return BASE_DAMAGE;
    },

    getTooltipText(): string[] {
        return [
            `Slam the ground, dealing damage, {Knockback ${KNOCKBACK_TIER}}, and leaving bramble that slows movement`,
            'Weakened by bright light (Light Hate)',
        ];
    },
    getAbilityStates(): AbilityStateEntry[] {
        return [];
    },

    onProjectileExpired(engine: unknown, caster: Unit, projectile: Projectile): void {
        const eng = engine as EngineLike;
        // Snap the impact to the landing tile: everything below is tile-based.
        const pos = tileCentre(worldToTile(projectile.x, projectile.y));
        const cells = resolveThornbinderImpactCells(pos);

        const weakened = isLightHateWeakened(caster, eng);
        const radius = BASE_RADIUS;
        const damage = weakened ? WEAKENED_DAMAGE : BASE_DAMAGE;
        const slowMult = weakened ? SLOW_MULT_WEAKENED : SLOW_MULT_NORMAL;

        const knockbackCtx = knockbackCtxFromEngine(eng);
        const knockbackSource: KnockbackSource = { unitId: caster.id, abilityId: THORNBINDER_ABILITY_ID };
        // Impact discovery by tile (damageEnemiesInTiles); env thorns below ignore iframes.
        damageEnemiesInTiles({
            engine: eng,
            caster,
            tiles: cells,
            origin: pos,
            damage,
            abilityId: THORNBINDER_ABILITY_ID,
            attackType: 'melee',
            onHit: (unit) => {
                tryDamageOrBlock(unit, {
                    engine: eng,
                    gameTime: eng.gameTime,
                    eventBus: eng.eventBus,
                    attackerX: pos.x,
                    attackerY: pos.y,
                    attackerId: caster.id,
                    abilityId: THORNBINDER_ABILITY_ID,
                    damage,
                    attackType: 'melee',
                });
                // Away from the impact point, mirroring Thorn Stomp's radially-outward knockback.
                tryApplyKnockbackByTier(unit, KNOCKBACK_TIER, knockbackSource, pos.x, pos.y, knockbackCtx);
            },
        });

        // Thorns last roughly two rounds (unless a cell deals damage and destroys itself).
        const baseExpiresAt =
            eng.gameTime + DARK_THORN_DURATION_ROUNDS * ROUND_DURATION - BRAMBLE_CLEAR_BEFORE_NEXT_SEC;
        placeJitteredGroundThorns({
            engine: eng,
            caster,
            center: pos,
            radius,
            effectType: 'dark_thorn',
            placedAtGameTime: eng.gameTime,
            baseExpiresAtGameTime: baseExpiresAt,
            durationJitterInSeconds: DURATION_JITTER_IN_SECONDS,
            ownerAbilityId: THORNBINDER_ABILITY_ID,
            params: { slowMult },
            idPrefix: `bramble-${caster.id}-${eng.gameTime}`,
            cells,
        });

        eng.addEffect(new Effect({
            x: pos.x,
            y: pos.y,
            duration: 0.6,
            effectType: 'BrambleExplosion',
            effectRadius: radius,
        }));
    },
    onAttackBlocked(_engine: unknown, _defender: Unit, _attackInfo: AttackBlockedInfo): void {},

    // Pre-launch only: the arcing trajectory line while winding up. Stays caster-driven since
    // there's no projectile yet — if the caster is interrupted/killed during windup, the cast
    // never fires and there's nothing to preserve.
    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: ActiveAbility,
        gameTime: number,
    ): void {
        const elapsed = getCastElapsedAt(activeAbility, gameTime);
        if (elapsed >= LOCK_TIME) return;

        const aim = getPixelTargetPosition(activeAbility.targets, 0);
        if (!aim) return;
        // The projectile is capped at TARGETING_RANGE, so the landing is the clamped aim.
        const clamped = clampToMaxRange(caster, aim, TARGETING_RANGE);
        const target = { x: clamped.endX, y: clamped.endY };

        const lineFadeT = elapsed / LOCK_TIME;
        const dx = target.x - caster.x;
        const dy = target.y - caster.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const arcH = Math.min(dist * 0.4, ARC_HEIGHT);
        const ctrlX = (caster.x + target.x) / 2;
        const ctrlY = (caster.y + target.y) / 2 - arcH;
        const SEGS = 16;
        for (let i = 0; i <= SEGS; i++) {
            const t = i / SEGS;
            const mt = 1 - t;
            const bx = mt * mt * caster.x + 2 * mt * t * ctrlX + t * t * target.x;
            const by = mt * mt * caster.y + 2 * mt * t * ctrlY + t * t * target.y;
            if (i === 0) gr.moveTo(bx, by);
            else gr.lineTo(bx, by);
        }
        gr.stroke({ color: 0xef4444, width: 2, alpha: 0.25 + 0.45 * lineFadeT });

        // Exact impact tiles at the landing spot, fading in over the windup - mirrors the
        // projectile-driven telegraph below so the danger zone is visible before launch too.
        drawTileAreaTelegraph(gr, resolveThornbinderImpactCells(target), {
            ...THORN_TELEGRAPH,
            strokeAlpha: 0.25 + 0.55 * lineFadeT,
            fillAlpha: THORN_TELEGRAPH.fillAlpha * lineFadeT,
        });
    },

    // Post-launch: the exact impact tiles, driven by the projectile itself so it keeps
    // rendering (and lands in sync with the real impact) even if the caster is interrupted or
    // killed while the projectile is still in flight.
    projectileRendersActivePreview: true,
    renderProjectilePreview(gr: IAbilityPreviewGraphics, projectile: unknown, _gameTime: number): void {
        const proj = projectile as Projectile;
        const speed = Math.hypot(proj.velocityX, proj.velocityY);
        if (speed <= 0 || proj.maxDistance <= 0) return;

        // The projectile only knows its current position, not its landing spot — project it
        // forward along its (straight-line, constant-velocity) travel direction by the
        // remaining distance to reconstruct the target.
        const remaining = proj.maxDistance - proj.distanceTraveled;
        const targetX = proj.x + (proj.velocityX / speed) * remaining;
        const targetY = proj.y + (proj.velocityY / speed) * remaining;
        const progress = Math.min(1, proj.distanceTraveled / proj.maxDistance);

        // Exact tiles that will get thorns; brightens and fills in as impact nears.
        drawTileAreaTelegraph(gr, resolveThornbinderImpactCells({ x: targetX, y: targetY }), {
            ...THORN_TELEGRAPH,
            strokeAlpha: 0.25 + 0.65 * progress,
            fillAlpha: 0.08 + 0.22 * progress,
        });
    },
};

export const ThornbinderBrambleCard: CardDef = {
    abilityId: THORNBINDER_ABILITY_ID,
};
