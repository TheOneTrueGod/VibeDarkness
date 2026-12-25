/**
 * The Last Name - how the last phase opens. He walks to the middle of the yard, four posts come up out of the floor
 * round him, and every hero's chain is in his own hand from then on: long enough to fight in, and his to pull (Reel
 * In). The posts are what the heroes get in return, for a chain that hangs over one cannot be pulled in.
 *
 * It hurts nobody and is no mark on the tally. It plays out once it has started: nothing interrupts it.
 */

import type { AbilityStatic, ActivePreviewEngineContext, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import { AbilityPhase, withJuggernautBeforeCooldown } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { drawStrikeShapes, type Point, type StrikeShape } from '../../../abilities/strikeShapes';
import { getClosingArea, openSpotInside } from '../../../game/arenas/closingAreaView';
import { POST_RISE_EFFECT_TYPE } from '../../../game/effect_defs/jailorEffects';
import { Effect } from '../../../game/effects/Effect';
import { findNearestPassableCell } from '../../../game/forceMove';
import type { DoodadManager } from '../../../game/managers/DoodadManager';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import type { TerrainManager } from '../../../terrain/TerrainManager';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';
import { JAILOR_BELL, JAILOR_LAST_NAME_ID, JAILOR_POST_OFFSETS, JAILOR_REINS, JAILOR_STEEL } from '../jailorConstants';
import { SCRIPTED_CAST, STRIKE_SEC, takeReins, walkToYardMiddle, YARD_REACH_PX, yardMiddle } from '../jailorStrikes';

/** He stands in the middle this long before the posts come up. */
export const POSTS_WINDUP_SEC = 1;
const RAISE_START = JAILOR_BELL.walkSec + POSTS_WINDUP_SEC;
const RAISE_END = RAISE_START + STRIKE_SEC;
const COOLDOWN_END = RAISE_END + JAILOR_REINS.recoverSec;

const POST_DOODAD_ID = 'YardPost';
const POST_TERRAIN = TerrainType.Brick;
const POST_RISE_EFFECT_SEC = 0.7;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M32 32 L14 20 M32 32 L52 24 M32 32 L18 50 M32 32 L48 50" stroke="#ffb44d" stroke-width="3" stroke-dasharray="6 3" stroke-linecap="round"/>
  <path d="M10 8 L18 8 L18 22 L10 22 Z M46 8 L54 8 L54 22 L46 22 Z M10 40 L18 40 L18 54 L10 54 Z M46 40 L54 40 L54 54 L46 54 Z" fill="#6b7280" stroke="#dbe4f0" stroke-width="2" stroke-linejoin="round"/>
  <circle cx="32" cy="32" r="8" fill="#4a505c" stroke="#9aa1ab" stroke-width="2.5"/>
</svg>`;

/** `castPayload` of a cast: the tiles, settled as he sets off, so the marks stay where the posts will be. */
interface LastNamePayload {
    posts: { col: number; row: number }[];
}

function postsOf(castPayload: unknown): LastNamePayload['posts'] {
    return (castPayload as LastNamePayload | undefined)?.posts ?? [];
}

function choosePosts(engine: unknown, caster: Unit, _targets: ResolvedTarget[], active: ActiveAbility): void {
    const middle = yardMiddle(engine, caster);
    const col = Math.round(middle.x / CELL_SIZE);
    const row = Math.round(middle.y / CELL_SIZE);
    active.castPayload = {
        posts: JAILOR_POST_OFFSETS.map((offset) => ({ col: col + offset.col, row: row + offset.row })),
    } satisfies LastNamePayload;
}

// --- The posts ----------------------------------------------------------------------

function raisePosts({ castPayload, engine }: CastBehaviourTickContext): void {
    const terrain = engine.terrainManager;
    if (!terrain) return;
    // All four first: whoever has to step aside must not be put where the next one comes up.
    const raised = postsOf(castPayload).filter(({ col, row }) => terrain.replaceFloorTile(col, row, POST_TERRAIN));
    for (const { col, row } of raised) {
        // After the tile: the doodad goes with the ground it was placed on.
        doodadsOf(engine)?.addDoodad({ defId: POST_DOODAD_ID, col, row });
        engine.addEffect(new Effect({
            x: (col + 0.5) * CELL_SIZE,
            y: (row + 0.5) * CELL_SIZE,
            duration: POST_RISE_EFFECT_SEC,
            effectType: POST_RISE_EFFECT_TYPE,
        }));
    }
    for (const unit of engine.units) {
        if (!unit.active || !raised.some((post) => isOnTile(unit, post))) continue;
        const spot = openSpot(engine, terrain, unit);
        if (!spot) continue;
        unit.x = spot.x;
        unit.y = spot.y;
        unit.invalidateMovementPath();
    }
}

function isOnTile({ x, y }: Point, { col, row }: { col: number; row: number }): boolean {
    return Math.floor(x / CELL_SIZE) === col && Math.floor(y / CELL_SIZE) === row;
}

/** The nearest open floor to a spot, inside the bars. */
function openSpot(engine: unknown, terrain: TerrainManager, { x, y }: Point): Point | null {
    const yard = getClosingArea(engine)?.rect;
    if (yard) return openSpotInside(terrain, yard, x, y);
    const cell = findNearestPassableCell(terrain, Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE));
    return cell && { x: (cell.col + 0.5) * CELL_SIZE, y: (cell.row + 0.5) * CELL_SIZE };
}

/** The battle's doodads: on the full engine, not on the context abilities are written against. */
function doodadsOf(engine: AbilityEngineContext): DoodadManager | undefined {
    return (engine.state as { doodadManager?: DoodadManager } | undefined)?.doodadManager;
}

// --- Drawing ------------------------------------------------------------------------

/** Pale marks on the four tiles from the moment he sets off. Not red: nothing lands on them. */
function renderPosts(
    gr: IAbilityPreviewGraphics,
    _caster: Unit,
    active: ActiveAbility,
    gameTime: number,
    engine?: ActivePreviewEngineContext,
): void {
    const elapsed = getCastElapsedAt(active, gameTime);
    if (elapsed >= RAISE_START) return;
    const tiles = postsOf(active.castPayload).map(({ col, row }): StrikeShape => ({
        kind: 'lane',
        x0: col * CELL_SIZE,
        y0: (row + 0.5) * CELL_SIZE,
        x1: (col + 1) * CELL_SIZE,
        y1: (row + 0.5) * CELL_SIZE,
        width: CELL_SIZE,
    }));
    const clip = getClosingArea(engine)?.rect;
    drawStrikeShapes(gr, tiles, { progress: elapsed / RAISE_START, color: JAILOR_STEEL, ...(clip ? { clip } : {}) });
}

export const LastNameAbility_1910: AbilityStatic = defineAbility({
    id: JAILOR_LAST_NAME_ID,
    name: 'The Last Name',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: RAISE_START,
    abilityTimings: withJuggernautBeforeCooldown([
        {
            id: 'walk',
            start: 0,
            end: JAILOR_BELL.walkSec,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Walks to the middle',
            behaviour: walkToYardMiddle(),
        },
        {
            id: 'windup',
            start: JAILOR_BELL.walkSec,
            end: RAISE_START,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Reads the last name',
            behaviour: CastBehaviours.CasterShake({ from: 0.3, to: 2.5 }),
        },
        {
            id: 'raise',
            start: RAISE_START,
            end: RAISE_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            timelineLabel: 'Posts rise',
            behaviour: CastBehaviours.Instant((ctx) => {
                raisePosts(ctx);
                takeReins(ctx.engine, ctx.caster, ctx.abilityId);
            }),
        },
        { id: 'cooldown', start: RAISE_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ]),
    // It is for everyone in the yard.
    targets: [],
    windupMovement: 'stopped',
    windupMovementUntil: COOLDOWN_END,
    aiSettings: SCRIPTED_CAST,
    getRange: () => ({ minRange: 0, maxRange: YARD_REACH_PX }),
    beginActiveCast: choosePosts,
    renderActivePreview: renderPosts,
    getTooltipText: () => [
        'Raises four posts and chains every hero to himself',
        'A chain caught on a post cannot be pulled in',
    ],
});
