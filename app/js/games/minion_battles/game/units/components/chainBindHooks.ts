/**
 * `chainBind` component hooks (rules in `chainBind.ts`): once per tick, end chains that ran out or lost an end, pay out
 * or pull in those that are changing length, then bring every chained unit back inside its length.
 *
 * Whatever moved the unit (walking, a dash, a knockback, a teleport) wrote its position earlier in the tick and this
 * runs last, so nothing else has to know about chains. Pulling a unit in moves it and never harms it, and never puts it
 * inside something solid: it is dragged over open floor like a walker sliding along a wall, and where the floor does not
 * let it through it stops short and the chain stays as long as it is.
 *
 * Walking has its own part in `unitMovementTick.ts`: a chained walker goes along the end of its chain and its walk is
 * cut to what the chain allows.
 */

import type { TerrainManager } from '../../../terrain/TerrainManager';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { chainCaughtOn, liveChainOn, type LiveChain } from '../../chains/chainGeometry';
import { releaseChain } from '../../chains/chainOps';
import { clampToLeash } from '../../tethers/tether';
import type { Unit } from '../Unit';
import { slideAlongWalls } from '../unitMovementTick';
import { chainOn, type ChainBind } from './chainBind';
import type { UnitComponentContext, UnitComponentHooks } from './unitComponentHooks';

/** Being past the end of a chain by less than this (px) is rounding, not distance. */
const PAST_END_EPSILON_PX = 1e-6;
/** Longest piece (px) a unit is dragged between two looks at the floor. */
const DRAG_STEP_PX = CELL_SIZE / 4;
/**
 * A unit farther past the end than this in one tick did not walk or get shoved there: it jumped, maybe over a wall. If
 * it cannot be dragged back, it is set down on the near side instead.
 */
const JUMPED_PX = CELL_SIZE / 2;

function isInPlay(unit: Unit | undefined): boolean {
    return unit !== undefined && unit.active && unit.isAlive();
}

function hasChainEnded(unit: Unit, bind: ChainBind, ctx: UnitComponentContext): boolean {
    return (
        (bind.expiresAt !== null && ctx.gameTime >= bind.expiresAt)
        || !isInPlay(unit)
        || !isInPlay(ctx.engine.getUnit(bind.anchorUnitId))
        || !isInPlay(ctx.engine.getUnit(bind.sourceUnitId))
    );
}

/** Move the chain's length towards `change.toPx`. One that is caught on something solid does not get shorter. */
function changeLength(chain: LiveChain, dt: number, terrain: TerrainManager | null): void {
    const { bind } = chain;
    if (!bind.change) return;
    const { toPx, pxPerSec } = bind.change;
    const step = pxPerSec * dt;
    if (bind.lengthPx < toPx) bind.lengthPx = Math.min(toPx, bind.lengthPx + step);
    else if (!chainCaughtOn(chain, terrain)) bind.lengthPx = Math.max(toPx, bind.lengthPx - step);
}

/** Drag from (x, y) to `to` over open floor, sliding along walls. Returns how far it gets. */
function dragOverFloor(
    terrain: TerrainManager,
    x: number,
    y: number,
    to: { x: number; y: number },
): { x: number; y: number } {
    let left = Math.hypot(to.x - x, to.y - y);
    // Sliding round a corner takes longer than the straight way, but not without end.
    const maxSteps = 2 * Math.ceil(left / DRAG_STEP_PX);
    for (let i = 0; i < maxSteps && left > PAST_END_EPSILON_PX; i++) {
        const share = Math.min(1, DRAG_STEP_PX / left);
        const next = slideAlongWalls(terrain, x, y, x + (to.x - x) * share, y + (to.y - y) * share);
        if (!next) break;
        const nextLeft = Math.hypot(to.x - next.x, to.y - next.y);
        if (nextLeft >= left) break;
        x = next.x;
        y = next.y;
        left = nextLeft;
    }
    return { x, y };
}

/** The open spot farthest out along the chain, within its length. Null when all of it lies over something solid. */
function findOpenSpotOnChain(chain: LiveChain, terrain: TerrainManager): { x: number; y: number } | null {
    for (let out = chain.bind.lengthPx; out > 0; out -= DRAG_STEP_PX) {
        const spot = clampToLeash(chain.ax, chain.ay, chain.bx, chain.by, out);
        if (terrain.isPassable(spot.x, spot.y)) return spot;
    }
    return null;
}

/** Bring a unit that is past the end of its chain back to it, as far as the floor allows. */
function pullInside(unit: Unit, chain: LiveChain, terrain: TerrainManager | null): void {
    const end = clampToLeash(chain.ax, chain.ay, unit.x, unit.y, chain.bind.lengthPx);
    const past = Math.hypot(unit.x - end.x, unit.y - end.y);
    if (past <= PAST_END_EPSILON_PX) return;

    let spot = terrain ? dragOverFloor(terrain, unit.x, unit.y, end) : end;
    if (terrain && past > JUMPED_PX && pastEnd(chain, spot) > PAST_END_EPSILON_PX) {
        const near = findOpenSpotOnChain(chain, terrain);
        if (near) {
            spot = near;
            // Its path was planned from the other side.
            unit.invalidateMovementPath();
        }
    }
    unit.x = spot.x;
    unit.y = spot.y;
}

/** How far (px) a point is past the end of the chain; 0 or less within it. */
function pastEnd(chain: LiveChain, at: { x: number; y: number }): number {
    return Math.hypot(at.x - chain.ax, at.y - chain.ay) - chain.bind.lengthPx;
}

function tickChain(unit: Unit, bind: ChainBind, ctx: UnitComponentContext): void {
    const chain = liveChainOn(ctx.engine, unit);
    if (!chain) return;
    const terrain = ctx.engine.terrainManager;
    const lengthBefore = bind.lengthPx;

    changeLength(chain, ctx.dt, terrain);
    // In the air it is over whatever is below, not in it; landing sorts out where it can stand.
    pullInside(unit, chain, unit.inFlightThisTick ? null : terrain);

    // Something the chain passes over but the unit cannot (water, a pit) held the unit back: the chain waits for it.
    const past = pastEnd(chain, unit);
    if (bind.lengthPx < lengthBefore && past > PAST_END_EPSILON_PX) {
        bind.lengthPx = Math.min(lengthBefore, bind.lengthPx + past);
    }
    if (bind.change && bind.lengthPx === bind.change.toPx) delete bind.change;
}

export const CHAIN_BIND_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        for (const unit of ctx.units) {
            const bind = chainOn(unit);
            if (!bind) continue;
            if (hasChainEnded(unit, bind, ctx)) releaseChain(ctx.engine, unit);
            else tickChain(unit, bind, ctx);
        }
    },
    onDeath(unit, ctx) {
        releaseChain(ctx.engine, unit);
    },
};
