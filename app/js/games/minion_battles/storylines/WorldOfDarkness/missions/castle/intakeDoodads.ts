/**
 * How The Intake is furnished (map doodads, pure decoration): a garrison's bunkhouse, the square the prisoners were
 * counted in, and the hall with its holding pens. Gates are not doodads: the gate directors draw them
 * (`intakeLayout.ts`), and nothing here stands in a gate's cells.
 *
 * Only flat things lie on open floor, because units walk over them; the rest is in the walls.
 */

import { DOODAD_RUNS } from '../../../../game/doodads/doodadDefs';
import { doodadRun } from '../../../../game/doodads/doodadRun';
import type { DoodadPlacement, DoodadRotation } from '../../../../game/managers/DoodadManager';
import { INTAKE_PENS } from './intakeLayout';

/** `rotation` turns a piece drawn for a north wall: 90 for an east wall, 180 for a south wall, 270 for a west wall. */
function place(defId: string, col: number, row: number, rotation: DoodadRotation = 0): DoodadPlacement {
    return { defId, col, row, ...(rotation !== 0 ? { rotation } : {}) };
}

// --- The bunkhouse -----------------------------------------------------------------

/**
 * Made beds in two rows, heads to the walls, with the lane between them clear. The gaps are the two doorways, the way
 * in from the barracks lane and the places where the two husks stand.
 */
const NORTH_BED_COLUMNS = [24, 29, 31, 33, 35, 41] as const;
const SOUTH_BED_COLUMNS = [24, 26, 28, 30, 35, 41] as const;

function bunkhouse(): DoodadPlacement[] {
    return [
        // The art has its pillow at the west end: turned so that it lies against the wall.
        ...NORTH_BED_COLUMNS.map((col) => place('StrawBed', col, 13, 90)),
        ...SOUTH_BED_COLUMNS.map((col) => place('StrawBed', col, 17, 270)),
        // The keeper's lamp, and one at the far end.
        place('YardLamp', 32, 12),
        place('YardLamp', 37, 19, 180),
    ];
}

// --- The counting square -----------------------------------------------------------

/** Rings the slow ones were chained to, each on a stone block of its own (Brick in the room's terrain): solid, and cover. */
const STAKE_CELLS = [
    [27, 4],
    [38, 4],
    [27, 8],
    [38, 8],
    [32, 6],
] as const;

/** The rows a count stood in, facing the table on the north wall. */
const COUNT_ROWS = [3, 5, 7] as const;
const COUNT_COLUMNS = [29, 31, 33, 35] as const;

function countingSquare(): DoodadPlacement[] {
    return [
        place('CandleStand', 32, 0),
        place('LedgerDesk', 33, 0),
        place('CandleStand', 35, 0),
        ...COUNT_ROWS.flatMap((row, r) => COUNT_COLUMNS.map((col, c) => place((r + c) % 2 === 0 ? 'StandingMarksA' : 'StandingMarksB', col, row))),
        ...STAKE_CELLS.map(([col, row]) => place('ChainRing', col, row)),
        place('TallyScratches', 28, 0),
        place('TallyScratches', 38, 0),
        place('TallyScratches', 22, 5, 270),
        place('TallyScratches', 43, 6, 90),
        place('YardLamp', 23, 0),
        place('YardLamp', 42, 0),
        place('YardLamp', 23, 12, 180),
        place('YardLamp', 42, 12, 180),
    ];
}

// --- The intake hall ---------------------------------------------------------------

/** Straw on the floor, a bench along the back wall and irons beside it. */
function pens(): DoodadPlacement[] {
    return INTAKE_PENS.flatMap(({ side, floor }) => {
        const north = side === 'north';
        const wallRow = north ? floor.row - 1 : floor.row + floor.rows;
        const turn: DoodadRotation = north ? 0 : 180;
        return [
            place('PenStraw', floor.col, north ? floor.row : floor.row + 1, turn),
            place('PenStraw', floor.col + 2, north ? floor.row + 1 : floor.row, turn),
            place('WallBench', floor.col, wallRow, turn),
            place('WallShackles', floor.col + 3, wallRow, turn),
        ];
    });
}

/** The winch between the four pillars, and its chain running west to the portcullis. */
function winch(): DoodadPlacement[] {
    return [
        // No cap at the east end: the chain runs into the winch.
        ...doodadRun(DOODAD_RUNS.winchChain, { col: 1, row: 10 }, { col: 8, row: 10 }, { end: false }),
        place('PortcullisWinch', 9, 9),
    ];
}

function hallWalls(): DoodadPlacement[] {
    return [
        // Counted off by whoever leaned there, on the faces of the pillars that look into the middle.
        place('TallyScratches', 6, 7),
        place('TallyScratches', 14, 7),
        place('TallyScratches', 6, 13),
        place('TallyScratches', 14, 13),
        // Between the pens.
        place('YardLamp', 7, 3),
        place('YardLamp', 13, 3),
        place('YardLamp', 8, 18, 180),
        place('YardLamp', 14, 18, 180),
        // Beside the portcullis and beside the bars to the square.
        place('YardLamp', 1, 8, 270),
        place('YardLamp', 1, 12, 270),
        place('YardLamp', 20, 8, 90),
        place('YardLamp', 20, 12, 90),
    ];
}

/** Doodads of mission 1. */
export function intakeDoodads(): DoodadPlacement[] {
    return [
        ...bunkhouse(),
        ...countingSquare(),
        ...winch(),
        place('YardDrain', 10, 14),
        ...pens(),
        ...hallWalls(),
    ];
}
