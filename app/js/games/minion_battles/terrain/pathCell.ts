/** A cell of a walking path, and where in that cell the walk goes through. */

import { CELL_SIZE } from './TerrainGrid';

export type GridCell = { col: number; row: number };

/**
 * A cell on a unit's path. With `x` / `y` (world px, inside the cell) the unit walks through that exact point, e.g. a
 * shift-clicked waypoint; without them it walks through the middle of the cell.
 */
export type PathCell = GridCell & { x?: number; y?: number };

export function isExactPathCell(cell: PathCell): cell is GridCell & { x: number; y: number } {
    return cell.x !== undefined && cell.y !== undefined;
}

/** The world point a walk goes through in this cell: its exact point, else the cell's centre. */
export function pathCellPoint(cell: PathCell): { x: number; y: number } {
    if (isExactPathCell(cell)) return { x: cell.x, y: cell.y };
    return { x: cell.col * CELL_SIZE + CELL_SIZE / 2, y: cell.row * CELL_SIZE + CELL_SIZE / 2 };
}

/** The path cell that goes through this exact world point. */
export function pathCellAt(point: { x: number; y: number }): PathCell {
    return { col: Math.floor(point.x / CELL_SIZE), row: Math.floor(point.y / CELL_SIZE), x: point.x, y: point.y };
}
