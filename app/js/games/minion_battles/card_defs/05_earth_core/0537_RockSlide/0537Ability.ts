/**
 * Rock Slide — Earth Core ground ability. The caster rips a rock tile out of the ground within two
 * tiles, picks one of the four tiles next to them, and punches the rock down that line as a fast
 * projectile that damages the first five enemies, knocks every enemy it touches off to the side,
 * and comes to rest as a new rock tile. Each cast costs `ROCK_SLIDE_ROCK_COST` rock.
 *
 * `buildRockSlideAbility` builds the whole cast from a `RockSlideVariant`; Impact Wall (0538) is the
 * `wall` variant: it punches three rocks side by side (the picked tile and the two beside it, across
 * the slide). Each has the full effect, but the volley strikes each unit once between them, and each
 * comes to rest as its own rock tile. A side rock whose start tile is not spawnable is skipped.
 * The source may be a Brick tile, with or without brick access: the slide uses it and leaves it standing.
 *
 * Timeline (seconds):
 *   0.00        pick the rock (interactive select; the shake starts on the windup)
 *   0.00-0.40   windup: caster shakes, chips fly from the rock into the caster
 *   0.40        the rock is destroyed (becomes rubble); the direction select starts here
 *   0.40-0.417  pick the direction (one-tick interactive select, entered on the tick after the gate
 *               tick; chips fly out of the caster)
 *   0.70        the rock projectile appears, held, on the picked tile
 *   0.70-1.00   punch: slide-in, then slide-out at launch
 *   0.85        the held projectile is released and flies (up to 5 tiles, ~0.74s)
 *   1.00-1.70   cooldown: ends just after a full-range flight lands; the caster can move
 *
 * Interrupts run through `interruptUnitAbilities`. The destroyed rock stays destroyed. A held
 * projectile is cancelled and its tile becomes rock (`withHold.onCancelled`). Once released it flies
 * on regardless, and an interrupt during cooldown ends the cast (`interruptPolicy`).
 */

import { SPELL_CIRCLE_STYLE_EARTH_LIGHT } from '../../../game/spellCircles/spellCircles';
import type { AbilityStatic, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { ProjectileLaunchBehaviour } from '../../../abilities/CastBehaviours/ProjectileLaunchBehaviour';
import type {
    CastBehaviourBaseContext,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
} from '../../../abilities/castBehaviourTypes';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import type { Unit } from '../../../game/units/Unit';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import type { Projectile } from '../../../game/projectiles/Projectile';
import type { TerrainManager } from '../../../terrain/TerrainManager';
import { type CardDef } from '../../types';
import { tileCentre, worldToTile, type TileCoord } from '../../../abilities/tileAreaHelpers';
import { parallelLaneOrigins } from '../../../abilities/CastBehaviours/ProjectileLaunchBehaviour';
import { drawArrow, drawTileAreaTelegraph } from '../../../abilities/previewHelpers';
import { TELEGRAPH_STYLES } from '../../../abilities/telegraphStyles';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { WATER_TERRAIN_TYPES } from '../../../terrain/TerrainType';
import { TERRAIN_CLEARS } from '../../../game/terrainEffects/terrainClearing';
import {
    ROCK_SLIDE_CAST_RANGE,
    ROCK_SLIDE_PICK_END,
    ROCK_SLIDE_AIM_START,
    ROCK_SLIDE_AIM_END,
    ROCK_SLIDE_SPAWN_TIME,
    ROCK_SLIDE_LAUNCH_TIME,
    ROCK_SLIDE_SLIDE_END_TIME,
    ROCK_SLIDE_CAST_TIME,
    ROCK_SLIDE_PUNCH_DISTANCE,
    ROCK_SLIDE_DAMAGE,
    ROCK_SLIDE_MAX_DAMAGE_TARGETS,
    ROCK_SLIDE_KNOCKBACK_TIER,
    ROCK_SLIDE_TRAVEL_TILES,
    ROCK_SLIDE_PROJECTILE_SPEED,
    ROCK_SLIDE_PROJECTILE_RADIUS,
    ROCK_SLIDE_RECHARGE_TURNS,
    ROCK_SLIDE_MAX_USES,
    ROCK_SLIDE_ROCK_COST,
} from '../earthCoreConstants';
import {
    ROCK_PICK_HITBOX,
    DIRECTION_PICK_HITBOX,
    DIRECTION_PICK_WALL_HITBOX,
    resolveRockTile,
    resolveSlideDirection,
    isSlideSpawnTile,
    isSlideSourceTile,
    isUnbrokenSlideSource,
    slideLaneTiles,
} from './rockSlideHelpers';
import {
    spawnRockSlideInwardChips,
    spawnRockSlideOutwardChips,
    spawnRockSlideBreak,
    spawnRockSlideSettle,
} from './rockSlideVfx';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import { STONE_WALL_LENGTH } from '../earthCoreConstants';

const ABILITY_ID = '0537';
const ROCK_LABEL = 'Rock';
const DIRECTION_LABEL = 'Direction';

/** Positional fallback index of the direction pick (the rock pick is index 0). */
const DIRECTION_TARGET_INDEX = 1;

/** Fraction of the punch window at which the caster reaches the rock (the launch). */
const PUNCH_IMPACT_AT = (ROCK_SLIDE_LAUNCH_TIME - ROCK_SLIDE_SPAWN_TIME) / (ROCK_SLIDE_SLIDE_END_TIME - ROCK_SLIDE_SPAWN_TIME);

const ROCK_SLIDE_IMAGE = `<svg width="40" height="40" xmlns="http://www.w3.org/2000/svg">
  <rect x="5" y="9" width="22" height="22" rx="3" fill="#757575" stroke="#4a4a4a" stroke-width="2"/>
  <path d="M10 16 L16 22 L13 28" fill="none" stroke="#3c3c3c" stroke-width="2"/>
  <path d="M29 14 L36 20 L29 26" fill="none" stroke="#e5e7eb" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

// ---- Helpers ----

type Point = { x: number; y: number };

function terrainOf(engine: unknown): TerrainManager | null {
    return (engine as { terrainManager?: TerrainManager | null }).terrainManager ?? null;
}

function pixelOf(target: ResolvedTarget | undefined): Point | null {
    return target?.type === 'pixel' && target.position ? target.position : null;
}

/** The rock tile a cast target points at (rock pick), or null. */
function rockTileOf(caster: Unit, target: ResolvedTarget | undefined): TileCoord | null {
    const pos = pixelOf(target);
    return pos ? resolveRockTile(caster, pos) : null;
}

/** The direction pick a cast target points at (adjacent cardinal tile and unit direction), or null. */
function directionOf(caster: Unit, target: ResolvedTarget | undefined): ReturnType<typeof resolveSlideDirection> {
    const pos = pixelOf(target);
    return pos ? resolveSlideDirection(caster, pos) : null;
}

/**
 * A pick by label (interactive runs), falling back to its positional slot (committed runs).
 * Used for previews, which read the cast's targets directly.
 */
function pickPosition(active: ActiveAbility, label: string, index: number): Point | null {
    return pixelOf(active.targetsByLabel?.[label] ?? active.targets[index]);
}

/**
 * Rock settling into the tile under a point, used when a held projectile is cancelled or lands.
 * A projectile stopped by a wall rests on the last free point before it, so this is the tile in
 * front of the wall. The settle effect is centred on that tile, not on the wall face.
 * Each rock of an Impact Wall volley settles its own tile.
 */
function settleRockAt(engine: AbilityEngineContext, x: number, y: number): void {
    const tile = worldToTile(x, y);
    engine.terrainManager?.createOrMarkRock(tile.col, tile.row);
    const centre = tileCentre(tile);
    spawnRockSlideSettle(engine, centre.x, centre.y);
}

/**
 * Wall launch lanes: the picked tile and the tiles beside it across the slide. A side lane whose
 * tile is not spawnable (rock, wall, water...) does not fire.
 */
function wallLanes(ctx: CastBehaviourSetupContext, origin: Point, dir: Point): Point[] {
    const tm = ctx.engine.terrainManager;
    const [centre, ...sides] = parallelLaneOrigins(origin, dir, STONE_WALL_LENGTH, CELL_SIZE);
    return [centre!, ...sides.filter((p) => tm != null && isSlideSpawnTile(tm, worldToTile(p.x, p.y)))];
}

/**
 * Step 2: the picked rock becomes rubble at the end of the windup (it banks no rock: the cast costs rock).
 * A Brick source is left standing.
 */
function destroyPickedRock(ctx: CastBehaviourTickContext): void {
    const tile = rockTileOf(ctx.caster, ctx.target);
    const tm = ctx.engine.terrainManager;
    if (!tile || !tm || isUnbrokenSlideSource(tm, tile)) return;
    if (tm.destroyRock(tile.col, tile.row, ctx.caster.id)) {
        const c = tileCentre(tile);
        spawnRockSlideBreak(ctx.engine, c.x, c.y);
    }
}

/** The held projectile: starts on the spawn tile, flies along the direction, and stops at walls. */
function rockLaunch(variant: RockSlideVariant): ProjectileLaunchBehaviour {
    const launch = CastBehaviours.ProjectileLaunch()
        .withProjectileType('rock_slide')
        .withRadius(ROCK_SLIDE_PROJECTILE_RADIUS)
        .withSpeed(ROCK_SLIDE_PROJECTILE_SPEED)
        .withMaxRange(ROCK_SLIDE_TRAVEL_TILES * CELL_SIZE)
        .withResolveDamage(() => variant.damage)
        .withHitPolicy({
            damagingHits: ROCK_SLIDE_MAX_DAMAGE_TARGETS,
            overflow: 'knockbackOnly',
            knockback: { tier: ROCK_SLIDE_KNOCKBACK_TIER, direction: { kind: 'sideOfTravel', angleDeg: 45 } },
        })
        .withModifiers(['stopsAtWalls'])
        // Slides along the ground, so any water (shallow included) stops it; the rock sinks into that tile.
        .withCollidesWithTerrain([...WATER_TERRAIN_TYPES])
        .withTerrainClear(TERRAIN_CLEARS.scour)
        .withOrigin((ctx: CastBehaviourSetupContext) => {
            const dir = directionOf(ctx.caster, ctx.target);
            return dir ? tileCentre(dir.tile) : { x: ctx.caster.x, y: ctx.caster.y };
        })
        .withDirection((ctx: CastBehaviourSetupContext) => {
            const dir = directionOf(ctx.caster, ctx.target);
            return dir ? { x: dir.dirCol, y: dir.dirRow } : null;
        })
        .withHold({
            onCancelled: (ctx, projectile) => settleRockAt(ctx.engine, projectile.x, projectile.y),
        });
    return variant.wall ? launch.withLanes(wallLanes) : launch;
}

/**
 * Render-only punch direction (the caster leans toward the picked tile). CasterSlide reads it once,
 * when the punch opens. The caster is still movement-locked then, so it is the same cardinal the held
 * launch uses, and walking after the launch cannot flip the slide-out.
 */
function punchDirection(ctx: CastBehaviourBaseContext): Point | null {
    const dir = directionOf(ctx.caster, ctx.target);
    return dir ? { x: dir.dirCol, y: dir.dirRow } : null;
}

function buildTimings(variant: RockSlideVariant): AbilityTimingInterval[] {
    return [
        {
            // One-tick select at t=0: the rock is chosen before any cast time elapses (deferred first select).
            id: 'pickRock',
            start: 0,
            end: ROCK_SLIDE_PICK_END,
            abilityPhase: AbilityPhase.Active,
            targetDef: {
                kind: 'select',
                label: ROCK_LABEL,
                hitbox: ROCK_PICK_HITBOX,
                filter: 'any',
                allowMiss: true,
                validatePick({ caster, engine, pick }) {
                    const tm = terrainOf(engine);
                    const tile = pick.type === 'pixel' && pick.position ? resolveRockTile(caster, pick.position) : null;
                    // Rock the caster may break, or Brick (which any caster may use; it is left standing).
                    return tm !== null && tile !== null && isSlideSourceTile(tm, tile, caster.id);
                },
            },
        },
        {
            id: 'windup',
            start: ROCK_SLIDE_PICK_END,
            end: ROCK_SLIDE_AIM_START,
            abilityPhase: AbilityPhase.Windup,
            targetDef: { kind: 'hit', labels: [ROCK_LABEL] },
            castBehaviours: [
                {
                    timingStart: 'start',
                    behaviour: CastBehaviours.Instant((ctx) => {
                        const tile = rockTileOf(ctx.caster, ctx.target);
                        if (tile) spawnRockSlideInwardChips(ctx.engine, ctx.caster, tileCentre(tile));
                    }),
                },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.CasterShake({ from: 1, to: 3 }),
                },
                // Light Earth spell circle, part 1: a few stones hop up and drop as the picked rock breaks.
                { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.SpellCircle({ style: SPELL_CIRCLE_STYLE_EARTH_LIGHT }) },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.Instant(destroyPickedRock, { at: 'end' }),
                },
            ],
        },
        {
            id: 'pickDirection',
            start: ROCK_SLIDE_AIM_START,
            end: ROCK_SLIDE_AIM_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: {
                kind: 'select',
                label: DIRECTION_LABEL,
                // The wall variant telegraphs all three lanes.
                hitbox: variant.wall ? DIRECTION_PICK_WALL_HITBOX : DIRECTION_PICK_HITBOX,
                filter: 'any',
                allowMiss: true,
                validatePick({ caster, engine, pick }) {
                    const tm = terrainOf(engine);
                    if (!tm || pick.type !== 'pixel' || !pick.position) return false;
                    const dir = resolveSlideDirection(caster, pick.position);
                    return dir != null && isSlideSpawnTile(tm, dir.tile);
                },
            },
            castBehaviours: [
                {
                    timingStart: 'start',
                    behaviour: CastBehaviours.Instant((ctx) => {
                        const dir = directionOf(ctx.caster, ctx.target);
                        if (dir) spawnRockSlideOutwardChips(ctx.engine, ctx.caster, dir.dirCol, dir.dirRow);
                    }),
                },
            ],
        },
        {
            id: 'charge',
            start: ROCK_SLIDE_AIM_END,
            end: ROCK_SLIDE_SPAWN_TIME,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            castBehaviours: [
                // Light Earth spell circle, part 2: the stones hop again and drop as the rock appears to fly.
                { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.SpellCircle({ style: SPELL_CIRCLE_STYLE_EARTH_LIGHT }) },
            ],
        },
        {
            id: 'punch',
            start: ROCK_SLIDE_SPAWN_TIME,
            end: ROCK_SLIDE_SLIDE_END_TIME,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: { kind: 'hit', labels: [DIRECTION_LABEL] },
            castBehaviours: [
                {
                    // The projectile is held from the start of the punch and released when the slide-in ends.
                    timingStart: 'start',
                    timingEnd: ROCK_SLIDE_LAUNCH_TIME - ROCK_SLIDE_SPAWN_TIME,
                    targetIndex: DIRECTION_TARGET_INDEX,
                    behaviour: rockLaunch(variant),
                },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    targetIndex: DIRECTION_TARGET_INDEX,
                    behaviour: CastBehaviours.CasterSlide({
                        forwardDistance: ROCK_SLIDE_PUNCH_DISTANCE,
                        backwardDistance: 0,
                        impactAt: PUNCH_IMPACT_AT,
                        direction: punchDirection,
                    }),
                },
            ],
        },
        { id: 'cooldown', start: ROCK_SLIDE_SLIDE_END_TIME, end: ROCK_SLIDE_CAST_TIME, abilityPhase: AbilityPhase.Cooldown },
    ];
}

// ---- Ability ----

/** What sets one Rock Slide card apart from another (Rock Slide 0537, Impact Wall 0538). */
export interface RockSlideVariant {
    id: string;
    name: string;
    flavorText: string;
    image: string;
    /** Three rocks side by side across the slide instead of one. */
    wall: boolean;
    /** Damage each rock deals. */
    damage: number;
    rockCost: number;
    maxUses: number;
    tooltip: string[];
    abilityModes?: AbilityStatic['abilityModes'];
}

/** A Rock Slide card: the shared cast (rock pick, direction pick, held launch) for one variant. */
export function buildRockSlideAbility(variant: RockSlideVariant): AbilityStatic {
    return defineAbility({
        id: variant.id,
        name: variant.name,
        flavorText: variant.flavorText,
        image: variant.image,
        resourceCost: { resourceId: 'rock', amount: variant.rockCost },
        rechargeTurns: ROCK_SLIDE_RECHARGE_TURNS,
        maxUses: variant.maxUses,
        prefireTime: ROCK_SLIDE_AIM_START,
        abilityTimings: buildTimings(variant),
        targets: [],
        windupMovement: 'stopped',
        windupMovementUntil: ROCK_SLIDE_LAUNCH_TIME,
        interruptPolicy: { duringCooldown: 'end' },
        aiSettings: { minRange: 0, maxRange: ROCK_SLIDE_CAST_RANGE },
        ...(variant.abilityModes ? { abilityModes: variant.abilityModes } : {}),

        getRange(): { minRange: number; maxRange: number } {
            return { minRange: 0, maxRange: ROCK_SLIDE_CAST_RANGE };
        },

        getTooltipText(): string[] {
            return variant.tooltip;
        },

        onProjectileExpired(engine: unknown, _caster: Unit, projectile: Projectile): void {
            const eng = engine as AbilityEngineContext;
            const hit = projectile.stoppedAtTerrain;
            if (hit && WATER_TERRAIN_TYPES.includes(hit.terrainType)) {
                // Reached water: the rock sinks into that tile.
                settleRockAt(eng, tileCentre(hit).x, tileCentre(hit).y);
                return;
            }
            // Hit a wall or ran out of range: the rock comes to rest on the tile it stopped over.
            settleRockAt(eng, projectile.x, projectile.y);
        },

        /** Keeps the picks visible after they are made: the rock tile until it is destroyed, the arrow until launch. */
        renderActivePreview(
            gr: IAbilityPreviewGraphics,
            caster: Unit,
            active: ActiveAbility,
            gameTime: number,
        ): void {
            const elapsed = getCastElapsedAt(active, gameTime);
            if (elapsed < ROCK_SLIDE_AIM_START) {
                const rockPos = pickPosition(active, ROCK_LABEL, 0);
                const rockTile = rockPos ? resolveRockTile(caster, rockPos) : null;
                if (rockTile) {
                    drawTileAreaTelegraph(gr, [rockTile], { ...TELEGRAPH_STYLES.danger, fillAlpha: 0.2 });
                }
            }
            if (elapsed >= ROCK_SLIDE_AIM_START && elapsed < ROCK_SLIDE_LAUNCH_TIME) {
                const aimPos = pickPosition(active, DIRECTION_LABEL, DIRECTION_TARGET_INDEX);
                const dir = aimPos ? resolveSlideDirection(caster, aimPos) : null;
                if (dir) {
                    drawTileAreaTelegraph(gr, slideLaneTiles(dir, variant.wall), TELEGRAPH_STYLES.danger);
                    drawArrow(gr, tileCentre(dir.tile), dir.dirCol, dir.dirRow, TELEGRAPH_STYLES.danger.color);
                }
            }
        },
    });
}

export const RockSlideAbility_0537: AbilityStatic = buildRockSlideAbility({
    id: ABILITY_ID,
    name: 'Rock Slide',
    flavorText: 'The hillside comes down where you point.',
    image: ROCK_SLIDE_IMAGE,
    wall: false,
    damage: ROCK_SLIDE_DAMAGE,
    rockCost: ROCK_SLIDE_ROCK_COST,
    maxUses: ROCK_SLIDE_MAX_USES,
    tooltip: [
        `Launch nearby stone, dealing {${ROCK_SLIDE_DAMAGE}} damage to up to {${ROCK_SLIDE_MAX_DAMAGE_TARGETS}} enemies`,
        `{Knockback ${ROCK_SLIDE_KNOCKBACK_TIER}}`,
    ],
});

export const RockSlideCard: CardDef = {
    abilityId: ABILITY_ID,
};
