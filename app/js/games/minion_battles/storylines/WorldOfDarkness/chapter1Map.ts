/**
 * Chapter 1 ("A Dark Awakening") Mission Map.
 *
 * One world-grid address (one 22×22 segment) is a `WOD_CH1_TILE_PX` square. The block is
 * cols 48–50 × rows 48–50: the wakeup camp, the path into the crystal cave, and the cliff
 * path north of the cave. Addresses 48_48, 49_48, 48_49 and 49_49 have no segment and are
 * left undrawn, so the page background shows through. The cave's south mouth (the way to
 * the surface) stays outside this block.
 *
 * Dark Awakening and Towards the Light sit on the centres of the camp and the road. Find
 * some food sits on the cliff path, a little west of that tile's centre so its name clears
 * Cave respite, and Monster shares that x on the cave tile. Core Awakening stays on the
 * southeast crystal; Cave respite is due north of that crystal.
 */
import type { SegmentGridMapBackgroundDef } from '../types';
import { CRYSTAL_POINTS } from './MapSegments/50_50_crystal_cave';

/** Map-space edge length of one world-grid tile. */
export const WOD_CH1_TILE_PX = 120;

/** Cells along one side of a world-grid tile (one segment). */
export const WOD_CH1_TILE_CELLS = 22;

/** World-grid address of the background's top-left tile. */
export const WOD_CH1_MAP_COL0 = 48;
export const WOD_CH1_MAP_ROW0 = 48;
export const WOD_CH1_MAP_COLS = 3; // 48–50
export const WOD_CH1_MAP_ROWS = 3; // 48–50

/** Map-space position of the top-left corner of tile (`WOD_CH1_MAP_COL0`, `WOD_CH1_MAP_ROW0`). */
export const WOD_CH1_MAP_ORIGIN_X = 0;
export const WOD_CH1_MAP_ORIGIN_Y = 0;

/** Wakeup camp (`48_50`). */
export const WOD_CH1_WAKEUP_COL = WOD_CH1_MAP_COL0;
/** Path to the cave (`49_50`). */
export const WOD_CH1_PATH_COL = WOD_CH1_MAP_COL0 + 1;
/** Crystal cave and the cliff path (`50_50`, `50_49`). */
export const WOD_CH1_CAVE_COL = WOD_CH1_MAP_COL0 + 2;
/** Cliff path (`50_49`), one row north of the cave. */
export const WOD_CH1_CLIFF_ROW = WOD_CH1_MAP_ROW0 + 1;
/** Camp, road and cave (`*_50`). */
export const WOD_CH1_TUNNEL_ROW = WOD_CH1_MAP_ROW0 + 2;

/**
 * How far north Cave respite sits from Core Awakening. One node diameter plus a little,
 * so the name under respite clears the circle on the crystal.
 */
export const WOD_CH1_RESPITE_NORTH_OF_CORE_PX = 76;

/**
 * Find some food sits this far west of the cliff-tile centre. The centred name would run
 * into Cave respite; this keeps the node on the path and the full name visible.
 */
export const WOD_CH1_FIND_FOOD_WEST_OF_CENTER_PX = 18;

/** Map-space centre of world-grid tile (`col`, `row`). */
export function chapter1TileCenter(col: number, row: number): { x: number; y: number } {
    return {
        x: WOD_CH1_MAP_ORIGIN_X + (col - WOD_CH1_MAP_COL0 + 0.5) * WOD_CH1_TILE_PX,
        y: WOD_CH1_MAP_ORIGIN_Y + (row - WOD_CH1_MAP_ROW0 + 0.5) * WOD_CH1_TILE_PX,
    };
}

/** Map-space centre of segment-local cell (`localCol`, `localRow`) inside tile (`col`, `row`). */
export function chapter1CellMapPosition(
    col: number,
    row: number,
    localCol: number,
    localRow: number,
): { x: number; y: number } {
    return {
        x: WOD_CH1_MAP_ORIGIN_X + (col - WOD_CH1_MAP_COL0 + (localCol + 0.5) / WOD_CH1_TILE_CELLS) * WOD_CH1_TILE_PX,
        y: WOD_CH1_MAP_ORIGIN_Y + (row - WOD_CH1_MAP_ROW0 + (localRow + 0.5) / WOD_CH1_TILE_CELLS) * WOD_CH1_TILE_PX,
    };
}

/** Middle of the wakeup camp (`48_50`). */
export const WOD_CH1_DARK_AWAKENING_POSITION = chapter1TileCenter(WOD_CH1_WAKEUP_COL, WOD_CH1_TUNNEL_ROW);

/** Middle of the path to the cave (`49_50`). */
export const WOD_CH1_TOWARDS_THE_LIGHT_POSITION = chapter1TileCenter(WOD_CH1_PATH_COL, WOD_CH1_TUNNEL_ROW);

/** Middle of the cliff path (`50_49`), nudged west so the name clears Cave respite. */
export const WOD_CH1_FIND_FOOD_POSITION = {
    x: chapter1TileCenter(WOD_CH1_CAVE_COL, WOD_CH1_CLIFF_ROW).x - WOD_CH1_FIND_FOOD_WEST_OF_CENTER_PX,
    y: chapter1TileCenter(WOD_CH1_CAVE_COL, WOD_CH1_CLIFF_ROW).y,
};

/** Cave tile (`50_50`), lined up horizontally with Find some food. */
export const WOD_CH1_MONSTER_POSITION = {
    x: WOD_CH1_FIND_FOOD_POSITION.x,
    y: chapter1TileCenter(WOD_CH1_CAVE_COL, WOD_CH1_TUNNEL_ROW).y,
};

/** Southeast crystal on the cave's east wall. */
export const WOD_CH1_CORE_AWAKENING_POSITION = chapter1CellMapPosition(
    WOD_CH1_CAVE_COL,
    WOD_CH1_TUNNEL_ROW,
    CRYSTAL_POINTS.crystal_5.col,
    CRYSTAL_POINTS.crystal_5.row,
);

/** East with the crystal, a short step north of it. */
export const WOD_CH1_CAVE_RESPITE_POSITION = {
    x: WOD_CH1_CORE_AWAKENING_POSITION.x,
    y: WOD_CH1_CORE_AWAKENING_POSITION.y - WOD_CH1_RESPITE_NORTH_OF_CORE_PX,
};

/** Chapter 1 `mapBackground`: cols 48–50 × rows 48–50. Addresses with no segment stay blank. */
export const WOD_CH1_MAP_BACKGROUND: SegmentGridMapBackgroundDef = {
    kind: 'segmentGrid',
    col0: WOD_CH1_MAP_COL0,
    row0: WOD_CH1_MAP_ROW0,
    cols: WOD_CH1_MAP_COLS,
    rows: WOD_CH1_MAP_ROWS,
    tilePx: WOD_CH1_TILE_PX,
    originX: WOD_CH1_MAP_ORIGIN_X,
    originY: WOD_CH1_MAP_ORIGIN_Y,
};

/** Campaign vigor / metal / attunement after clearing every Chapter 1 mission. */
export const CHAPTER_1_COMPLETION_VIGOR = 15;
export const CHAPTER_1_COMPLETION_METAL = 15;
export const CHAPTER_1_COMPLETION_ATTUNEMENT = 15;
