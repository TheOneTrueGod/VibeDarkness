/**
 * `towardNearestEdge` spawn placement: a tile a set distance from an origin, stepped toward the
 * map edge closest to that origin (e.g. a keyword's mission-start nest beside the player's spawn).
 *
 * Pure grid maths so it is testable without an engine; `spawnUnit.ts` supplies the validity check
 * (in bounds, passable, unoccupied).
 */

export interface GridCellPos {
    col: number;
    row: number;
}

/** Unit step toward one map edge. */
export type EdgeDirection = { dc: -1 | 0 | 1; dr: -1 | 0 | 1 };

/**
 * Direction of the edge nearest `from` on a `width` x `height` grid. Ties break left, right, top,
 * bottom (fixed order, so every client picks the same edge).
 */
export function nearestEdgeDirection(width: number, height: number, from: GridCellPos): EdgeDirection {
    const options: { dist: number; dir: EdgeDirection }[] = [
        { dist: from.col, dir: { dc: -1, dr: 0 } },
        { dist: width - 1 - from.col, dir: { dc: 1, dr: 0 } },
        { dist: from.row, dir: { dc: 0, dr: -1 } },
        { dist: height - 1 - from.row, dir: { dc: 0, dr: 1 } },
    ];
    let best = options[0];
    for (const o of options) {
        if (o.dist < best.dist) best = o;
    }
    return best.dir;
}

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

/**
 * The wanted tile: `distanceTiles` from `from` toward its nearest edge, clamped inside the grid.
 * If that tile is not valid, the nearest valid tile to it (searching outward ring by ring; closest by
 * straight-line distance within the first ring that has one, ties by row then column). Null when no
 * tile on the grid is valid.
 */
export function pickTileTowardNearestEdge(
    width: number,
    height: number,
    from: GridCellPos,
    distanceTiles: number,
    isValid: (col: number, row: number) => boolean,
): GridCellPos | null {
    if (width <= 0 || height <= 0) return null;
    const dir = nearestEdgeDirection(width, height, from);
    const wanted = {
        col: clamp(from.col + dir.dc * distanceTiles, 0, width - 1),
        row: clamp(from.row + dir.dr * distanceTiles, 0, height - 1),
    };
    const maxR = Math.max(width, height);
    for (let r = 0; r <= maxR; r++) {
        let best: GridCellPos | null = null;
        let bestDistSq = Infinity;
        for (let row = wanted.row - r; row <= wanted.row + r; row++) {
            if (row < 0 || row >= height) continue;
            for (let col = wanted.col - r; col <= wanted.col + r; col++) {
                if (col < 0 || col >= width) continue;
                // Ring r only: skip the interior already searched.
                if (Math.max(Math.abs(col - wanted.col), Math.abs(row - wanted.row)) !== r) continue;
                if (!isValid(col, row)) continue;
                const dSq = (col - wanted.col) ** 2 + (row - wanted.row) ** 2;
                if (dSq < bestDistSq) {
                    bestDistSq = dSq;
                    best = { col, row };
                }
            }
        }
        if (best) return best;
    }
    return null;
}
