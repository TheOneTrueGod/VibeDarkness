/**
 * The gaol yard, where the Jailor is fought (`028_royal_bedchamber`): the walled yard in the middle of the cell block
 * (59-60 x 44-45) that was made out of the king's own four rooms. A square of floor on the corner where the rooms
 * meet, walled in brick, with cells, a gate and a desk let into the wall.
 *
 * The rooms as painted already have this yard and its corridor of cells. The fight lays its own floor, wall and
 * recesses over them; beyond the wall the rooms keep their walls and their open floor is sealed.
 *
 * All cells are mission-global: the rooms load as a 2x2 block of 44 x 44 cells. The fight's own numbers (how big the
 * yard is, how it closes, what its walls shoot) come from `card_defs/19_enemy_jailor/jailorConstants.ts`.
 *
 * The bars close in ring by ring, so whatever the fight needs (grates, posts, the drain) also has to be found near
 * the middle.
 */

import {
    JAILOR_BELL_VARIABLE,
    JAILOR_BIG_ATTACK_IDS,
    JAILOR_CHARACTER_ID,
    JAILOR_FIRE_DIRECTOR_ID,
    JAILOR_IRON,
    JAILOR_LOCKDOWN_AT,
    JAILOR_POST_OFFSETS,
    JAILOR_RAT_PACKS,
    JAILOR_SLOW_BLUE,
    JAILOR_SLOW_DIRECTOR_ID,
    JAILOR_TALLY,
    JAILOR_TALLY_VARIABLE,
    JAILOR_YARD_AREA_ID,
    SERVING_TIME,
    SERVING_TIME_SLOW_ID,
    YARD_ARROW,
    YARD_ARROW_ID,
    YARD_CLOSE_SECONDS,
    YARD_COMPANY,
    YARD_EXTRA_HERO_RATE,
    YARD_FIRE_HEAT,
    YARD_LOB,
    YARD_LOB_ID,
    YARD_SECTIONS,
    YARD_STEPS,
    YARD_TILES,
} from '../../../../card_defs/19_enemy_jailor/jailorConstants';
import type { DirectorConfig } from '../../../../game/directors/directorConfig';
import { TerrainType } from '../../../../terrain/TerrainType';
import type { MissionTerrainOverride } from '../../../BaseMissionDef';
import { SEGMENT_59_44_CELL_BLOCK_NORTHWEST } from '../../MapSegments/castle/59_44_cell_block_northwest';
import { SEGMENT_59_45_CELL_BLOCK_SOUTHWEST } from '../../MapSegments/castle/59_45_cell_block_southwest';
import { SEGMENT_60_44_CELL_BLOCK_NORTHEAST } from '../../MapSegments/castle/60_44_cell_block_northeast';
import { SEGMENT_60_45_CELL_BLOCK_SOUTHEAST } from '../../MapSegments/castle/60_45_cell_block_southeast';
import { SEGMENT_SIZE } from './castleSpawnPresets';

type Cell = { col: number; row: number };

export const GAOL_YARD_ROOMS: readonly string[] = [
    SEGMENT_59_44_CELL_BLOCK_NORTHWEST.id,
    SEGMENT_60_44_CELL_BLOCK_NORTHEAST.id,
    SEGMENT_59_45_CELL_BLOCK_SOUTHWEST.id,
    SEGMENT_60_45_CELL_BLOCK_SOUTHEAST.id,
];

const BLOCK_SIZE = SEGMENT_SIZE * 2;
/** The yard's middle is the corner between this cell and the one up and to the left of it. */
const MIDDLE = SEGMENT_SIZE;

/** The floor the fight starts on. */
export const GAOL_YARD_AREA: Readonly<{ col: number; row: number; cols: number; rows: number }> = {
    col: MIDDLE - YARD_TILES / 2,
    row: MIDDLE - YARD_TILES / 2,
    cols: YARD_TILES,
    rows: YARD_TILES,
};

/** Whole tiles in from the starting floor, on every side, when the yard is `tilesAcross` wide. */
const insetFor = (tilesAcross: number): number => (YARD_TILES - tilesAcross) / 2;

// ---------------------------------------------------------------------------
// Where things are
// ---------------------------------------------------------------------------

/** The Jailor waits in the upper half, on the line through the middle (between two cells). */
export const JAILOR_START_CELL: Readonly<Cell> = { col: MIDDLE - 0.5, row: MIDDLE - 6 };
/** The party comes in at the bottom, through the gate that shuts behind it. */
export const GAOL_YARD_ENTRY_CELL: Readonly<Cell> = { col: MIDDLE, row: MIDDLE + 7 };

/** Where the four posts come up in the last phase. */
export const GAOL_YARD_POST_CELLS: readonly Cell[] = JAILOR_POST_OFFSETS.map(({ col, row }) => ({
    col: MIDDLE + col,
    row: MIDDLE + row,
}));

/** How far in the bars stand (tiles) each time he opens the grates: the rats come out right beside them. */
const GRATE_INSETS: readonly number[] = JAILOR_RAT_PACKS.map((pack) =>
    insetFor(Math.min(YARD_TILES, ...YARD_STEPS.filter((s) => s.healthBelow >= pack.healthBelow).map((s) => s.tilesAcross))),
);

/** The rat grates, two cells long: the middle of each side of the yard at every size it has when rats come. */
export const GAOL_YARD_GRATES: readonly (Cell & { runs: 'eastWest' | 'northSouth' })[] = GRATE_INSETS.flatMap((inset) => {
    const near = GAOL_YARD_AREA.col + inset;
    const far = GAOL_YARD_AREA.col + YARD_TILES - 1 - inset;
    return [
        { col: MIDDLE - 1, row: near, runs: 'eastWest' as const },
        { col: far, row: MIDDLE - 1, runs: 'northSouth' as const },
        { col: MIDDLE - 1, row: far, runs: 'eastWest' as const },
        { col: near, row: MIDDLE - 1, runs: 'northSouth' as const },
    ];
});

// ---------------------------------------------------------------------------
// The wall round the yard
// ---------------------------------------------------------------------------

/** Clockwise, as the art of a wall piece is turned: 0 for a wall north of the yard (`gaolYardDoodads.ts`). */
export const WALL_SIDES = ['north', 'east', 'south', 'west'] as const;
export type WallSide = (typeof WALL_SIDES)[number];

/**
 * A cell of the wall as seen from inside the yard, looking at that side: `along` counts from its left end, `out` away
 * from the yard (0 is the row that touches the floor).
 */
export function wallCell(side: WallSide, along: number, out: number): Cell {
    const { col, row, cols, rows } = GAOL_YARD_AREA;
    switch (side) {
        case 'north':
            return { col: col + along, row: row - 1 - out };
        case 'east':
            return { col: col + cols + out, row: row + along };
        case 'south':
            return { col: col + cols - 1 - along, row: row + rows + out };
        case 'west':
            return { col: col - 1 - out, row: row + rows - 1 - along };
    }
}

/** A cell for a prisoner, let into the wall: its barred front from `from` to `to`, a bed behind it starting at `bed`. */
export interface GaolCell {
    side: WallSide;
    from: number;
    to: number;
    bed: number;
}

export const GAOL_CELLS: readonly GaolCell[] = [
    { side: 'east', from: 1, to: 4, bed: 1 },
    { side: 'east', from: 12, to: 16, bed: 15 },
    { side: 'south', from: 1, to: 5, bed: 2 },
    { side: 'south', from: 14, to: 17, bed: 14 },
    { side: 'west', from: 2, to: 6, bed: 5 },
    { side: 'west', from: 14, to: 17, bed: 14 },
];

/** Middle two cells of a side. */
const SIDE_MIDDLE = YARD_TILES / 2 - 1;
/** The gaoler's desk stands in a niche two cells wide and deep in the north wall. */
export const GAOL_DESK_ALONG = SIDE_MIDDLE;
/** The gate, four cells wide, stands at the back of a short passage in the south wall. */
export const GAOL_GATE_ALONG = SIDE_MIDDLE - 1;
export const GAOL_GATE_CELLS_WIDE = 4;

const between = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Holes in the wall. They are sealed floor, not brick: nothing walks or is pushed into them, and sight reaches the back
 * of them. Light stops at them as at any sealed floor, so only their front tile is lit.
 */
const RECESSES: readonly Cell[] = [
    ...GAOL_CELLS.flatMap(({ side, from, to, bed }) => [
        ...between(from, to).map((along) => wallCell(side, along, 0)),
        ...between(bed, bed + 1).map((along) => wallCell(side, along, 1)),
    ]),
    ...[0, 1].flatMap((out) => between(GAOL_DESK_ALONG, GAOL_DESK_ALONG + 1).map((along) => wallCell('north', along, out))),
    ...between(GAOL_GATE_ALONG, GAOL_GATE_ALONG + GAOL_GATE_CELLS_WIDE - 1).map((along) => wallCell('south', along, 0)),
];

// ---------------------------------------------------------------------------
// The floor
// ---------------------------------------------------------------------------

/**
 * The yard's floor, one letter a tile: `s` the flagstones of the king's old rooms, `.` earth. The prisoners' rounds
 * have worn the middle down to earth; the slabs left in it are a cross, where the walls between the rooms stood.
 *
 * Flagstones (gravel) slow heroes a little, so they lie where little running is done: along the walls, in the part
 * the bars take first.
 */
const FLOOR: readonly string[] = [
    'ssssssssssssssssssss',
    'ssssssssssssssssssss',
    'ssss.....ss.....ssss',
    'sss......ss.......ss',
    'ss.......ss.......ss',
    'ss....s..ss.......ss',
    'ss....s..ss.......ss',
    'ss................ss',
    'sss...............ss',
    'ssssss........ssssss',
    'ssssss........ssssss',
    'ss...............sss',
    'ss................ss',
    'ss.......ss.......ss',
    'ss.......ss..ss...ss',
    'ss.......ss.......ss',
    'ss.......ss......sss',
    'ssss.....ss.....ssss',
    'ssssssssssssssssssss',
    'ssssssssssssssssssss',
];
const FLOOR_TERRAIN: Readonly<Record<string, TerrainType>> = { s: TerrainType.Gravel, '.': TerrainType.Dirt };

/** How thick the wall round the yard is. Behind a hole in it there is always one more tile of wall. */
const WALL_TILES = 2;

/** The rooms' own terrain by block quadrant: `[row][col]`. */
const ROOM_TERRAIN: readonly (readonly (readonly TerrainType[])[])[][] = [
    [SEGMENT_59_44_CELL_BLOCK_NORTHWEST.terrain, SEGMENT_60_44_CELL_BLOCK_NORTHEAST.terrain],
    [SEGMENT_59_45_CELL_BLOCK_SOUTHWEST.terrain, SEGMENT_60_45_CELL_BLOCK_SOUTHEAST.terrain],
];
const WALL_TERRAIN: ReadonlySet<TerrainType> = new Set([TerrainType.Rock, TerrainType.Brick, TerrainType.Impassable]);

function roomTerrainAt(col: number, row: number): TerrainType {
    const room = ROOM_TERRAIN[Math.floor(row / SEGMENT_SIZE)]![Math.floor(col / SEGMENT_SIZE)]!;
    return room[row % SEGMENT_SIZE]![col % SEGMENT_SIZE]!;
}

/** Tiles from a cell to the yard's floor (0 on it), counting diagonals as one. */
function tilesOutside({ col, row }: Cell): number {
    const { col: left, row: top, cols, rows } = GAOL_YARD_AREA;
    return Math.max(0, left - col, col - (left + cols - 1), top - row, row - (top + rows - 1));
}

function yardTerrainAt(cell: Cell): TerrainType {
    const outside = tilesOutside(cell);
    if (outside === 0) {
        const letter = FLOOR[cell.row - GAOL_YARD_AREA.row]?.[cell.col - GAOL_YARD_AREA.col] ?? 's';
        return FLOOR_TERRAIN[letter]!;
    }
    const touches = (r: Cell, tiles: number) => Math.max(Math.abs(r.col - cell.col), Math.abs(r.row - cell.row)) <= tiles;
    if (RECESSES.some((r) => touches(r, 0))) return TerrainType.SealedFloor;
    if (outside <= WALL_TILES || RECESSES.some((r) => touches(r, 1))) return TerrainType.Brick;
    const own = roomTerrainAt(cell.col, cell.row);
    return WALL_TERRAIN.has(own) ? own : TerrainType.SealedFloor;
}

/** The terrain overrides of the fight: the yard and its wall, and sealed floor in what is left of the rooms. */
export function gaolYardTerrain(): MissionTerrainOverride[] {
    return Array.from({ length: BLOCK_SIZE * BLOCK_SIZE }, (_, i) => {
        const cell = { col: i % BLOCK_SIZE, row: Math.floor(i / BLOCK_SIZE) };
        return { ...cell, terrain: yardTerrainAt(cell) };
    }).filter(({ col, row, terrain }) => terrain !== roomTerrainAt(col, row));
}

// ---------------------------------------------------------------------------
// What the yard does
// ---------------------------------------------------------------------------

/**
 * Every lamp gives its full light half a yard far, so the whole floor is evenly lit at the start; later they only come
 * closer. Bright, but below sunlight, which would do more than light the place.
 */
const LAMPS = { lightAmount: 14, radiusTiles: YARD_TILES / 2, color: JAILOR_IRON } as const;

/** The bars that close in, the walls that shoot, and the third of the floor where time is slow. In this order. */
export function gaolYardDirectors(): DirectorConfig[] {
    return [
        {
            type: 'closingArea',
            id: JAILOR_YARD_AREA_ID,
            area: { ...GAOL_YARD_AREA },
            ownerCharacterId: JAILOR_CHARACTER_ID,
            steps: YARD_STEPS.map(({ healthBelow, tilesAcross }) => ({ healthBelow, insetTiles: insetFor(tilesAcross) })),
            closeSeconds: YARD_CLOSE_SECONDS,
            sealTerrain: TerrainType.SealedFloor,
            lamps: { ...LAMPS },
        },
        // After the bars, so it sees where they are this tick.
        {
            type: 'arenaFire',
            id: JAILOR_FIRE_DIRECTOR_ID,
            areaId: JAILOR_YARD_AREA_ID,
            ownerCharacterId: JAILOR_CHARACTER_ID,
            heatStages: YARD_FIRE_HEAT,
            extraHeroRate: YARD_EXTRA_HERO_RATE,
            arrow: { abilityId: YARD_ARROW_ID, ...YARD_ARROW },
            lob: { abilityId: YARD_LOB_ID, ...YARD_LOB },
            company: { abilityIds: JAILOR_BIG_ATTACK_IDS, ...YARD_COMPANY },
            tally: { variable: JAILOR_TALLY_VARIABLE, ...JAILOR_TALLY },
        },
        {
            type: 'slowSection',
            id: JAILOR_SLOW_DIRECTOR_ID,
            areaId: JAILOR_YARD_AREA_ID,
            ownerCharacterId: JAILOR_CHARACTER_ID,
            sections: YARD_SECTIONS,
            fromHealthBelow: JAILOR_LOCKDOWN_AT,
            cueVariable: JAILOR_BELL_VARIABLE,
            ...SERVING_TIME,
            slowSourceId: SERVING_TIME_SLOW_ID,
            color: JAILOR_SLOW_BLUE,
        },
    ];
}
