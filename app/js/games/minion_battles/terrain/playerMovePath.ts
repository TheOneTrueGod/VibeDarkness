/**
 * Player move path helpers: grid-ray check vs A* segment for order preview / movePath.
 */

import type { TerrainManager } from './TerrainManager';
import { hasLineOfWalk, hasLineOfWalkCells } from '../pathfinding/lineOfWalk';
import { CELL_SIZE } from './TerrainGrid';
import { isExactPathCell, pathCellAt, pathCellPoint, type GridCell, type PathCell } from './pathCell';

const PLAYER_MOVE_WAYPOINT_MAX = 5;

export { PLAYER_MOVE_WAYPOINT_MAX };

export type { GridCell, PathCell };

/**
 * All grid cells on the integer Bresenham line between endpoints (inclusive), in traversal order.
 */
export function bresenhamGridLine(c0: number, r0: number, c1: number, r1: number): GridCell[] {
    const out: GridCell[] = [];
    let x = c0;
    let y = r0;
    const dx = Math.abs(c1 - c0);
    const sx = c0 < c1 ? 1 : -1;
    const dy = -Math.abs(r1 - r0);
    const sy = r0 < r1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
        out.push({ col: x, row: y });
        if (x === c1 && y === r1) break;
        const e2 = 2 * err;
        if (e2 >= dy) {
            err += dy;
            x += sx;
        }
        if (e2 <= dx) {
            err += dx;
            y += sy;
        }
    }
    return out;
}

/**
 * True iff a unit can walk the straight line between the two cell centres: every cell the line
 * touches is passable on effective terrain (bedrock + floor layer, so created rocks block it).
 */
export function isDirectGridLineTraversable(terrain: TerrainManager, fromCol: number, fromRow: number, toCol: number, toRow: number): boolean {
    if (fromCol === toCol && fromRow === toRow) return true;
    return hasLineOfWalkCells(terrain.nav, 'default', fromCol, fromRow, toCol, toRow);
}

/**
 * Grid path for one segment — same contract as {@link Pathfinder.findGridPath}
 * (excludes start cell).
 *
 * When the grid line is clear of impassable terrain, returns **only the destination cell**.
 * {@link Unit.update} walks in a straight world line toward `movement.path[0]`'s cell center,
 * so a one-node path is straight-line motion; we do not insert every intermediate tile.
 */
export function resolvePlayerMoveSegment(
    terrain: TerrainManager,
    fromCol: number,
    fromRow: number,
    toCol: number,
    toRow: number,
): GridCell[] | null {
    if (fromCol === toCol && fromRow === toRow) return [];

    if (isDirectGridLineTraversable(terrain, fromCol, fromRow, toCol, toRow)) {
        return [{ col: toCol, row: toRow }];
    }

    return terrain.findGridPath(fromCol, fromRow, toCol, toRow);
}

/**
 * Validate an exact world-pixel move target against a built move path. The path planner snaps an
 * unwalkable destination cell to the nearest passable one, but the pixel keeps pointing at the
 * clicked spot, so a unit would steer into the wall / water. Returns `pixel` only when it lies in
 * the path's final cell, that cell is passable, and the last leg (previous waypoint, or
 * `originX/originY` for a one-cell path, to the pixel) has line of walk. Otherwise `undefined`, and
 * the caller falls back to the final cell's centre.
 */
export function resolvePlayerMoveTargetPixel(
    terrain: TerrainManager,
    path: readonly GridCell[],
    pixel: { x: number; y: number },
    originX: number,
    originY: number,
): { x: number; y: number } | undefined {
    const last = path[path.length - 1];
    if (!last) return undefined;
    if (Math.floor(pixel.x / CELL_SIZE) !== last.col || Math.floor(pixel.y / CELL_SIZE) !== last.row) return undefined;
    if (!terrain.nav.isPassable('default', last.col, last.row)) return undefined;
    const prev = path.length >= 2 ? path[path.length - 2]! : undefined;
    const fromX = prev ? prev.col * CELL_SIZE + CELL_SIZE / 2 : originX;
    const fromY = prev ? prev.row * CELL_SIZE + CELL_SIZE / 2 : originY;
    if (!hasLineOfWalk(terrain.nav, 'default', fromX, fromY, pixel.x, pixel.y, 0)) return undefined;
    return { x: pixel.x, y: pixel.y };
}

/**
 * The default right-click move: a path to the clicked pixel's cell, plus the exact pixel to stop on.
 * A click in the unit's own cell still moves it, as a one-cell path to that cell carrying the pixel.
 * The pixel is dropped (unit ends on the final cell's centre) when {@link resolvePlayerMoveTargetPixel}
 * rejects it, e.g. an unwalkable click that snapped to a neighbouring cell. Null when no path exists;
 * an empty path when there is nothing to walk (own cell and no usable pixel).
 */
export function buildPlayerPixelMove(
    terrain: TerrainManager,
    unitX: number,
    unitY: number,
    pixel: { x: number; y: number },
): { path: PathCell[]; targetPixel: { x: number; y: number } | undefined } | null {
    return buildPlayerWaypointMove(terrain, unitX, unitY, [pathCellAt(pixel)]);
}

/**
 * A move through each waypoint in order. A waypoint with an exact point (`pathCellAt`) is walked through at that
 * point, under the same rule as the end of a plain move ({@link resolvePlayerMoveTargetPixel}: else its cell's
 * centre); the last one's point comes back as `targetPixel`. Null when a waypoint cannot be reached.
 */
export function buildPlayerWaypointMove(
    terrain: TerrainManager,
    unitX: number,
    unitY: number,
    waypoints: readonly PathCell[],
): { path: PathCell[]; targetPixel: { x: number; y: number } | undefined } | null {
    const path: PathCell[] = [];
    let from = { x: unitX, y: unitY };
    let fromCell: GridCell = { col: Math.floor(unitX / CELL_SIZE), row: Math.floor(unitY / CELL_SIZE) };

    for (const waypoint of waypoints) {
        let leg = resolvePlayerMoveSegment(terrain, fromCell.col, fromCell.row, waypoint.col, waypoint.row);
        if (leg === null) return null;
        // Within the cell the walk is already in, only an exact point gives it somewhere to go.
        const staysInCell = leg.length === 0;
        if (staysInCell) leg = [{ ...fromCell }];

        const exactEnd = (): { x: number; y: number } | undefined =>
            isExactPathCell(waypoint) ? resolvePlayerMoveTargetPixel(terrain, leg!, waypoint, from.x, from.y) : undefined;
        let end = exactEnd();
        if (staysInCell && !end) continue;

        // Legs are planned between cell centres, so one may be blocked from an off-centre waypoint: leave by its centre.
        const firstStop = leg.length === 1 && end ? end : pathCellPoint(leg[0]!);
        if (path.length > 0 && !hasLineOfWalk(terrain.nav, 'default', from.x, from.y, firstStop.x, firstStop.y, 0)) {
            path.push({ ...fromCell });
            from = pathCellPoint(fromCell);
            end = exactEnd();
        }

        const last = leg[leg.length - 1]!;
        path.push(...leg.slice(0, -1).map((cell) => ({ ...cell })), { ...last, ...end });
        fromCell = { col: last.col, row: last.row };
        from = end ?? pathCellPoint(last);
    }

    const last = path[path.length - 1];
    if (!last || !isExactPathCell(last)) return { path, targetPixel: undefined };
    path[path.length - 1] = { col: last.col, row: last.row };
    return { path, targetPixel: { x: last.x, y: last.y } };
}

/** A walk as it was ordered: the cells to go through and, optionally, the exact pixel to stop on in the last one. */
export interface PlannedMove {
    path: PathCell[];
    targetPixel?: { x: number; y: number };
}

/** The spot itself, or the nearest one to it that a unit held back by something (a chain) can get to. */
export type MoveReach = (x: number, y: number) => { x: number; y: number };

/** A walk may end this far (px) past the unit's reach and still counts as within it. */
const REACH_SLACK_PX = 1;

/**
 * Cut a walk to what the unit can reach. One that ends within reach is returned as it is (the same object); any other
 * becomes a walk from (`unitX`, `unitY`) to the reachable spot nearest to where it was going. Null when that leaves
 * nothing to walk.
 */
export function cutMoveToReach(
    terrain: TerrainManager,
    unitX: number,
    unitY: number,
    move: PlannedMove,
    reach: MoveReach,
): PlannedMove | null {
    const last = move.path[move.path.length - 1];
    if (!last) return move;
    const end = move.targetPixel ?? {
        x: last.col * CELL_SIZE + CELL_SIZE / 2,
        y: last.row * CELL_SIZE + CELL_SIZE / 2,
    };
    const spot = reach(end.x, end.y);
    if (Math.hypot(spot.x - end.x, spot.y - end.y) <= REACH_SLACK_PX) return move;
    const cut = buildPlayerPixelMove(terrain, unitX, unitY, spot);
    return cut && cut.path.length > 0 ? cut : null;
}

/**
 * Concatenate A→B and B→C segments (8‑connected grid paths), dropping a duplicate junction cell.
 */
export function concatGridMoveSegments(a: GridCell[], b: GridCell[]): GridCell[] {
    if (a.length === 0) return b.map((p) => ({ ...p }));
    if (b.length === 0) return a.map((p) => ({ ...p }));
    const lastA = a[a.length - 1]!;
    const firstB = b[0]!;
    const merged = a.map((p) => ({ ...p }));
    if (lastA.col === firstB.col && lastA.row === firstB.row) {
        for (let i = 1; i < b.length; i++) merged.push({ ...b[i]! });
    } else {
        for (const p of b) merged.push({ ...p });
    }
    return merged;
}

/**
 * Full preview path from unit grid through each waypoint in order.
 */
export function buildPlayerMovePathThroughWaypoints(
    terrain: TerrainManager,
    unitCol: number,
    unitRow: number,
    waypoints: readonly GridCell[],
): GridCell[] | null {
    if (waypoints.length === 0) return [];
    let currentCol = unitCol;
    let currentRow = unitRow;
    let combined: GridCell[] = [];
    for (const wp of waypoints) {
        const seg = resolvePlayerMoveSegment(terrain, currentCol, currentRow, wp.col, wp.row);
        if (seg === null) return null;
        combined = concatGridMoveSegments(combined, seg);
        currentCol = wp.col;
        currentRow = wp.row;
    }
    return combined;
}
