/**
 * The dark edge rolls out: over some tiles at once, putting out the lights it passes and carrying units in front of it
 * until something solid stops them. `planEdgeRush` says beforehand where it ends and what it does to whom, for the
 * warning; the rush itself uses the same code.
 *
 * Units are carried straight along the edge's way, over floor they could walk on. Where they end up does not depend on
 * how many ticks the rush takes, so a unit that stands still lands exactly where the plan says.
 */

import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { GridCell } from '../../../terrain/playerMovePath';
import { alongAxis, cellAlongAxis, findNightfallState, listLightsToTake } from '../../arenas/nightfallView';
import { cellCentre } from '../../boardPieces/boardView';
import { liveChainOn } from '../../chains/chainGeometry';
import type { EngineContext } from '../../EngineContext';
import { findNearestPassableCell } from '../../forceMove';
import type { Unit } from '../../units/Unit';
import { isImmuneToForcedMovement } from '../../units/unitTag';
import type { EdgeRushState } from './nightfallDirector';

export interface EdgeRushSpec {
    tiles: number;
    pxPerSec: number;
    /** Units in its way end up this far ahead of it. */
    carryAheadPx: number;
    /** The source stays this far ahead of it. */
    rideAheadPx: number;
    sourceUnitId: string;
    abilityId: string;
    /** To a unit that something solid stops: once, and no shield helps. */
    blockedDamage: number;
}

export interface EdgeRushLanding {
    unitId: string;
    x: number;
    y: number;
    /** Something solid stops it on the way. (The end of a chain holds a unit back too, but does not hurt it.) */
    stopped: boolean;
}

export interface EdgeRushPlan {
    fromPx: number;
    toPx: number;
    /** Lights it takes: those that burn, and those nobody has lit yet. */
    lights: GridCell[];
    /** Where each unit it reaches ends up. */
    landings: EdgeRushLanding[];
}

type Axis = 'x' | 'y';

/** It puts out lights this far ahead of it. */
const LIGHT_REACH_PX = CELL_SIZE;
/** A stopped unit's centre stays this far from the solid tile, so it never counts as inside it. */
const WALL_GAP_PX = 1;
/** The source, if the edge had overtaken it, catches up at most this many times as fast as the edge. */
const SOURCE_CATCH_UP = 3;

/** Null when the battle has no nightfall director. */
export function planEdgeRush(engine: EngineContext, spec: EdgeRushSpec): EdgeRushPlan | null {
    const state = findNightfallState(engine);
    if (!state) return null;
    const { axis } = state.config;
    const fromPx = state.edgePx;
    const toPx = edgeRushEnd(fromPx, spec);
    const landings: EdgeRushLanding[] = [];
    for (const unit of engine.units) {
        const along = alongAxis(axis, unit);
        if (!canBeCarried(unit, spec.sourceUnitId) || along < fromPx || along >= toPx + spec.carryAheadPx) continue;
        const { alongPx, end } = reachAlong(engine, unit, axis, toPx + spec.carryAheadPx);
        landings.push({
            unitId: unit.id,
            x: axis === 'x' ? alongPx : unit.x,
            y: axis === 'y' ? alongPx : unit.y,
            stopped: end === 'solid',
        });
    }
    return { fromPx, toPx, lights: listLightsToTake(state, engine, 'every stage').filter((cell) => isInRushReach(axis, cell, toPx)), landings };
}

export function edgeRushEnd(fromPx: number, spec: Pick<EdgeRushSpec, 'tiles'>): number {
    return fromPx + spec.tiles * CELL_SIZE;
}

/** Is this light gone by the time the edge is at `edgePx`? */
export function isInRushReach(axis: Axis, cell: GridCell, edgePx: number): boolean {
    return cellAlongAxis(axis, cell) < edgePx + LIGHT_REACH_PX;
}

/** One tick of the rush: the edge has moved from `beforePx` to `edgePx`. */
export function carryWithEdge(
    engine: EngineContext,
    axis: Axis,
    rush: EdgeRushState,
    beforePx: number,
    edgePx: number,
): void {
    const linePx = edgePx + leadAt(rush, rush.carryAheadPx, edgePx);
    for (const unit of [...engine.units]) {
        if (!canBeCarried(unit, rush.sourceUnitId) || rush.leftBehind.includes(unit.id)) continue;
        const along = alongAxis(axis, unit);
        if (along >= beforePx && along < linePx) carryUnit(engine, axis, rush, unit, linePx);
    }
    const source = engine.getUnit(rush.sourceUnitId);
    if (source?.isAlive()) rideAlong(engine, axis, rush, source, beforePx, edgePx);
}

/**
 * How far ahead of the edge it carries. It starts with nothing and grows to `aheadPx`, so whoever stands right in front
 * of the edge is pushed off, not thrown there in one tick.
 */
function leadAt({ fromPx, toPx }: EdgeRushState, aheadPx: number, edgePx: number): number {
    const growsOver = Math.min(aheadPx, toPx - fromPx);
    return growsOver > 0 ? aheadPx * Math.min(1, (edgePx - fromPx) / growsOver) : aheadPx;
}

/** Everybody of the player team the dark can take hold of. Structures and what cannot be touched stay where they are. */
function canBeCarried(unit: Unit, sourceUnitId: string): boolean {
    return (
        unit.teamId === 'player'
        && unit.id !== sourceUnitId
        && unit.active
        && unit.isAlive()
        && !unit.isUntargetable()
        && !isImmuneToForcedMovement(unit)
    );
}

function carryUnit(engine: EngineContext, axis: Axis, rush: EdgeRushState, unit: Unit, linePx: number): void {
    endOwnMovement(engine, unit);
    const { alongPx, end } = reachAlong(engine, unit, axis, linePx);
    unit[axis] = alongPx;
    unit.pushedSinceAiPhase = true;
    if (end === 'open') return;
    rush.leftBehind.push(unit.id);
    if (end !== 'solid' || rush.blockedDamage <= 0) return;
    // Straight to the unit: nothing to block, and shields let it through.
    unit.takeDamage(rush.blockedDamage, rush.sourceUnitId, engine.eventBus, {
        shieldShare: 0,
        source: { kind: 'ability', abilityId: rush.abilityId },
    });
}

/** A walk ends, and so does a cast that moves its caster (a dash). Every other cast goes on. */
function endOwnMovement(engine: EngineContext, unit: Unit): void {
    if (unit.abilityOwnsMovementThisTick && unit.activeAbilities.length > 0) {
        engine.interruptUnitAndRefundAbilities?.(unit);
    }
    unit.clearMovement();
    // A dash that was just passing through rock: set the unit down beside it.
    const terrain = engine.terrainManager;
    if (!terrain || terrain.isPassable(unit.x, unit.y)) return;
    const cell = findNearestPassableCell(terrain, Math.floor(unit.x / CELL_SIZE), Math.floor(unit.y / CELL_SIZE));
    if (cell) Object.assign(unit, cellCentre(cell));
}

/** The source stays ahead of the edge. Where something solid is in its way it stands still, and nothing hurts it. */
function rideAlong(
    engine: EngineContext,
    axis: Axis,
    rush: EdgeRushState,
    source: Unit,
    beforePx: number,
    edgePx: number,
): void {
    const along = alongAxis(axis, source);
    const linePx = Math.min(
        edgePx + leadAt(rush, rush.rideAheadPx, edgePx),
        along + SOURCE_CATCH_UP * (edgePx - beforePx),
    );
    if (along >= linePx) return;
    source[axis] = reachAlong(engine, source, axis, linePx).alongPx;
    // Its path was planned from where it stood.
    source.invalidateMovementPath();
}

/**
 * How far along the axis a unit gets towards `toPx` over floor it can walk on, and what ends the way: nothing, a solid
 * tile, or the end of the unit's chain.
 */
function reachAlong(
    engine: EngineContext,
    unit: Unit,
    axis: Axis,
    toPx: number,
): { alongPx: number; end: 'open' | 'solid' | 'chain' } {
    const from = alongAxis(axis, unit);
    const across = axis === 'x' ? unit.y : unit.x;
    const chainEnd = chainEndAlong(engine, unit, axis, from, across);
    const held = chainEnd < toPx;
    const to = Math.max(from, Math.min(toPx, chainEnd));
    const terrain = engine.terrainManager;
    for (let i = Math.floor(from / CELL_SIZE) + 1; terrain && i * CELL_SIZE - WALL_GAP_PX <= to; i++) {
        const middle = (i + 0.5) * CELL_SIZE;
        if (axis === 'x' ? terrain.isPassable(middle, across) : terrain.isPassable(across, middle)) continue;
        return { alongPx: Math.max(from, i * CELL_SIZE - WALL_GAP_PX), end: 'solid' };
    }
    return { alongPx: to, end: held ? 'chain' : 'open' };
}

/** Where the unit's chain ends on its straight way along the axis; Infinity without a chain. */
function chainEndAlong(engine: EngineContext, unit: Unit, axis: Axis, from: number, across: number): number {
    const chain = liveChainOn(engine, unit);
    if (!chain) return Infinity;
    const anchorAlong = axis === 'x' ? chain.ax : chain.ay;
    const aside = across - (axis === 'x' ? chain.ay : chain.ax);
    const { lengthPx } = chain.bind;
    if (Math.abs(aside) >= lengthPx) return from;
    return Math.max(from, anchorAlong + Math.sqrt(lengthPx * lengthPx - aside * aside));
}
