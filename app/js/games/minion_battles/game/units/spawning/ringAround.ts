/**
 * `ringAround` spawn placement: units evenly spaced on a circle round a point (e.g. pets standing round their
 * owner at mission start). Pure grid maths so it is testable without an engine; `spawnUnit.ts` supplies the
 * passability and occupancy checks.
 */

export interface RingAroundOptions {
    center: { x: number; y: number };
    count: number;
    radiusPx: number;
    /** Angle of the first slot in radians (0 = right of the centre); the rest follow evenly. */
    startAngle: number;
    /** How many tiles past the ring a nudged unit may end up. */
    maxNudgeTiles: number;
    cellSize: number;
    /** False off the map and in walls. */
    isPassable: (col: number, row: number) => boolean;
    /** True where a unit already stands. */
    isOccupied: (col: number, row: number) => boolean;
}

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * One position per slot. A slot whose tile is open keeps its exact spot on the circle; a blocked one moves to the
 * centre of the nearest open tile. Only tiles walkable from the centre without leaving the search area count, so
 * nobody is nudged to the far side of a wall. Each unit takes its own tile, never the centre's. Returns fewer than
 * `count` positions when the area is too cramped. Deterministic (no RNG).
 */
export function pickRingPositions(opts: RingAroundOptions): { x: number; y: number }[] {
    const { center, count, radiusPx, cellSize } = opts;
    const key = (col: number, row: number): string => `${col},${row}`;
    const originCol = Math.floor(center.x / cellSize);
    const originRow = Math.floor(center.y / cellSize);
    const reach = Math.ceil(radiusPx / cellSize) + opts.maxNudgeTiles;

    // Flood outward from the centre's tile (whatever it holds), through passable tiles only.
    const seen = new Set([key(originCol, originRow)]);
    const queue = [{ col: originCol, row: originRow }];
    const open = new Map<string, { col: number; row: number }>();
    for (let i = 0; i < queue.length; i++) {
        const { col, row } = queue[i]!;
        if (i > 0 && !opts.isOccupied(col, row)) open.set(key(col, row), { col, row });
        for (const [dc, dr] of STEPS) {
            const next = { col: col + dc, row: row + dr };
            const k = key(next.col, next.row);
            if (seen.has(k)) continue;
            seen.add(k);
            if (Math.max(Math.abs(next.col - originCol), Math.abs(next.row - originRow)) > reach) continue;
            if (opts.isPassable(next.col, next.row)) queue.push(next);
        }
    }

    const positions: { x: number; y: number }[] = [];
    for (let i = 0; i < count; i++) {
        const angle = opts.startAngle + (i / count) * Math.PI * 2;
        const wanted = { x: center.x + Math.cos(angle) * radiusPx, y: center.y + Math.sin(angle) * radiusPx };
        const wantedKey = key(Math.floor(wanted.x / cellSize), Math.floor(wanted.y / cellSize));
        if (open.delete(wantedKey)) {
            positions.push(wanted);
            continue;
        }
        let bestKey: string | null = null;
        let best = wanted;
        let bestDist = Infinity;
        for (const [k, cell] of open) {
            const at = { x: (cell.col + 0.5) * cellSize, y: (cell.row + 0.5) * cellSize };
            const dist = Math.hypot(at.x - wanted.x, at.y - wanted.y);
            if (dist < bestDist) {
                bestKey = k;
                best = at;
                bestDist = dist;
            }
        }
        if (bestKey === null) break;
        open.delete(bestKey);
        positions.push(best);
    }
    return positions;
}
