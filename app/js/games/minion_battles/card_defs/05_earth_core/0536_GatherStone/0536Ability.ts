/**
 * Gather Stone — Earth Core ground ability. The caster marks a 3x3 tile patch up to
 * two tiles away and, half a second later, breaks every intact rock tile in it, banking half a rock per
 * full tile of durability removed (and feeding Resonance to nearby Earth allies for free via the
 * stone-damage event). Brick in the patch is never damaged, but each Brick tile banks
 * `GATHER_STONE_BRICK_ROCK_RESOURCE` rock, and each Gravel tile banks `GATHER_STONE_GRAVEL_ROCK_RESOURCE` rock and
 * becomes Dirt (`TerrainStrike.siphon`). Gravel the harvest itself leaves is not gathered in the same
 * cast. Every second tile broken restores a use of each rock throw (an ON_ROCK_BROKEN
 * rule). The "Grinding Debris"
 * research node adds a bite: enemies standing on rubble in the patch take 6 damage,
 * once each, and that hit can be blocked. It is stationary space control that turns cleared
 * ground into pressure.
 *
 * Built on `TerrainStrike` (the rock harvest) with no `doCardEffect`. Grinding Debris follows the
 * research-variant pattern of Throw Rock: `getAbilityTimings` returns the base timings, or the same
 * timings with a second behaviour attached to the gather window when the node is owned.
 *
 * The aim preview forecasts the cast (`renderPreviewExtras` on the `mark` select): a label centred in
 * the patch ("+N" and the rock icon) says how much rock it will bank (`TerrainStrike.preview`, capped at the caster's room), and
 * with Grinding Debris the enemies the rubble strike will hit get the red hit ring.
 */

import {
    AbilityEventType,
    type AbilityStatic,
    type IAbilityPreviewGraphics,
} from '../../../abilities/Ability';
import { ROCK_THROW_ABILITY_IDS } from '../../rockThrowFamily';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import type { Unit } from '../../../game/units/Unit';
import type { ResolvedTarget, ActiveAbility } from '../../../game/types';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import { type CardDef } from '../../types';
import { TerrainType } from '../../../terrain/TerrainType';
import { tileAreaHitbox, tileShapes } from '../../../hitboxes/TileAreaHitboxSpec';
import { tileCentre, type TileCoord } from '../../../abilities/tileAreaHelpers';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourEntry, CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { damageEnemiesInTiles, enemiesInTiles } from '../../../abilities/targetHelpers';
import { renderMeleeTrackingHighlights } from '../../../abilities/targeting';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { tryDamageOrBlock } from '../../../abilities/blockingHelpers';
import { drawTileAreaTelegraph } from '../../../abilities/previewHelpers';
import type { TerrainManager } from '../../../terrain/TerrainManager';
import { TELEGRAPH_STYLES } from '../../../abilities/telegraphStyles';
import { EARTH_TREE_ID, EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE } from '../../../../../researchTrees/trees/earth';
import {
    GATHER_STONE_ROCK_RESOURCE_PER_TILE,
    GATHER_STONE_BRICK_ROCK_RESOURCE,
    GATHER_STONE_GRAVEL_ROCK_RESOURCE,
    GATHER_STONE_TILES_PER_THROW_REFUND,
    GATHER_STONE_RUBBLE_DAMAGE,
    GATHER_STONE_MAX_TILE_OFFSET,
    GATHER_STONE_AREA_HALF_TILES,
    GATHER_STONE_CAST_TIME,
    GATHER_STONE_PREFIRE,
    GATHER_STONE_CAST_RANGE,
    GATHER_STONE_RECHARGE_TURNS,
} from '../earthCoreConstants';
import {
    spawnGatherStonePullRing,
    spawnGatherStoneRockImpacts,
    spawnGatherStoneRubbleClash,
} from './gatherStoneVfx';
import { getCastElapsedAt } from '../../../game/time/actorClock';

const ABILITY_ID = '0536';

const GATHER_STONE_HITBOX = tileAreaHitbox({
    anchor: { kind: 'chebyshev', maxTileOffset: GATHER_STONE_MAX_TILE_OFFSET },
    shape: tileShapes.square(GATHER_STONE_AREA_HALF_TILES),
    castRange: GATHER_STONE_CAST_RANGE,
    style: TELEGRAPH_STYLES.earth,
    gridLines: true,
});

const GATHER_STONE_IMAGE = `<svg width="40" height="40" xmlns="http://www.w3.org/2000/svg">
  <rect x="6" y="6" width="28" height="28" rx="3" fill="#3f2d1a" stroke="#b45309" stroke-width="2"/>
  <path d="M13 27 L18 15 L23 24 L27 12" fill="none" stroke="#f59e0b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const MARK_INTERVAL = 1 / 60;

/** Colour of the "+N" rock forecast in the aimed patch (light earth, readable on dark ground). */
const ROCK_FORECAST_LABEL_COLOR = 0xfcd34d;
/** Font size (world px) of the rock forecast; a little under the default preview label. */
const ROCK_FORECAST_FONT_PX = 10;

/** Rock banked for `rockDamaged` tiles' worth of stone (siphon credit included). */
function rockForTiles(rockDamaged: number): number {
    return rockDamaged * GATHER_STONE_ROCK_RESOURCE_PER_TILE;
}

/** The patch of tiles the cast marked (the `mark` select's pixel, snapped by the hitbox), or none. */
function gatherCells(ctx: CastBehaviourTickContext): TileCoord[] {
    const pixel = getPixelTargetPosition([ctx.target], 0);
    return pixel ? GATHER_STONE_HITBOX.resolveCells(ctx.caster, pixel) : [];
}

/**
 * Rock harvest: every intact rock tile in the patch breaks and banks rock
 * (feeding Resonance to nearby Earth allies for free via the stone-damage event).
 * Brick is left standing and gravel becomes dirt; each banks its own rock amount.
 */
const gatherHarvest = CastBehaviours.TerrainStrike()
    .atTiles(gatherCells)
    .breakRock()
    .siphon([TerrainType.Brick], GATHER_STONE_BRICK_ROCK_RESOURCE / GATHER_STONE_ROCK_RESOURCE_PER_TILE)
    .siphon([TerrainType.Gravel], GATHER_STONE_GRAVEL_ROCK_RESOURCE / GATHER_STONE_ROCK_RESOURCE_PER_TILE, {
        convertTo: TerrainType.Dirt,
    })
    .onStruck((ctx, struck, rockDamaged) => {
        ctx.caster.getResource('rock')?.add(rockForTiles(rockDamaged));
        spawnGatherStoneRockImpacts(ctx.engine, ctx.caster, struck);
    });

/**
 * Grinding Debris: enemies standing on rubble in the patch take a hit that can be blocked. It runs
 * before the harvest (which scrapes gravel down to dirt), so it reads the rubble as it stood, plus the
 * rock the harvest is about to break into rubble (Brick excepted: it stays standing).
 */
function rubbleCellsOf(tm: TerrainManager, caster: Pick<Unit, 'id'>, cells: readonly TileCoord[]): TileCoord[] {
    return cells.filter((cell) => {
        if (!tm.isInBounds(cell.col, cell.row)) return false;
        const type = tm.getEffectiveTerrainType(cell.col, cell.row);
        if (type === TerrainType.Gravel) return true;
        return type !== TerrainType.Brick && tm.canSourceAffectRockAt(cell.col, cell.row, caster.id);
    });
}

const rubbleStrike = CastBehaviours.Instant((ctx) => {
    const tm = ctx.engine.terrainManager;
    const pixel = getPixelTargetPosition([ctx.target], 0);
    if (!tm || !pixel) return;
    const rubbleCells = rubbleCellsOf(tm, ctx.caster, gatherCells(ctx));
    const anchor = GATHER_STONE_HITBOX.resolveAnchor(ctx.caster, pixel);
    const origin = anchor ? tileCentre(anchor) : { x: ctx.caster.x, y: ctx.caster.y };
    damageEnemiesInTiles({
        engine: ctx.engine,
        caster: ctx.caster,
        tiles: rubbleCells,
        origin,
        damage: GATHER_STONE_RUBBLE_DAMAGE,
        abilityId: ABILITY_ID,
        attackType: 'melee',
        onHit: (unit) => {
            const outcome = tryDamageOrBlock(unit, {
                engine: ctx.engine,
                gameTime: ctx.engine.gameTime,
                eventBus: ctx.engine.eventBus,
                attackerX: origin.x,
                attackerY: origin.y,
                attackerId: ctx.caster.id,
                abilityId: ABILITY_ID,
                damage: GATHER_STONE_RUBBLE_DAMAGE,
                attackType: 'melee',
            });
            if (outcome.hit) spawnGatherStoneRubbleClash(ctx.engine, unit.x, unit.y);
        },
    });
});

/** "+1.5": at most two decimals, trailing zeros dropped. The rock icon follows it. */
function formatRockForecast(amount: number): string {
    return `+${Math.round(amount * 100) / 100}`;
}

/**
 * Aim forecast for the `mark` select: the rock the harvest would bank at `aim` (capped at the caster's
 * room), labelled under the patch, and with Grinding Debris a red ring on each enemy the rubble strike
 * would hit. Reads the same cells and rules as the cast.
 */
function renderGatherForecast(withRubbleStrike: boolean) {
    return (
        gr: IAbilityPreviewGraphics,
        { caster, aim, engine }: { caster: Unit; aim: { x: number; y: number }; engine: unknown },
    ): void => {
        const eng = engine as AbilityEngineContext;
        const tm = eng.terrainManager;
        if (!tm) return;
        const cells = GATHER_STONE_HITBOX.resolveCells(caster, aim);
        if (cells.length === 0) return;

        if (withRubbleStrike) {
            renderMeleeTrackingHighlights(gr, enemiesInTiles(eng, caster, rubbleCellsOf(tm, caster, cells)));
        }

        const gain = rockForTiles(gatherHarvest.preview(eng, caster, cells).rockDamaged);
        const rock = caster.getResource('rock');
        const banked = rock ? Math.max(0, Math.min(gain, rock.max - rock.current)) : gain;
        const minCol = Math.min(...cells.map((c) => c.col));
        const maxCol = Math.max(...cells.map((c) => c.col));
        const minRow = Math.min(...cells.map((c) => c.row));
        const maxRow = Math.max(...cells.map((c) => c.row));
        gr.label?.(
            formatRockForecast(banked),
            ((minCol + maxCol + 1) / 2) * CELL_SIZE,
            ((minRow + maxRow + 1) / 2) * CELL_SIZE,
            ROCK_FORECAST_LABEL_COLOR,
            { resourceIcon: 'rock', fontPx: ROCK_FORECAST_FONT_PX, anchor: 'center' },
        );
    };
}

function buildTimings(withRubbleStrike: boolean): AbilityTimingInterval[] {
    // The rubble strike reads the patch before the harvest changes it.
    const gatherBehaviours: CastBehaviourEntry[] = [
        ...(withRubbleStrike ? [{ timingStart: 'start', timingEnd: 'end', behaviour: rubbleStrike } as CastBehaviourEntry] : []),
        { timingStart: 'start', timingEnd: 'end', behaviour: gatherHarvest },
    ];
    return [
        {
            // One-tick interactive select at t=0: the player marks the patch before any
            // cast time elapses (deferred-first-select), then the windup telegraphs it.
            // start:0 select intervals are Active-phase by convention (Claw, Dodge, Digging Claws).
            id: 'mark',
            start: 0,
            end: MARK_INTERVAL,
            abilityPhase: AbilityPhase.Active,
            targetDef: {
                kind: 'select',
                label: 'Gather area',
                hitbox: GATHER_STONE_HITBOX,
                filter: 'any',
                allowMiss: true,
                renderPreviewExtras: renderGatherForecast(withRubbleStrike),
            },
        },
        {
            id: 'windup',
            start: MARK_INTERVAL,
            end: GATHER_STONE_PREFIRE,
            abilityPhase: AbilityPhase.Windup,
        },
        {
            id: 'gather',
            start: GATHER_STONE_PREFIRE,
            end: GATHER_STONE_PREFIRE + 0.1,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            castBehaviours: gatherBehaviours,
        },
        {
            id: 'cooldown',
            start: GATHER_STONE_PREFIRE + 0.1,
            end: GATHER_STONE_CAST_TIME,
            abilityPhase: AbilityPhase.Cooldown,
        },
    ];
}

const BASE_TIMINGS = buildTimings(false);
const RUBBLE_STRIKE_TIMINGS = buildTimings(true);

/** Pixel target position from resolved targets (mirrors the local helper in 0532). */
function getPixelTargetPosition(targets: ResolvedTarget[], index: number = 0): { x: number; y: number } | null {
    const target = targets[index];
    if (!target || target.type !== 'pixel' || !target.position) return null;
    return target.position;
}

/** Inline research check (avoids importing abilityModifierHelpers -> AbilityRegistry). */
function casterHasResearchNode(eng: AbilityEngineContext, caster: Unit, nodeId: string): boolean {
    const ownerId = caster.ownerId ?? eng.localPlayerId ?? '';
    if (!ownerId || !eng.getPlayerResearchNodes) return false;
    return eng.getPlayerResearchNodes(ownerId, EARTH_TREE_ID).includes(nodeId);
}

export const GatherStoneAbility_0536: AbilityStatic = {
    id: ABILITY_ID,
    name: 'Gather Stone',
    flavorText: 'Take what the mountain already broke for you.',
    image: GATHER_STONE_IMAGE,
    resourceCost: null, // TODO: Earth Core resonance cost pending balance pass.
    rechargeTurns: GATHER_STONE_RECHARGE_TURNS,
    prefireTime: GATHER_STONE_PREFIRE,
    windupMovement: 'stopped',
    getAbilityStates(): [] {
        return [];
    },
    abilityTimings: BASE_TIMINGS,
    getAbilityTimings(caster?: Unit, gameState?: unknown): AbilityTimingInterval[] {
        const eng = gameState as AbilityEngineContext | undefined;
        return eng && caster && casterHasResearchNode(eng, caster, EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE)
            ? RUBBLE_STRIKE_TIMINGS
            : BASE_TIMINGS;
    },
    targets: [],
    aiSettings: { minRange: 0, maxRange: GATHER_STONE_CAST_RANGE },
    abilityEvents: {
        [AbilityEventType.ON_ROCK_BROKEN]: [
            {
                conditions: [{ type: 'always' }],
                effects: [{ type: 'absorbBurst', burst: 'rockChips' }],
            },
            {
                conditions: [{ type: 'everyNthEvent', n: GATHER_STONE_TILES_PER_THROW_REFUND }],
                effects: [{ type: 'restoreUses', abilityIds: ROCK_THROW_ABILITY_IDS, amount: 1 }],
            },
        ],
    },

    getRange(): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: GATHER_STONE_CAST_RANGE };
    },

    getTooltipText(gameState?: unknown): string[] {
        const lines = [
            'Break all stone in a 3x3 area, granting rock and throw rock uses',
            `Gravel grants {${GATHER_STONE_GRAVEL_ROCK_RESOURCE}} rock and turns to dirt`,
            `Brick grants {${GATHER_STONE_BRICK_ROCK_RESOURCE}} rock and stays standing`,
        ];
        const eng = gameState as AbilityEngineContext | undefined;
        const ownerId = eng?.localPlayerId;
        if (ownerId && eng?.getPlayerResearchNodes?.(ownerId, EARTH_TREE_ID).includes(EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE)) {
            lines.push(`Enemies on rubble take {${GATHER_STONE_RUBBLE_DAMAGE}} damage`);
        }
        return lines;
    },

    beginActiveCast(engine: unknown, caster: Unit): void {
        spawnGatherStonePullRing(engine as AbilityEngineContext, caster);
    },

    renderTargetingPreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        _currentTargets: ResolvedTarget[],
        mouseWorld: { x: number; y: number },
    ): void {
        const cells = GATHER_STONE_HITBOX.resolveCells(caster, mouseWorld);
        drawTileAreaTelegraph(gr, cells, TELEGRAPH_STYLES.earth);
    },

    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: ActiveAbility,
        gameTime: number,
    ): void {
        const elapsed = getCastElapsedAt(activeAbility, gameTime);
        if (elapsed >= GATHER_STONE_PREFIRE) return;
        const pixel = getPixelTargetPosition(activeAbility.targets, 0);
        if (!pixel) return;
        const cells = GATHER_STONE_HITBOX.resolveCells(caster, pixel);
        const t = Math.min(1, elapsed / GATHER_STONE_PREFIRE);
        drawTileAreaTelegraph(gr, cells, { ...TELEGRAPH_STYLES.earth, fillAlpha: 0.2 + 0.6 * t, strokeAlpha: 0.85 });
    },
};

export const GatherStoneCard: CardDef = {
    abilityId: ABILITY_ID,
};
