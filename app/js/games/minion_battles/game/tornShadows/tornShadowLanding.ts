/**
 * Where a shadow comes down when it is cut loose, and which floor it may drift over. Pure: reads the terrain, moves
 * nothing.
 *
 * It flies the way it will drift. When there is no place that way it goes a little to either side, then not so far, and
 * only at last sideways or back. It never flies over a wall, and it comes down only where its owner can walk to it
 * without a long way round.
 */

import type { NavProfileId } from '../../pathfinding/navProfile';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { TerrainManager } from '../../terrain/TerrainManager';
import { isTileRayClear } from '../../terrain/tileLine';

interface Point {
    x: number;
    y: number;
}

/** Turns away from the drift (radians), in the order they are tried at every length. */
const TURNS = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1];
/** Only when none of those has room at any length, for an owner with a wall in front: nobody keeps a shadow by that. */
const LAST_TURNS = [1.6, -1.6, 2.2, -2.2, 2.8, -2.8];
const SHORTEST_FLIGHT_PX = 2.5 * CELL_SIZE;
const SHORTER_BY_PX = CELL_SIZE / 2;
/** Open floor it needs to every side of its middle. */
const CLEARANCE_PX = 26;
/** The owner's way there may be this many times the straight line. */
const LONGEST_DETOUR = 2;

const SIDES: readonly Point[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];

function hasRoom(terrain: TerrainManager, at: Point): boolean {
    return (
        terrain.isPassable(at.x, at.y) &&
        SIDES.every((side) => terrain.isPassable(at.x + side.x * CLEARANCE_PX, at.y + side.y * CLEARANCE_PX))
    );
}

function fliesOverWall(terrain: TerrainManager, from: Point, to: Point): boolean {
    return !isTileRayClear(
        from.x / CELL_SIZE,
        from.y / CELL_SIZE,
        to.x / CELL_SIZE,
        to.y / CELL_SIZE,
        (col, row) => terrain.blocksVisionAt(col, row),
    );
}

/** Whether somebody at `from` can walk to `to` without going far out of the way. */
function canWalkThere(terrain: TerrainManager, profile: NavProfileId, from: Point, to: Point): boolean {
    const path = terrain.pathQuery.findPath(
        from.x,
        from.y,
        Math.floor(to.x / CELL_SIZE),
        Math.floor(to.y / CELL_SIZE),
        profile,
        0,
    );
    if (!path) return false;
    let walked = 0;
    let at = from;
    for (const cell of path) {
        const next = { x: (cell.col + 0.5) * CELL_SIZE, y: (cell.row + 0.5) * CELL_SIZE };
        walked += Math.hypot(next.x - at.x, next.y - at.y);
        at = next;
    }
    return walked <= LONGEST_DETOUR * Math.hypot(to.x - from.x, to.y - from.y);
}

/** Where a shadow cut loose at `from` comes down, or null when there is no room for it anywhere. */
export function findShadowLanding(
    terrain: TerrainManager | null,
    from: Point,
    drift: Point,
    flingPx: number,
    profile: NavProfileId,
): Point | null {
    const ahead = Math.atan2(drift.y, drift.x);
    const spotAt = (turn: number, px: number): Point => ({
        x: from.x + Math.cos(ahead + turn) * px,
        y: from.y + Math.sin(ahead + turn) * px,
    });
    if (!terrain) return spotAt(0, flingPx);

    const lengths = [flingPx];
    for (let px = flingPx - SHORTER_BY_PX; px >= SHORTEST_FLIGHT_PX; px -= SHORTER_BY_PX) lengths.push(px);
    for (const turns of [TURNS, LAST_TURNS]) {
        for (const px of lengths) {
            for (const turn of turns) {
                const to = spotAt(turn, px);
                if (hasRoom(terrain, to) && !fliesOverWall(terrain, from, to) && canWalkThere(terrain, profile, from, to)) {
                    return to;
                }
            }
        }
    }
    return null;
}

/** Where a shadow at `at` is after drifting `px` along `drift`: over open floor only, so it stays put before a wall. */
export function driftShadow(terrain: TerrainManager | null, at: Point, drift: Point, px: number): Point {
    const next = { x: at.x + drift.x * px, y: at.y + drift.y * px };
    if (!terrain) return next;
    const open =
        terrain.isPassable(next.x, next.y) &&
        terrain.isPassable(next.x + drift.x * CLEARANCE_PX, next.y + drift.y * CLEARANCE_PX);
    return open ? next : { x: at.x, y: at.y };
}
