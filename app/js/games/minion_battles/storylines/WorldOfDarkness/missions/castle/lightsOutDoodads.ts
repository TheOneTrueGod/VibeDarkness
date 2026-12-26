/**
 * How Lights Out is furnished (map doodads, pure decoration): nine cells that can be told apart, the king's carpet that
 * runs on under the yard's bars, the Listening Room, the keeper's office and the yard with the bell. The yard is the
 * yard of the Jailor's fight (`gaolYardDoodads.ts`), seen from the other side of the windows.
 *
 * Gates, lamps and the winch are not doodads. Only flat things lie on open floor, the bell (nobody but the Jailor gets
 * into the yard) and the listener's chair aside. Cells are mission-global (`lightsOutLayout.ts`).
 */

import { DOODAD_RUNS } from '../../../../game/doodads/doodadDefs';
import { doodadLine } from '../../../../game/doodads/doodadLine';
import { doodadRun } from '../../../../game/doodads/doodadRun';
import type { DoodadPlacement, DoodadRotation } from '../../../../game/managers/DoodadManager';
import { SEGMENT_SIZE } from './castleSpawnPresets';
import { GAOL_YARD_GRATES } from './gaolYardLayout';
import { LISTENING_CHAIR_CELL, LIGHTS_OUT_WINCH_CELL, YARD_BELL_CELL } from './lightsOutLayout';

/** `rotation` turns a piece drawn for a north wall: 90 for an east wall, 180 for a south wall, 270 for a west wall. */
function place(defId: string, col: number, row: number, rotation: DoodadRotation = 0): DoodadPlacement {
    return { defId, col, row, ...(rotation !== 0 ? { rotation } : {}) };
}

// --- The cells -----------------------------------------------------------------------

/**
 * Beds (heads to a wall) and straw, and one thing of whoever was in each. Lamps are at the middle of each cell's outer
 * wall; what hangs there keeps beside them.
 */
function cells(): DoodadPlacement[] {
    return [
        // West, first: a child was here.
        place('StrawBed', 1, 6),
        place('StrawBed', 1, 9),
        place('PenStraw', 3, 8),
        place('ChildsDrawing', 0, 8, 270),
        // West, second: somebody who counted.
        place('StrawBed', 1, 14),
        place('PenStraw', 2, 11),
        place('TallyScratches', 0, 13, 270),
        place('TallyScratches', 1, 15, 180),
        place('TallyScratches', 3, 15, 180),
        // South, first: the cook.
        place('StrawBed', 7, 19, 270),
        place('PenStraw', 9, 18),
        place('CooksApron', 7, 21, 180),
        // South, second: nobody's name.
        place('StrawBed', 15, 19, 270),
        place('PenStraw', 12, 20),
        place('NamePlate', 13, 21, 180),
        // South, third: two beds, and a sleeper by one.
        place('StrawBed', 17, 19, 270),
        place('StrawBed', 20, 19, 270),
        place('PenStraw', 18, 18),
        place('WallShackles', 17, 21, 180),
        place('WallShackles', 20, 21, 180),
        // South, fourth: a last meal.
        place('StrawBed', 23, 19, 270),
        place('PenStraw', 25, 20),
        place('TinBowl', 25, 19),
        place('TallyScratches', 25, 21, 180),
        // South, fifth: letters.
        place('StrawBed', 31, 19, 270),
        place('PenStraw', 28, 19),
        place('LoosePages', 29, 20),
        place('LoosePages', 28, 18),
        // East, second: two beds and a sleeper by one, and somebody who tried to dig.
        place('StrawBed', 41, 11, 180),
        place('StrawBed', 41, 14, 180),
        place('PenStraw', 39, 13),
        place('ClawMarks', 40, 12),
        place('WallShackles', 43, 11, 90),
        // East, first: boots by the bed.
        place('StrawBed', 41, 6, 180),
        place('PenStraw', 39, 9),
        place('PairOfBoots', 42, 7),
        place('WallShackles', 43, 9, 90),
    ];
}

// --- The corridor --------------------------------------------------------------------

/** The carpet comes out from under the yard's bars and crosses the corridor to the wall. */
function royalCarpet(): DoodadPlacement[] {
    const col = 21;
    return [
        ...doodadLine('HallRunner', { col, row: 8 }, { col, row: 9 }),
        ...doodadLine('HallRunner', { col, row: 12 }, { col, row: 16 }),
    ].map((p) => ({ ...p, tiedToTerrain: false }));
}

// --- The Listening Room --------------------------------------------------------------

/** A run of speaking pipe in a wall, nudged by `shift` of a row towards the floor. */
function wallPipe(from: number, to: number, row: number, shift: number): DoodadPlacement[] {
    return doodadRun(DOODAD_RUNS.listeningPipe, { col: from, row }, { col: to, row }).map((p) => ({ ...p, offset: { cols: 0, rows: shift } }));
}

/** Pipes along the walls and across the floor, all ending at the one chair. */
function listeningRoom(): DoodadPlacement[] {
    const { col, row } = LISTENING_CHAIR_CELL;
    return [
        ...wallPipe(37, 42, 17, 0.33),
        ...wallPipe(34, 42, 21, -0.33),
        // No caps at the chair's end: the pipes run into it.
        ...doodadRun(DOODAD_RUNS.listeningPipe, { col: 34, row }, { col: col - 2, row }, { end: false }),
        ...doodadRun(DOODAD_RUNS.listeningPipe, { col: col + 2, row }, { col: 42, row }, { start: false }),
        place('ListeningChair', col - 1, row - 1),
    ];
}

// --- The keeper's office -------------------------------------------------------------

/** The desk and its ledger, the keys, and the winch's chain going into the wall beside it. */
function office(): DoodadPlacement[] {
    return [
        place('LedgerDesk', 39, 0),
        place('KeyRack', 41, 0),
        place('KeyRack', 39, 5, 180),
        place('ToolRack', 41, 5, 180),
        place('WinchChainCapEnd', LIGHTS_OUT_WINCH_CELL.col + 2, LIGHTS_OUT_WINCH_CELL.row),
        place('LoosePages', 39, 4),
    ];
}

// --- The yard ------------------------------------------------------------------------

/** A short barred front in the yard's side or bottom wall, its straw bed one cell further in. */
function yardCells(): DoodadPlacement[] {
    /** Top rows of the two-cell fronts, clear of the windows and the lamps. */
    const rows = [0, 8];
    const sides = [
        { front: 11, bed: 10, turn: 270 as const },
        { front: 32, bed: 33, turn: 90 as const },
    ];
    return sides.flatMap(({ front, bed, turn }) =>
        rows.flatMap((row) => {
            // Seen from the yard the run goes from left to right: southwards on the east side, northwards on the west.
            const [first, last] = turn === 90 ? [row, row + 1] : [row + 1, row];
            return [
                // The lower one on the east side has a corridor lamp where its bed would be.
                ...(turn === 90 && row > 0 ? [] : [place('StrawBed', bed, row, turn)]),
                place('GaolCellBarsCapStart', front, first, turn),
                place('GaolCellBarsCapEnd', front, last, turn),
            ];
        }),
    );
}

/** The fight's rat grates that fall inside this room, which is its second row of rooms: one room further north. */
function yardGrates(): DoodadPlacement[] {
    return GAOL_YARD_GRATES.filter(({ row }) => row >= SEGMENT_SIZE).map(({ col, row, runs }) =>
        place('RatGrate', col, row - SEGMENT_SIZE, runs === 'northSouth' ? 90 : 0),
    );
}

/**
 * What the fight's yard has that can be seen from here: the cells, the grates the rats come out of, the drain, the
 * king's banners, the candles by the gate, scratches and claws. And the bell.
 */
function yard(): DoodadPlacement[] {
    return [
        place('YardDrain', 21, 0),
        ...yardGrates(),
        place('ClawMarks', 17, 8),
        place('LoosePages', 26, 1),
        ...yardCells(),
        place('WallBanner', 11, 3, 270),
        place('WallBanner', 32, 3, 90),
        place('TallyScratches', 10, 10, 180),
        place('CandleStand', 19, 10, 180),
        place('CandleStand', 24, 10, 180),
        place('YardBell', YARD_BELL_CELL.col, YARD_BELL_CELL.row),
    ];
}

/** Doodads of mission 3. */
export function lightsOutDoodads(): DoodadPlacement[] {
    return [...yard(), ...royalCarpet(), ...cells(), ...listeningRoom(), ...office()];
}
