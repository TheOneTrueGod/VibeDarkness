/**
 * Pure helpers for outlining a region of tiles: only the edges where a region tile borders a
 * non-region tile are kept (never the edges between two region tiles), then chained into closed
 * polylines. Coordinates are in tile units (grid vertices); multiply by CELL_SIZE to draw.
 */

export interface TileCell {
    col: number;
    row: number;
}

export interface Vertex {
    x: number;
    y: number;
}

/** A directed boundary edge; the region lies on its right in screen space (y down), so loops run clockwise. */
export interface BoundaryEdge {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

const cellKey = (col: number, row: number): string => `${col},${row}`;
const vertexKey = (x: number, y: number): string => `${x},${y}`;

/** Every tile edge of the region that borders a tile outside it. A 2x2 block yields 8. */
export function computeBoundaryEdges(tiles: Iterable<TileCell>): BoundaryEdge[] {
    const members = new Set<string>();
    const list: TileCell[] = [];
    for (const t of tiles) {
        const key = cellKey(t.col, t.row);
        if (members.has(key)) continue;
        members.add(key);
        list.push(t);
    }
    const edges: BoundaryEdge[] = [];
    for (const { col, row } of list) {
        if (!members.has(cellKey(col, row - 1))) edges.push({ x1: col, y1: row, x2: col + 1, y2: row });
        if (!members.has(cellKey(col + 1, row))) edges.push({ x1: col + 1, y1: row, x2: col + 1, y2: row + 1 });
        if (!members.has(cellKey(col, row + 1))) edges.push({ x1: col + 1, y1: row + 1, x2: col, y2: row + 1 });
        if (!members.has(cellKey(col - 1, row))) edges.push({ x1: col, y1: row + 1, x2: col, y2: row });
    }
    return edges;
}

/**
 * Chain boundary edges into closed loops (outer perimeters and holes), dropping vertices that sit
 * in the middle of a straight run. Each loop lists its corner vertices without repeating the first.
 */
export function chainEdgesIntoLoops(edges: readonly BoundaryEdge[]): Vertex[][] {
    const outgoing = new Map<string, BoundaryEdge[]>();
    for (const e of edges) {
        const key = vertexKey(e.x1, e.y1);
        const bucket = outgoing.get(key);
        if (bucket) bucket.push(e);
        else outgoing.set(key, [e]);
    }

    const loops: Vertex[][] = [];
    for (const start of edges) {
        const startBucket = outgoing.get(vertexKey(start.x1, start.y1));
        if (!startBucket || !startBucket.includes(start)) continue; // already consumed
        const points: Vertex[] = [];
        let current: BoundaryEdge | undefined = start;
        let prev: BoundaryEdge | undefined;
        while (current) {
            const bucket = outgoing.get(vertexKey(current.x1, current.y1))!;
            bucket.splice(bucket.indexOf(current), 1);
            points.push({ x: current.x1, y: current.y1 });
            prev = current;
            // Where two loops touch at a corner, prefer the sharpest right turn so loops stay simple.
            const next = outgoing.get(vertexKey(current.x2, current.y2));
            current = next && next.length > 0 ? pickNext(prev, next) : undefined;
        }
        loops.push(dropCollinear(points));
    }
    return loops;
}

function pickNext(prev: BoundaryEdge, candidates: readonly BoundaryEdge[]): BoundaryEdge {
    if (candidates.length === 1) return candidates[0];
    const dx = prev.x2 - prev.x1;
    const dy = prev.y2 - prev.y1;
    let best = candidates[0];
    let bestCross = -Infinity;
    for (const c of candidates) {
        const cross = dx * (c.y2 - c.y1) - dy * (c.x2 - c.x1); // >0 turns right (clockwise) in y-down space
        if (cross > bestCross) {
            bestCross = cross;
            best = c;
        }
    }
    return best;
}

function dropCollinear(points: readonly Vertex[]): Vertex[] {
    const n = points.length;
    if (n < 4) return [...points];
    const out: Vertex[] = [];
    for (let i = 0; i < n; i++) {
        const a = points[(i + n - 1) % n];
        const b = points[i];
        const c = points[(i + 1) % n];
        const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        if (cross !== 0) out.push(b);
    }
    return out;
}

/** Region tiles -> merged closed outline loops, in tile units. */
export function computeRegionOutlineLoops(tiles: Iterable<TileCell>): Vertex[][] {
    return chainEdgesIntoLoops(computeBoundaryEdges(tiles));
}
