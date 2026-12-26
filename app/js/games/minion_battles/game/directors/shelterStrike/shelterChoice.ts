/**
 * Which shelters a shelter strike leaves alone: how long everybody needs to each of them, and the pick that is fair.
 *
 * The walk is measured the way a hero really goes: over open cells only (a shut gate is not open), round corners, at
 * their speed right now (slows and slow ground count, standing still for a cast or a hit does not), and never past the
 * end of a chain they are on. It goes from cell to cell, so it is a little longer than the straight way a hero takes.
 */

import { BinaryHeap } from '../../../pathfinding/search/BinaryHeap';
import { DIR_X_SIDE0, DIR_Y_SIDE0 } from '../../../pathfinding/search/neighbours';
import { getNavProfileForUnit } from '../../../pathfinding/navProfile';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { liveChainOn } from '../../chains/chainGeometry';
import type { EngineContext } from '../../EngineContext';
import { collectActorTimeModifiers } from '../../time/actorClock';
import { resolveTempo } from '../../time/TimeModifier';
import type { Unit } from '../../units/Unit';
import { touchesCellArea, type CellArea } from '../gate/gateDirector';

/** World seconds a hero needs to get well inside an area; Infinity when they cannot get there. */
export type WalkSeconds = (area: CellArea) => number;

const NOT_REACHED = -1;
/** Stands in for "cannot get there" where walks are added up, so that one hero more or less still counts. */
const FAR_SEC = 1e6;

/** Walking speed (world px per second) at a spot. A freeze is over in a moment, so it does not count as standing still. */
function walkSpeedAt(engine: EngineContext, hero: Unit): (x: number, y: number) => number {
    const own = hero.speed * resolveTempo(collectActorTimeModifiers(hero).filter((m) => !m.freeze));
    return (x, y) =>
        own * engine.terrainLayers.getGroundMovementMultiplier(x, y) * (engine.terrainManager?.getSpeedMultiplier(x, y) ?? 1);
}

/** Everywhere this hero can walk to from where they stand, and how long it takes. */
export function walkSecondsFrom(engine: EngineContext, hero: Unit): WalkSeconds {
    const terrain = engine.terrainManager;
    // A bare engine has no map, so nothing is far.
    if (!terrain) return () => 0;
    const { nav } = terrain;
    const { width, height } = nav;
    const profile = getNavProfileForUnit(hero);
    const speedAt = walkSpeedAt(engine, hero);
    const chain = liveChainOn(engine, hero);
    const chainPx = chain ? Math.min(chain.bind.lengthPx, chain.bind.change?.toPx ?? Infinity) : Infinity;
    const isWithinChain = (x: number, y: number): boolean => !chain || Math.hypot(x - chain.ax, y - chain.ay) <= chainPx;

    // Milliseconds, whole ones: the heap's keys are integers.
    const ms = new Int32Array(width * height).fill(NOT_REACHED);
    const heap = new BinaryHeap(width * height, ms);
    const from = unitCell(hero);
    const start = from.row * width + from.col;
    ms[start] = 0;
    heap.push(start);
    for (let cell = heap.pop(); cell !== -1; cell = heap.pop()) {
        const col = cell % width;
        const row = Math.floor(cell / width);
        const at = cell === start ? { x: hero.x, y: hero.y } : cellCentre({ col, row });
        const speedHere = speedAt(at.x, at.y);
        for (let d = 0; d < DIR_X_SIDE0.length; d++) {
            const toCol = col + DIR_X_SIDE0[d]!;
            const toRow = row + DIR_Y_SIDE0[d]!;
            if (!nav.isPassable(profile, toCol, toRow)) continue;
            const isDiagonal = toCol !== col && toRow !== row;
            // No cutting corners.
            if (isDiagonal && !(nav.isPassable(profile, toCol, row) && nav.isPassable(profile, col, toRow))) continue;
            const to = cellCentre({ col: toCol, row: toRow });
            if (!isWithinChain(to.x, to.y)) continue;
            const halfPx = Math.hypot(to.x - at.x, to.y - at.y) / 2;
            const seconds = halfPx / speedHere + halfPx / speedAt(to.x, to.y);
            if (!(seconds < FAR_SEC)) continue;
            const next = toRow * width + toCol;
            const total = ms[cell]! + Math.round(seconds * 1000);
            if (ms[next] === NOT_REACHED) {
                ms[next] = total;
                heap.push(next);
            } else if (total < ms[next]!) {
                ms[next] = total;
                heap.update(next);
            }
        }
    }

    return (area) => {
        if (touchesCellArea(area, hero)) return 0;
        let best = Infinity;
        for (let row = Math.max(0, area.row); row < Math.min(height, area.row + area.rows); row++) {
            for (let col = Math.max(0, area.col); col < Math.min(width, area.col + area.cols); col++) {
                const there = ms[row * width + col]!;
                if (there !== NOT_REACHED) best = Math.min(best, there / 1000);
            }
        }
        return best;
    };
}

/** Every way to take `count` of the numbers below `of`, in order. */
function combinations(of: number, count: number, first = 0): number[][] {
    if (count <= 0) return [[]];
    const out: number[][] = [];
    for (let i = first; i + count <= of; i++) {
        for (const rest of combinations(of, count - 1, i + 1)) out.push([i, ...rest]);
    }
    return out;
}

/** How long a hero needs to the nearest of these shelters. */
export function nearestWalk(walks: readonly number[], shelters: readonly number[]): number {
    return Math.min(...shelters.map((s) => walks[s]!));
}

function compareRanks(a: readonly number[], b: readonly number[]): number {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
    return 0;
}

/**
 * The `count` shelters (indexes) to leave alone. `walks` holds, for each hero, their seconds to every shelter.
 *
 * Those that every hero gets to within `withinSec` come first; of them the ones with the fewest from `last`, then with
 * the shortest longest walk. When nothing fits everybody the longest walk alone decides. Ties go to the shorter walks
 * of all heroes together, then to the other shelters being near as well, so that there is something to choose from.
 *
 * Of `neverTogether` at most one is among them, whatever that costs, unless there are not enough others.
 */
export function chooseShelters(
    walks: readonly (readonly number[])[],
    shelterCount: number,
    {
        count,
        withinSec,
        last,
        neverTogether = [],
    }: { count: number; withinSec: number; last: readonly number[]; neverTogether?: readonly number[] },
): number[] {
    const capped = walks.map((hero) => hero.map((sec) => Math.min(sec, FAR_SEC)));
    const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
    let best: { shelters: number[]; rank: number[] } | null = null;
    const all = combinations(shelterCount, Math.min(count, shelterCount));
    const allowed = all.filter((shelters) => shelters.filter((s) => neverTogether.includes(s)).length <= 1);
    for (const shelters of allowed.length > 0 ? allowed : all) {
        const nearest = capped.map((hero) => nearestWalk(hero, shelters));
        const longest = Math.max(0, ...nearest);
        const fits = longest <= withinSec;
        const rank = [
            fits ? 0 : 1,
            fits ? shelters.filter((s) => last.includes(s)).length : 0,
            longest,
            sum(nearest),
            sum(capped.map((hero) => sum(shelters.map((s) => hero[s]!)))),
        ];
        if (!best || compareRanks(rank, best.rank) < 0) best = { shelters, rank };
    }
    return best?.shelters ?? [];
}
