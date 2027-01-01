/**
 * Patterns made of map tiles, for attacks that take whole tiles (`{ kind: 'tiles' }` in `strikeShapes.ts`): plain
 * stencils round a cell, turned in quarter turns to face a side.
 */

import { CELL_SIZE } from '../terrain/TerrainGrid';
import type { GridCell } from '../terrain/playerMovePath';
import type { StrikeShape, TileRun } from './strikeShapes';

/**
 * - `rays`: five beams out of the cell, two along the side, two slanting, one straight on.
 * - `crown`: a band across the way ahead, with three points on it.
 * - `crescent`: round the cell, open on the side it faces.
 * - `maw`: teeth from both sides, a crooked way down the middle.
 * - `squares`: two by two squares of one colour of a board; `variant` 0 or 1 picks the colour. Ignores the facing.
 * - `spiral`: one arm, one and a half times round.
 */
export type TilePatternId = 'rays' | 'crown' | 'crescent' | 'maw' | 'squares' | 'spiral';

/** Quarter turns: 0 faces east (+x), 1 south (+y), 2 west, 3 north. */
export type QuarterTurn = 0 | 1 | 2 | 3;

/** The quarter turn nearest an angle (radians). */
export function quarterTurnTo(angle: number): QuarterTurn {
    return ((((Math.round(angle / (Math.PI / 2)) % 4) + 4) % 4) as QuarterTurn);
}

/** How far a pattern is laid out from its cell, in tiles each way. Endless ones (`squares`, the side beams) stop here. */
export const TILE_PATTERN_REACH = 12;

/**
 * Is the tile `ahead` tiles forward and `side` tiles across (to the right) part of the pattern? For `squares` the two
 * are the tile's own place on the map (its middle), so that the board stays put wherever it is asked from.
 */
const STENCILS: Record<TilePatternId, (ahead: number, side: number, variant: number) => boolean> = {
    rays: (a, s) =>
        a >= 0 &&
        Math.hypot(a, s) > 1.3 &&
        a < 10 &&
        (Math.abs(s) <= (a > 5 ? 1 : 0.5) || Math.abs(Math.abs(s) - a * 0.95) <= (a > 3 ? 1 : 0.6) || (a <= 1 && Math.abs(s) > 1)),
    crown: (a, s) => {
        const w = Math.abs(s);
        return w <= 5 && a >= 3 && (a < 4.5 || (a < 9 && [0, 5].some((c) => Math.abs(w - c) <= Math.max(0.4, 1.9 - (a - 4.5) * 0.55))));
    },
    crescent: (a, s) => {
        const d = Math.hypot(a, s);
        return d > 1.6 && d < 3.9 && !(a > 0 && Math.abs(s) < 1.6);
    },
    maw: (a, s) => a >= 1 && a < 10 && Math.abs(s) < 6.5 && (s > 0 ? 6.5 - s : 6.5 + s) < [6, 5, 3.4][(Math.floor(a) + (s > 0 ? 0 : 1)) % 3]!,
    squares: (a, s, variant) => (Math.floor(a / 2) + Math.floor(s / 2) + variant) % 2 === 0,
    spiral: (a, s) => {
        const d = Math.hypot(a, s);
        const lap = (Math.atan2(s, a) + Math.PI) / (Math.PI * 2);
        return [0, 1].some((n) => Math.abs(d - 1.9 - (lap + n) * 3.3) < 0.85);
    },
};

/** The way ahead for each quarter turn. Whole numbers, so that no tile is tipped over an edge by rounding. */
const AHEAD: readonly (readonly [number, number])[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** The cells of a pattern, some of them perhaps in walls or off the map: keep the floor with `onlyFloor`. */
export function tilePattern(id: TilePatternId, from: GridCell, facing: QuarterTurn, variant = 0): GridCell[] {
    const test = STENCILS[id];
    const [cos, sin] = AHEAD[facing]!;
    const cells: GridCell[] = [];
    for (let row = from.row - TILE_PATTERN_REACH; row <= from.row + TILE_PATTERN_REACH; row++) {
        for (let col = from.col - TILE_PATTERN_REACH; col <= from.col + TILE_PATTERN_REACH; col++) {
            const dx = col - from.col;
            const dy = row - from.row;
            // `+ 0` turns -0 into 0: `spiral` takes an angle, and -0 would put it half a turn round.
            const inside = id === 'squares' ? test(col + 0.5, row + 0.5, variant) : test(dx * cos + dy * sin + 0, dy * cos - dx * sin + 0, variant);
            if (inside) cells.push({ col, row });
        }
    }
    return cells;
}

/** Those of `cells` a unit can walk on. `engine` needs only the terrain. */
export function onlyFloor(engine: { terrainManager: { isPassable(x: number, y: number): boolean } | null }, cells: readonly GridCell[]): GridCell[] {
    const terrain = engine.terrainManager;
    if (!terrain) return [];
    return cells.filter(({ col, row }) => terrain.isPassable((col + 0.5) * CELL_SIZE, (row + 0.5) * CELL_SIZE));
}

/** Any cells as one strike shape; the same cells in any order give the same shape. */
export function cellsToTiles(cells: readonly GridCell[]): StrikeShape {
    const sorted = [...new Map(cells.map((c) => [`${c.col},${c.row}`, c])).values()].sort((a, b) => a.row - b.row || a.col - b.col);
    const runs: TileRun[] = [];
    for (const { col, row } of sorted) {
        const last = runs[runs.length - 1];
        if (last && last.row === row && last.col + last.len === col) last.len++;
        else runs.push({ col, row, len: 1 });
    }
    return { kind: 'tiles', runs };
}

/** The cells of a `tiles` shape (none for any other kind). */
export function tilesToCells(shape: StrikeShape): GridCell[] {
    if (shape.kind !== 'tiles') return [];
    return shape.runs.flatMap(({ col, row, len }) => Array.from({ length: len }, (_, i) => ({ col: col + i, row })));
}
