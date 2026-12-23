/**
 * Stone Tomb — Earth Core two-stage ground ability. The caster winds up, shaking, while stones lift
 * off the ground in a ring around them (the Earth spell circle) and slam down as the first punch
 * lands. Just before that punch they pick a tile: the target tile and its
 * four orthogonal neighbours (a plus sign) are telegraphed in red and rumble. Then the caster punches
 * once, for the centre hit.
 *
 * Stage 1 (the punch): enemies in the centre tile take 15 damage and all units there (allies
 * undamaged) are knocked back away from the centre of that tile, then a rock is raised there.
 * Stage 2 (0.3s later, no punch): enemies in any tile of the plus take 9 damage, then the four
 * outer tiles become gravel (Rubble). Only the centre is rock. Each enemy takes damage once per
 * cast: anyone already struck by stage 1 (even if knocked into the gravel) is skipped.
 *
 * Costs 2 rock; 2 uses per round. Centre may sit up to 6 tiles (Chebyshev) from the caster.
 * `buildStoneTombAbility` builds the whole cast from a `StoneTombVariant`; Rock Wall (0539) is the
 * `wall` variant: a 3x1 stone line across the caster's front and gravel on every tile that touches
 * that line. Stone tiles deal the centre damage; gravel deals the outer damage.
 *
 * Timeline (seconds):
 *   0.00-0.85   windup: caster shakes; the Earth spell circle lifts stones, which slam down at stage 1
 *   0.85-0.867  pick the tomb tile (gated one-tick select: ITS pauses here, as late as possible)
 *   0.867-1.00  punch 1 slide-in; the marked tiles rumble
 *   1.00        stage 1: damage, knockback and the centre rock; punch 1 slide-out to 1.15
 *   1.15-1.30   pause (the caster stays still)
 *   1.30        stage 2: damage and the outer gravel (no punch)
 *   1.45-2.00   cooldown
 */

import type { AbilityStatic, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type {
    CastBehaviourBaseContext,
    CastBehaviourEntry,
    CastBehaviourTickContext,
} from '../../../abilities/castBehaviourTypes';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import type { Unit } from '../../../game/units/Unit';
import type { ResolvedTarget, ActiveAbility } from '../../../game/types';
import { Effect } from '../../../game/effects/Effect';
import { areEnemies } from '../../../game/teams';
import { type CardDef } from '../../types';
import { tileAreaHitbox, tileShapes } from '../../../hitboxes/TileAreaHitboxSpec';
import { getUnitsInTiles, tileCentre, type TileCoord } from '../../../abilities/tileAreaHelpers';
import { SPELL_CIRCLE_STYLE_EARTH } from '../../../game/spellCircles/spellCircles';
import { drawTileAreaTelegraph, drawTileAreaZones } from '../../../abilities/previewHelpers';
import { TELEGRAPH_STYLES } from '../../../abilities/telegraphStyles';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TERRAIN_CLEARS, clearTerrainEffects } from '../../../game/terrainEffects/terrainClearing';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { knockbackCtxFromEngine, tryApplyKnockbackByTier } from '../../../crowdControl/knockbackKeywords';
import { applyUnitHitPause, resolveHitImpactSeconds } from '../../../buffs/hitPause';
import {
    STONE_TOMB_MAX_TILE_OFFSET,
    STONE_TOMB_CAST_RANGE,
    STONE_TOMB_PICK_TIME,
    STONE_TOMB_PICK_END,
    STONE_TOMB_STAGE1_TIME,
    STONE_TOMB_STAGE_GAP,
    STONE_TOMB_PUNCH_LEAD,
    STONE_TOMB_PUNCH_DISTANCE,
    STONE_TOMB_STAGE1_DAMAGE,
    STONE_TOMB_STAGE2_DAMAGE,
    STONE_TOMB_KNOCKBACK_TIER,
    STONE_TOMB_CAST_TIME,
    STONE_TOMB_RECHARGE_TURNS,
    STONE_TOMB_MAX_USES,
    STONE_TOMB_ROCK_COST,
} from '../earthCoreConstants';
import { stoneTombRumble } from './stoneTombVfx';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import { getCastHitIds, recordCastHits } from '../../../abilities/castHitMemory';
import { stoneWallAt, stoneWallOffsets, wallAimPoint } from '../stoneWall';

const ABILITY_ID = '0530';
const TOMB_LABEL = 'Tomb location';
const STAGE2_TIME = STONE_TOMB_STAGE1_TIME + STONE_TOMB_STAGE_GAP;
/** End of the stage-2 window (the caster stays planted until here); cooldown starts here. */
const PUNCHES_END = STAGE2_TIME + STONE_TOMB_PUNCH_LEAD;

const IMPACT_COLOR = 0x27d3c8;

const STONE_TOMB_HITBOX = tileAreaHitbox({
    anchor: { kind: 'chebyshev', maxTileOffset: STONE_TOMB_MAX_TILE_OFFSET },
    shape: tileShapes.plus(),
    castRange: STONE_TOMB_CAST_RANGE,
    style: TELEGRAPH_STYLES.danger,
});

/**
 * Rock Wall: the same anchor, but a 3x1 stone line across the caster's front (diagonal when the
 * anchor is diagonal from the caster), gravel around it.
 * The stone is telegraphed in dark red and the gravel in light red.
 */
const ROCK_WALL_HITBOX = tileAreaHitbox({
    anchor: { kind: 'chebyshev', maxTileOffset: STONE_TOMB_MAX_TILE_OFFSET },
    shape: tileShapes.plus(),
    zonesFor: (caster, aim) => {
        // Turn the wall on the anchor tile, as the cast does (`tombFootprint`), not the raw cursor.
        const anchor = STONE_TOMB_HITBOX.resolveAnchor(caster, aim);
        const { stone, gravel } = stoneWallOffsets(caster, anchor ? wallAimPoint(anchor) : aim);
        return [
            { shape: stone, style: TELEGRAPH_STYLES.dangerCore },
            { shape: gravel, style: TELEGRAPH_STYLES.dangerOuter },
        ];
    },
    castRange: STONE_TOMB_CAST_RANGE,
    style: TELEGRAPH_STYLES.danger,
});

const STONE_TOMB_IMAGE = `<svg width="40" height="40" xmlns="http://www.w3.org/2000/svg">
  <rect x="6" y="8" width="28" height="24" rx="4" fill="#6b6b6b"/>
  <path d="M10 14 L30 14 M10 20 L30 20 M10 26 L30 26" stroke="#bdbdbd" stroke-width="2"/>
</svg>`;

type Point = { x: number; y: number };

function pixelOf(target: ResolvedTarget | undefined): Point | null {
    return target?.type === 'pixel' && target.position ? target.position : null;
}

/** The tomb pick: by label (interactive runs), falling back to its positional slot (committed runs). */
function tombPickPosition(active: ActiveAbility): Point | null {
    return pixelOf(active.targetsByLabel?.[TOMB_LABEL] ?? active.targets[0]);
}

/** Stone tiles (centre first) and the gravel around them. The plus is one centre stone and four gravel arms. */
function tombFootprint(caster: Unit, aim: Point, walled: boolean): { stone: TileCoord[]; gravel: TileCoord[] } | null {
    const anchor = STONE_TOMB_HITBOX.resolveAnchor(caster, aim);
    if (!anchor) return null;
    if (walled) return stoneWallAt(caster, wallAimPoint(anchor), anchor);
    const cells = STONE_TOMB_HITBOX.resolveCells(caster, aim);
    return { stone: cells.slice(0, 1), gravel: cells.slice(1) };
}

/** Enemies (or allies, when `enemies` is false) standing on any of `tiles`, alive only. */
function unitsOnTiles(engine: AbilityEngineContext, caster: Unit, tiles: TileCoord[], enemies: boolean): Unit[] {
    return getUnitsInTiles(engine.units, tiles, (unit) =>
        unit.isAlive() && !unit.isUntargetable() && areEnemies(caster.teamId, unit.teamId) === enemies,
    );
}

function spawnTileImpact(engine: AbilityEngineContext, tile: TileCoord): void {
    const { x, y } = tileCentre(tile);
    engine.addEffect(new Effect({
        x,
        y,
        duration: 0.2,
        effectType: 'Explosion',
        effectRadius: CELL_SIZE / 2,
        effectProperties: { color: IMPACT_COLOR, direction: 'contract' },
    }));
}

/**
 * Hitstun on the struck unit and hitstop on the caster. `engine.gameTime` is world time;
 * each body's tempo scales its own pause.
 */
function applyTombStrikePauses(engine: AbilityEngineContext, abilityId: string, caster: Unit, victim: Unit): void {
    const impact = resolveHitImpactSeconds(getAbility(abilityId));
    const roundNumber = engine.roundNumber ?? 1;
    applyUnitHitPause(victim, { seconds: impact.hitstunSeconds, kind: 'hit_stun' }, engine.gameTime, roundNumber);
    applyUnitHitPause(caster, { seconds: impact.hitstopSeconds, kind: 'hit_stop' }, engine.gameTime, roundNumber);
}

/** Erases ground effects (any team) from the struck tiles. No-op on engine stubs without terrain layers. */
function scourTiles(engine: AbilityEngineContext, abilityId: string, caster: Unit, tiles: TileCoord[]): void {
    if (!engine.terrainLayers) return;
    clearTerrainEffects(
        { terrainLayers: engine.terrainLayers, eventBus: engine.eventBus },
        tiles,
        TERRAIN_CLEARS.scour,
        { unitId: caster.id, abilityId },
    );
}

/** Stage 1: damage and knockback on the stone tiles, then those tiles become rock. */
function stageOne(variant: StoneTombVariant, ctx: CastBehaviourTickContext): void {
    const abilityId = variant.id;
    const aim = pixelOf(ctx.target);
    if (!aim) return;
    const foot = tombFootprint(ctx.caster, aim, variant.wall);
    if (!foot || foot.stone.length === 0) return;

    const engine = ctx.engine;
    const caster = ctx.caster;
    const centerWorld = tileCentre(foot.stone[0]!);
    // knockbackCtxFromEngine carries the engine's interrupt hook, so knocked-back units lose their casts.
    const knockbackCtx = knockbackCtxFromEngine(engine);
    const knockback = (unit: Unit): void => {
        tryApplyKnockbackByTier(
            unit, STONE_TOMB_KNOCKBACK_TIER,
            { unitId: caster.id, abilityId },
            centerWorld.x, centerWorld.y,
            knockbackCtx,
        );
    };
    const struck = unitsOnTiles(engine, caster, foot.stone, true);
    recordCastHits(caster, abilityId, struck.map((u) => u.id));
    for (const unit of struck) {
        // Flat, unblockable environment-style hit; return value unused (see 0532).
        unit.takeDamage(STONE_TOMB_STAGE1_DAMAGE, caster.id, engine.eventBus, { source: { kind: 'ability', abilityId: ABILITY_ID } });
        applyTombStrikePauses(engine, abilityId, caster, unit);
        knockback(unit);
    }
    // Allies (and the caster) standing in the centre tile are shoved clear too, undamaged.
    for (const unit of unitsOnTiles(engine, caster, foot.stone, false)) knockback(unit);
    scourTiles(engine, abilityId, caster, foot.stone);
    for (const cell of foot.stone) {
        engine.terrainManager?.createOrMarkRock(cell.col, cell.row);
        spawnTileImpact(engine, cell);
    }
}

/**
 * Stage 2: damage across the plus (sparing units stage 1 already struck), then gravel (Rubble) on the four outer tiles. Only the centre is
 * rock, raised in stage 1. Outer tiles that are already rock or impassable are left as they are.
 */
function stageTwo(variant: StoneTombVariant, ctx: CastBehaviourTickContext): void {
    const abilityId = variant.id;
    const aim = pixelOf(ctx.target);
    if (!aim) return;
    const walled = variant.wall;
    const foot = tombFootprint(ctx.caster, aim, walled);
    if (!foot) return;
    // The plus still strikes the centre at 9 if stage 1 missed it. A wall's stone already struck for 15.
    const damageTiles = walled ? foot.gravel : [...foot.stone, ...foot.gravel];
    if (damageTiles.length === 0 && foot.gravel.length === 0) return;

    const engine = ctx.engine;
    // Each enemy takes the tomb's damage once: skip anyone stage 1 already struck.
    const alreadyHit = getCastHitIds(ctx.caster, abilityId);
    for (const unit of unitsOnTiles(engine, ctx.caster, damageTiles, true)) {
        if (alreadyHit.has(unit.id)) continue;
        unit.takeDamage(STONE_TOMB_STAGE2_DAMAGE, ctx.caster.id, engine.eventBus, {
            source: { kind: 'ability', abilityId: ABILITY_ID },
        });
        applyTombStrikePauses(engine, abilityId, ctx.caster, unit);
    }
    scourTiles(engine, abilityId, ctx.caster, [...foot.stone, ...foot.gravel]);
    for (const cell of foot.gravel) {
        engine.terrainManager?.createRubble(cell.col, cell.row);
        spawnTileImpact(engine, cell);
    }
}

/** The tiles a cast target covers (empty when the target is not a pixel). */
function tombCellsOf(variant: StoneTombVariant): (ctx: CastBehaviourTickContext) => TileCoord[] {
    return (ctx) => {
        const aim = pixelOf(ctx.target);
        if (!aim) return [];
        const foot = tombFootprint(ctx.caster, aim, variant.wall);
        return foot ? [...foot.stone, ...foot.gravel] : [];
    };
}

/** Render-only punch direction: from the caster toward the centre of the tomb tile. */
function punchDirection(ctx: CastBehaviourBaseContext): Point | null {
    const aim = pixelOf(ctx.target);
    const center = aim ? STONE_TOMB_HITBOX.resolveAnchor(ctx.caster, aim) : null;
    if (!center) return null;
    const c = tileCentre(center);
    const dx = c.x - ctx.caster.x;
    const dy = c.y - ctx.caster.y;
    const len = Math.hypot(dx, dy);
    return len > 0 ? { x: dx / len, y: dy / len } : null;
}

/** Slide toward the tomb over a whole window (impact at the window end). */
const punchIn = (): CastBehaviourEntry => ({
    timingStart: 'start',
    timingEnd: 'end',
    behaviour: CastBehaviours.CasterSlide({
        forwardDistance: STONE_TOMB_PUNCH_DISTANCE,
        backwardDistance: 0,
        impactAt: 1,
        direction: punchDirection,
    }),
});

/** Slide back from the tomb over a whole window (impact at the window start). */
const punchOut = (): CastBehaviourEntry => ({
    timingStart: 'start',
    timingEnd: 'end',
    behaviour: CastBehaviours.CasterSlide({
        forwardDistance: STONE_TOMB_PUNCH_DISTANCE,
        backwardDistance: 0,
        impactAt: 0,
        direction: punchDirection,
    }),
});

/** Every interval after the pick reuses the tomb pick as its target. */
const TOMB_HIT: AbilityTimingInterval['targetDef'] = { kind: 'hit', labels: [TOMB_LABEL] };

function buildTimings(variant: StoneTombVariant): AbilityTimingInterval[] {
    return [
        {
            // No target yet: the tomb is picked at the end of the windup.
            id: 'windup',
            start: 0,
            end: STONE_TOMB_PICK_TIME,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [
                { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.CasterShake({ from: 1, to: 3 }) },
                {
                    // Earth spell circle: stones lift around the caster and slam down as stage 1 lands.
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.SpellCircle({ style: SPELL_CIRCLE_STYLE_EARTH, castSeconds: STONE_TOMB_STAGE1_TIME }),
                },
            ],
        },
        {
            // The plus-sign target is chosen as late as possible, just before stage 1 (STONE_TOMB_PICK_TIME).
            // Gated: the cast is processed up to here first, then ITS pauses before the select enters.
            id: 'pickTomb',
            start: STONE_TOMB_PICK_TIME,
            end: STONE_TOMB_PICK_END,
            abilityPhase: AbilityPhase.Active,
            targetDef: {
                kind: 'select',
                label: TOMB_LABEL,
                // The wall variant telegraphs its stone line and gravel.
                hitbox: variant.wall ? ROCK_WALL_HITBOX : STONE_TOMB_HITBOX,
                filter: 'any',
                allowMiss: true,
            },
        },
        {
            // Nothing has landed yet, so an interrupt here still refunds (no doNotRefund).
            id: 'punch1',
            start: STONE_TOMB_PICK_END,
            end: STONE_TOMB_STAGE1_TIME,
            abilityPhase: AbilityPhase.Active,
            targetDef: TOMB_HIT,
            castBehaviours: [
                punchIn(),
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: stoneTombRumble(STONE_TOMB_STAGE1_TIME - STONE_TOMB_PICK_END, tombCellsOf(variant)),
                },
            ],
        },
        {
            id: 'stage1',
            start: STONE_TOMB_STAGE1_TIME,
            end: STONE_TOMB_STAGE1_TIME + STONE_TOMB_PUNCH_LEAD,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: TOMB_HIT,
            castBehaviours: [{ timingStart: 'start', behaviour: CastBehaviours.Instant((ctx) => stageOne(variant, ctx)) }, punchOut()],
        },
        {
            // The gap before stage 2. The caster stays put: only the centre hit (stage 1) has a punch.
            id: 'punch2',
            start: STONE_TOMB_STAGE1_TIME + STONE_TOMB_PUNCH_LEAD,
            end: STAGE2_TIME,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: TOMB_HIT,
        },
        {
            id: 'stage2',
            start: STAGE2_TIME,
            end: PUNCHES_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: TOMB_HIT,
            castBehaviours: [{ timingStart: 'start', behaviour: CastBehaviours.Instant((ctx) => stageTwo(variant, ctx)) }],
        },
        { id: 'cooldown', start: PUNCHES_END, end: STONE_TOMB_CAST_TIME, abilityPhase: AbilityPhase.Cooldown },
    ];
}

/** What sets one Stone Tomb card apart from another (Stone Tomb 0530, Rock Wall 0539). */
export interface StoneTombVariant {
    id: string;
    name: string;
    flavorText: string;
    image: string;
    /** A 3x1 stone line across the caster's front, gravel around it, instead of the plus. */
    wall: boolean;
    rockCost: number;
    tooltip: string[];
    abilityModes?: AbilityStatic['abilityModes'];
}

/** A Stone Tomb card: the shared two-stage cast for one variant. */
export function buildStoneTombAbility(variant: StoneTombVariant): AbilityStatic {
    return defineAbility({
        id: variant.id,
        name: variant.name,
        flavorText: variant.flavorText,
        image: variant.image,
        // Not `Entombed`: that tag means "usable in walls", and Stone Tomb must not be cast from inside rock.
        resourceCost: { resourceId: 'rock', amount: variant.rockCost },
        rechargeTurns: STONE_TOMB_RECHARGE_TURNS,
        maxUses: STONE_TOMB_MAX_USES,
        prefireTime: STONE_TOMB_STAGE1_TIME,
        abilityTimings: buildTimings(variant),
        targets: [],
        windupMovement: 'stopped',
        windupMovementUntil: PUNCHES_END,
        aiSettings: { minRange: 0, maxRange: STONE_TOMB_CAST_RANGE },
        ...(variant.abilityModes ? { abilityModes: variant.abilityModes } : {}),

        getRange(): { minRange: number; maxRange: number } {
            return { minRange: 0, maxRange: STONE_TOMB_CAST_RANGE };
        },

        getTooltipText(): string[] {
            return variant.tooltip;
        },

        renderActivePreview(
            gr: IAbilityPreviewGraphics,
            caster: Unit,
            activeAbility: ActiveAbility,
            gameTime: number,
        ): void {
            const elapsed = getCastElapsedAt(activeAbility, gameTime);
            if (elapsed >= STAGE2_TIME) return;
            const aim = tombPickPosition(activeAbility);
            if (!aim) return;
            const foot = tombFootprint(caster, aim, variant.wall);
            if (!foot) return;
            if (variant.wall) {
                drawTileAreaZones(gr, [
                    { cells: foot.stone, style: TELEGRAPH_STYLES.dangerCore },
                    { cells: foot.gravel, style: TELEGRAPH_STYLES.dangerOuter },
                ]);
            } else {
                drawTileAreaTelegraph(gr, [...foot.stone, ...foot.gravel], TELEGRAPH_STYLES.danger);
            }
        },
    });
}

export const StoneTomb: AbilityStatic = buildStoneTombAbility({
    id: ABILITY_ID,
    name: 'Stone Tomb',
    flavorText: 'The ground closes like a fist.',
    image: STONE_TOMB_IMAGE,
    wall: false,
    rockCost: STONE_TOMB_ROCK_COST,
    tooltip: [
        `Raise stone, dealing {${STONE_TOMB_STAGE1_DAMAGE}} damage in the centre and {${STONE_TOMB_STAGE2_DAMAGE}} around it`,
        `{Knockback ${STONE_TOMB_KNOCKBACK_TIER}}`,
    ],
});

export const StoneTombCard: CardDef = {
    abilityId: ABILITY_ID,
};
