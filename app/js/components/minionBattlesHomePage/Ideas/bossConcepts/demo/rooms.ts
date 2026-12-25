/** Floors for demos: a walled room, and edits to it. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { fillRect, type TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';

export interface RoomOptions {
    floor?: TerrainType;
    /** Wall round the edge; null leaves the room open. */
    wall?: TerrainType | null;
}

export function room(cols: number, rows: number, { floor = TerrainType.Gravel, wall = TerrainType.Brick }: RoomOptions = {}): TerrainArray {
    return Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => (wall !== null && (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) ? wall : floor)),
    );
}

/** Copies of `terrain` with rectangles painted in order: `[col, row, width, height, type]`. */
export function paint(terrain: TerrainArray, ...rects: readonly (readonly [number, number, number, number, TerrainType])[]): TerrainArray {
    let out = terrain;
    for (const [col, row, w, h, type] of rects) {
        out = fillRect(out, { col, row }, { col: col + w - 1, row: row + h - 1 }, type);
    }
    return out === terrain ? terrain.map((line) => [...line]) : out;
}

/**
 * A copy that owns every row, so a demo may change cells as it plays. Map tools share rows they did not touch.
 */
export function own(terrain: TerrainArray): TerrainArray {
    return terrain.map((line) => [...line]);
}
