/**
 * Map doodads: small pictures that give an area flavour (a kennel cage, a cart, a pile of crates).
 * Pure decoration: they never block movement, light, vision or targeting.
 *
 * A doodad covers `cols` x `rows` cells from its top-left cell. When it is tied to its tiles
 * (`tiedToTerrain`, the def's default or the placement's override) it records the terrain under
 * every covered cell when placed, and is removed for good once any of those cells changes (e.g. the
 * brick under a kennel cage is broken). See `DoodadManager`.
 */

import { ALTAR_SVG, CANDLE_STAND_SVG, CHAPEL_EMBLEM_SVG, PEW_END_NORTH_SVG, PEW_END_SOUTH_SVG, PEW_SVG } from './chapelFurnishingsSvg';
import { CHESS_SQUARE_DARK_SVG, CHESS_SQUARE_LIGHT_SVG } from './chessSquareSvg';
import { FEAST_TABLE_SVG, HALL_RUNNER_SVG, HIGH_TABLE_SVG, WALL_BANNER_SVG } from './hallFurnishingsSvg';
import { IRON_BARS_SVG } from './ironBarsSvg';
import { KENNEL_CAGE_SVG } from './kennelCageSvg';

export interface DoodadDef {
    id: string;
    /** SVG image URL (data URL or file URL), drawn stretched over the doodad's cells. */
    image: string;
    /** Cells covered (and, when tied, watched), from the placement's top-left cell. */
    cols: number;
    rows: number;
    /** Default for placements: removed once the terrain under any covered cell changes. */
    tiedToTerrain: boolean;
}

function svgDataUrl(svg: string): string {
    return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

export const DOODAD_DEFS: Readonly<Record<string, DoodadDef>> = {
    /** An iron cage on a brick floor; sits on a 2x2 Brick kennel hut and goes when the hut breaks. */
    KennelCage: { id: 'KennelCage', image: svgDataUrl(KENNEL_CAGE_SVG), cols: 2, rows: 2, tiedToTerrain: true },
    /** A pale ivory marble chessboard square (see `checkerboardDoodads`); goes if its floor changes. */
    ChessSquareLight: { id: 'ChessSquareLight', image: svgDataUrl(CHESS_SQUARE_LIGHT_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A black obsidian chessboard square with a violet sheen (see `checkerboardDoodads`). */
    ChessSquareDark: { id: 'ChessSquareDark', image: svgDataUrl(CHESS_SQUARE_DARK_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** Iron bars over a dark opening, on a wall cell: a barred gate. A row of them tiles into one wide gate; goes if the wall breaks. */
    IronBars: { id: 'IronBars', image: svgDataUrl(IRON_BARS_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A slice of a long feast table with a plate and goblet, on a Brick table cell; a column of them is one table. */
    FeastTable: { id: 'FeastTable', image: svgDataUrl(FEAST_TABLE_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A slice of the lord's high table under a gold-edged runner, with a candle; a row of them is one table. */
    HighTable: { id: 'HighTable', image: svgDataUrl(HIGH_TABLE_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A 2-wide slice of a crimson carpet runner; a column of them carpets an aisle. Goes if its floor changes. */
    HallRunner: { id: 'HallRunner', image: svgDataUrl(HALL_RUNNER_SVG), cols: 2, rows: 1, tiedToTerrain: true },
    /** A crimson banner hung on a wall cell; goes if the wall breaks. */
    WallBanner: { id: 'WallBanner', image: svgDataUrl(WALL_BANNER_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A slice of a wooden chapel pew (runs north-south); a column of them is one pew. Goes if its floor changes. */
    Pew: { id: 'Pew', image: svgDataUrl(PEW_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** The north end of a pew (its top cell): stops short of the cell's top edge. */
    PewEndNorth: { id: 'PewEndNorth', image: svgDataUrl(PEW_END_NORTH_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** The south end of a pew (its bottom cell): stops short of the cell's bottom edge. */
    PewEndSouth: { id: 'PewEndSouth', image: svgDataUrl(PEW_END_SOUTH_SVG), cols: 1, rows: 1, tiedToTerrain: true },
    /** A stone altar with a cloth and candles, laid on a 3x3 Brick altar block. */
    Altar: { id: 'Altar', image: svgDataUrl(ALTAR_SVG), cols: 3, rows: 3, tiedToTerrain: true },
    /** A worn rose inlay for the centre of the chapel's cross. */
    ChapelEmblem: { id: 'ChapelEmblem', image: svgDataUrl(CHAPEL_EMBLEM_SVG), cols: 2, rows: 2, tiedToTerrain: true },
    /** A standing candelabrum, for either side of the cross centre or the dais. */
    CandleStand: { id: 'CandleStand', image: svgDataUrl(CANDLE_STAND_SVG), cols: 1, rows: 1, tiedToTerrain: true },
};

export const PEW_DOODAD_ID = 'Pew';
export const PEW_END_NORTH_DOODAD_ID = 'PewEndNorth';
export const PEW_END_SOUTH_DOODAD_ID = 'PewEndSouth';
export const ALTAR_DOODAD_ID = 'Altar';
export const CHAPEL_EMBLEM_DOODAD_ID = 'ChapelEmblem';
export const CANDLE_STAND_DOODAD_ID = 'CandleStand';
export const IRON_BARS_DOODAD_ID = 'IronBars';
export const FEAST_TABLE_DOODAD_ID = 'FeastTable';
export const HIGH_TABLE_DOODAD_ID = 'HighTable';
export const HALL_RUNNER_DOODAD_ID = 'HallRunner';
export const WALL_BANNER_DOODAD_ID = 'WallBanner';

export function getDoodadDef(id: string): DoodadDef | undefined {
    return DOODAD_DEFS[id];
}
