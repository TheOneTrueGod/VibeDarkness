/**
 * How the king's own rooms are furnished (map doodads, pure decoration): the throne room (61_44), the great hall
 * (61_46), which The Crossroads and The Last Light share, and the chapel (62_46 nave, 63_46 altar room), which The
 * Chapel Wing and The Last Light share.
 *
 * Cells here are room-local; each function takes the mission-global cell of its rooms' top-left corners.
 *
 * `keepClear` (mission-global cells) is for what a mission puts where furniture would stand: tables, pews, banners and
 * candle stands leave those cells out, and a run that is cut short is capped again. Flat things (the carpets and the
 * rose inlay) are laid regardless.
 */

import { doodadLine } from '../../../../game/doodads/doodadLine';
import { doodadRun, type DoodadRunPieces } from '../../../../game/doodads/doodadRun';
import {
    ALTAR_DOODAD_ID,
    CANDLE_STAND_DOODAD_ID,
    CHAPEL_EMBLEM_DOODAD_ID,
    DOODAD_RUNS,
    HALL_RUNNER_DOODAD_ID,
    WALL_BANNER_DOODAD_ID,
} from '../../../../game/doodads/doodadDefs';
import { pewDoodads } from '../../../../game/doodads/pew';
import type { DoodadPlacement } from '../../../../game/managers/DoodadManager';
import { TerrainType } from '../../../../terrain/TerrainType';
import type { MissionTerrainOverride } from '../../../BaseMissionDef';
import { SEGMENT_SIZE } from './castleSpawnPresets';

type Cell = { col: number; row: number };

const shifted = (origin: Cell, col: number, row: number): Cell => ({ col: origin.col + col, row: origin.row + row });
const isAmong = (cells: readonly Cell[]) => {
    const keys = new Set(cells.map((c) => `${c.col},${c.row}`));
    return (cell: Cell): boolean => keys.has(`${cell.col},${cell.row}`);
};

/** The unbroken stretches of a straight line of cells (running east or south) once the cleared ones are taken out. */
function stretches(from: Cell, to: Cell, isCleared: (cell: Cell) => boolean): Cell[][] {
    const found: Cell[][] = [[]];
    for (let col = from.col; col <= to.col; col++) {
        for (let row = from.row; row <= to.row; row++) {
            if (isCleared({ col, row })) found.push([]);
            else found[found.length - 1]!.push({ col, row });
        }
    }
    return found.filter((stretch) => stretch.length > 0);
}

// --- The throne room ---------------------------------------------------------------

/** Room-local cells of the slim pillars either side of the aisle, north to south. */
export const THRONE_ROOM_PILLARS: readonly Cell[] = [7, 11, 15].flatMap((row) => [{ col: 7, row }, { col: 14, row }]);

/** The throne room's furnishings. The throne and the pillars stand on the segment's Brick. */
export function throneRoomDoodads(origin: Cell): DoodadPlacement[] {
    const place = (defId: string, col: number, row: number, rotation?: DoodadPlacement['rotation']): DoodadPlacement => ({
        defId,
        ...shifted(origin, col, row),
        ...(rotation !== undefined ? { rotation } : {}),
    });
    const sideWalls = (defId: string, rows: readonly number[]): DoodadPlacement[] =>
        rows.flatMap((row) => [place(defId, 0, row, 270), place(defId, 21, row, 90)]);
    return [
        place('CourtFloor', 1, 1),
        // The hidden door behind the throne, and the south door.
        ...([[10, 0], [10, 21], [11, 21]] as const).map(([col, row]) => place('CourtThreshold', col, row)),
        place('Dais', 7, 1),
        place('CourtRing', 8, 10),
        // From the throne down the aisle to the south door.
        ...doodadLine(HALL_RUNNER_DOODAD_ID, shifted(origin, 10, 4), shifted(origin, 10, 20)),
        place('DarkThrone', 9, 1),
        ...THRONE_ROOM_PILLARS.map(({ col, row }) => place('PillarTop', col, row)),
        // The kings before him look on, with his colours between them.
        ...[3, 18].map((col) => place('WallStatue', col, 0)),
        ...[1, 5, 16, 20].map((col) => place(WALL_BANNER_DOODAD_ID, col, 0)),
        ...sideWalls('WallStatue', [5, 9, 13]),
        ...sideWalls(WALL_BANNER_DOODAD_ID, [3, 7, 11, 15]),
        ...[6, 15].map((col) => place(WALL_BANNER_DOODAD_ID, col, 21)),
    ];
}

// --- The great hall ----------------------------------------------------------------

/** The great hall's long tables and the split high table, on the segment's Brick table runs. */
function greatHallTables(origin: Cell, keepClear: readonly Cell[]): DoodadPlacement[] {
    const isCleared = isAmong(keepClear);
    const at = (col: number, row: number): Cell => shifted(origin, col, row);
    // A single cell left over is dropped: a run needs one for each of its caps.
    const table = (pieces: DoodadRunPieces, from: Cell, to: Cell) =>
        stretches(at(from.col, from.row), at(to.col, to.row), isCleared)
            .filter((stretch) => stretch.length > 1)
            .flatMap((stretch) => doodadRun(pieces, stretch[0]!, stretch[stretch.length - 1]!));
    return [
        ...[4, 7, 14, 17].flatMap((col) => [
            ...table(DOODAD_RUNS.feastTable, { col, row: 4 }, { col, row: 9 }),
            ...table(DOODAD_RUNS.feastTable, { col, row: 12 }, { col, row: 17 }),
        ]),
        // The split high table at the north end.
        ...table(DOODAD_RUNS.highTable, { col: 6, row: 2 }, { col: 8, row: 2 }),
        ...table(DOODAD_RUNS.highTable, { col: 13, row: 2 }, { col: 15, row: 2 }),
    ];
}

/**
 * The great hall's tables as stone instead of Brick, so they can be broken: terrain overrides for a mission. The
 * cells of `keepClear` stay Brick: pass those of its crystals, so none is left without its wall.
 */
export function greatHallStoneTables(origin: Cell, keepClear: readonly Cell[] = []): MissionTerrainOverride[] {
    return greatHallTables(origin, keepClear).map(({ col, row }) => ({ col, row, terrain: TerrainType.Rock }));
}

/**
 * The north half of the chapel's outer wall, corner to corner: from the west door to the transept's north door, and from
 * there round the chancel to the altar's brick. Cols run on from the nave into the altar room. The south half mirrors it.
 */
const CHAPEL_WALL_RUNS: readonly (readonly Cell[])[] = [
    [{ col: 6, row: 8 }, { col: 6, row: 5 }, { col: 26, row: 5 }, { col: 26, row: 3 }, { col: 28, row: 3 }],
    [{ col: 31, row: 3 }, { col: 34, row: 3 }, { col: 34, row: 6 }, { col: 40, row: 6 }, { col: 40, row: 8 }],
];

/**
 * The chapel's outer walls as Brick instead of stone: terrain overrides for a mission where stone breaks but nobody
 * should get out through the walls. Pews and headstones stay stone, and the doors stay open.
 */
export function chapelBrickWalls(nave: Cell, altarRoom: Cell): MissionTerrainOverride[] {
    const walls = new Map<string, MissionTerrainOverride>();
    for (const run of CHAPEL_WALL_RUNS) {
        run.slice(1).forEach((to, i) => {
            const from = run[i]!;
            const steps = Math.abs(to.col - from.col) + Math.abs(to.row - from.row);
            for (let step = 0; step <= steps; step++) {
                const col = from.col + Math.sign(to.col - from.col) * step;
                const north = from.row + Math.sign(to.row - from.row) * step;
                for (const row of [north, 2 * CHAPEL_AXIS_ROW - north]) {
                    const cell = col < SEGMENT_SIZE ? shifted(nave, col, row) : shifted(altarRoom, col - SEGMENT_SIZE, row);
                    walls.set(`${cell.col},${cell.row}`, { ...cell, terrain: TerrainType.Brick });
                }
            }
        });
    }
    return [...walls.values()];
}

/** The great hall's furnishings. */
export function greatHallDoodads(origin: Cell, keepClear: readonly Cell[] = []): DoodadPlacement[] {
    const isCleared = isAmong(keepClear);
    const at = (col: number, row: number): Cell => shifted(origin, col, row);
    const banners = (cols: readonly number[], row: number): DoodadPlacement[] =>
        cols
            .map((col) => at(col, row))
            .filter((cell) => !isCleared(cell))
            .map((cell) => ({ defId: WALL_BANNER_DOODAD_ID, ...cell }));
    return [
        // The carpet runner up the aisle, from the south door to the high table.
        ...doodadLine(HALL_RUNNER_DOODAD_ID, at(10, 3), at(10, 20)),
        ...greatHallTables(origin, keepClear),
        // Banners along the north and south walls.
        ...banners([2, 5, 16, 19], 0),
        ...banners([3, 6, 15, 18], 21),
    ];
}

// --- The chapel --------------------------------------------------------------------

/** The chapel's centre line: the aisle's middle row, which everything in the chapel mirrors across. */
export const CHAPEL_AXIS_ROW = 10;

/** Pew columns, in the nave and in the altar room, each 3 tiles deep either side of the aisle. */
const NAVE_PEW_COLS = [9, 11, 13, 15, 17, 19];
const ALTAR_ROOM_PEW_COLS = [1, 3];
/** The two pews of a column: each backs onto the chapel wall and is capped at its end facing the aisle. */
const PEW_SPANS = [
    { firstRow: 6, lastRow: 8, aisleEnd: 'south' },
    { firstRow: 12, lastRow: 14, aisleEnd: 'north' },
] as const;

const pewCols = (nave: Cell, altarRoom: Cell): number[] => [
    ...NAVE_PEW_COLS.map((col) => nave.col + col),
    ...ALTAR_ROOM_PEW_COLS.map((col) => altarRoom.col + col),
];

/** Every cell a pew stands on (mission-global). */
export function chapelPewCells(nave: Cell, altarRoom: Cell): Cell[] {
    return pewCols(nave, altarRoom).flatMap((col) =>
        PEW_SPANS.flatMap(({ firstRow, lastRow }) =>
            Array.from({ length: lastRow - firstRow + 1 }, (_, i) => ({ col, row: nave.row + firstRow + i })),
        ),
    );
}

/** Altar-room cells: the four corners of the chapel's cross, a candle stand on each. */
export const CHAPEL_CROSS_CORNERS: readonly Cell[] = [6, 9].flatMap((col) =>
    [CHAPEL_AXIS_ROW - 2, CHAPEL_AXIS_ROW + 2].map((row) => ({ col, row })),
);
/** Altar-room cells of the candle stands either side of the dais. */
const DAIS_CANDLE_STANDS: readonly Cell[] = [
    { col: 14, row: CHAPEL_AXIS_ROW - 3 },
    { col: 14, row: CHAPEL_AXIS_ROW + 3 },
];
/** Altar-room cell: the top-left of the 3x3 Brick altar block. */
export const CHAPEL_ALTAR_BLOCK: Cell = { col: 16, row: CHAPEL_AXIS_ROW - 1 };
/** Altar-room cell: the centre of the cross, the rose inlay's top-left (2x2, shifted half a row onto the aisle's middle). */
export const CHAPEL_CROSS_MIDDLE: Cell = { col: 7, row: CHAPEL_AXIS_ROW - 1 };

/** Aisle carpet: from inside the west door (nave col) to the foot of the dais (altar-room col), round the inlay. */
const AISLE_FIRST_NAVE_COL = 7;
const AISLE_LAST_ALTAR_ROOM_COL = 13;
/** Worn through: columns counted from the nave's west edge, on into the altar room. */
const AISLE_CARPET_GAPS: readonly number[] = [8, 12, 13, 18, 24, 33];
/** Transept carpet rows, at the cross centre's column; the gaps are worn through. */
const TRANSEPT_ROWS = [4, 5, 6, 7, 8, 12, 13, 14, 15, 16];
const TRANSEPT_CARPET_GAPS: readonly number[] = [6, 13, 16];
/** Dais carpet: a 2-wide strip across the dais before the altar (altar-room col). */
const DAIS_COL = 14;
const DAIS_ROWS = [8, 9, 10, 11, 12];
const DAIS_CARPET_GAPS: readonly number[] = [12];

/** The chapel's furnishings: pews, the altar, the worn carpets, the rose inlay and the candle stands. */
export function chapelDoodads(nave: Cell, altarRoom: Cell, keepClear: readonly Cell[] = []): DoodadPlacement[] {
    const isCleared = isAmong(keepClear);
    const inAltarRoom = (cell: Cell): Cell => shifted(altarRoom, cell.col, cell.row);
    const centre = inAltarRoom(CHAPEL_CROSS_MIDDLE);

    const pews = pewCols(nave, altarRoom).flatMap((col) =>
        PEW_SPANS.flatMap(({ firstRow, lastRow, aisleEnd }) => {
            const first = nave.row + firstRow;
            const last = nave.row + lastRow;
            return stretches({ col, row: first }, { col, row: last }, isCleared).flatMap((stretch) => {
                const top = stretch[0]!.row;
                const bottom = stretch[stretch.length - 1]!.row;
                // Capped facing the aisle, and wherever the pew is cut short.
                return pewDoodads(col, top, bottom, {
                    north: aisleEnd === 'north' || top > first,
                    south: aisleEnd === 'south' || bottom < last,
                });
            });
        }),
    );

    const inlayCols = new Set([centre.col, centre.col + 1]);
    const aisle: DoodadPlacement[] = [];
    for (let col = nave.col + AISLE_FIRST_NAVE_COL; col <= altarRoom.col + AISLE_LAST_ALTAR_ROOM_COL; col++) {
        if (inlayCols.has(col) || AISLE_CARPET_GAPS.includes(col - nave.col)) continue;
        // Turned to run along the aisle (1 col x 2 rows), shifted half a row to sit centred on the middle row.
        aisle.push({
            defId: HALL_RUNNER_DOODAD_ID,
            col,
            row: nave.row + CHAPEL_AXIS_ROW - 1,
            rotation: 90,
            offset: { cols: 0, rows: 0.5 },
        });
    }
    const transept = TRANSEPT_ROWS.filter((row) => !TRANSEPT_CARPET_GAPS.includes(row)).map((row) => ({
        defId: HALL_RUNNER_DOODAD_ID,
        col: centre.col,
        row: altarRoom.row + row,
    }));
    const dais = DAIS_ROWS.filter((row) => !DAIS_CARPET_GAPS.includes(row)).map((row) => ({
        defId: HALL_RUNNER_DOODAD_ID,
        ...inAltarRoom({ col: DAIS_COL, row }),
    }));
    const candleStands = [...CHAPEL_CROSS_CORNERS, ...DAIS_CANDLE_STANDS]
        .map(inAltarRoom)
        .filter((cell) => !isCleared(cell))
        .map((cell) => ({ defId: CANDLE_STAND_DOODAD_ID, ...cell }));
    return [
        ...pews,
        { defId: ALTAR_DOODAD_ID, ...inAltarRoom(CHAPEL_ALTAR_BLOCK) },
        ...aisle,
        ...transept,
        ...dais,
        { defId: CHAPEL_EMBLEM_DOODAD_ID, ...centre, offset: { cols: 0, rows: 0.5 } },
        ...candleStands,
    ];
}
