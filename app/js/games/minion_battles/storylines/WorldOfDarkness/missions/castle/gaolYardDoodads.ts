/**
 * How the gaol yard is furnished (map doodads, pure decoration): a prison put up inside the king's own rooms.
 *
 * The middle of the floor stays clear, because the fight is read off it: only flat things lie there, and only the ones
 * that say where something will happen (grates, the rings where posts come up, the drain). Everything else is in the
 * wall or beside it.
 *
 * Things on the floor are not tied to it, so what the bars pass over still lies there behind them.
 */

import { DOODAD_DEFS, DOODAD_RUNS } from '../../../../game/doodads/doodadDefs';
import { doodadLine } from '../../../../game/doodads/doodadLine';
import { doodadRun, type DoodadRunEnds, type DoodadRunPieces } from '../../../../game/doodads/doodadRun';
import type { DoodadPlacement, DoodadRotation } from '../../../../game/managers/DoodadManager';
import { SEGMENT_SIZE } from './castleSpawnPresets';
import {
    GAOL_CELLS,
    GAOL_DESK_ALONG,
    GAOL_GATE_ALONG,
    GAOL_GATE_CELLS_WIDE,
    GAOL_YARD_AREA,
    GAOL_YARD_GRATES,
    GAOL_YARD_POST_CELLS,
    WALL_SIDES,
    wallCell,
    type WallSide,
} from './gaolYardLayout';

type Cell = { col: number; row: number };

const MIDDLE = SEGMENT_SIZE;

// --- Placing things on the wall ------------------------------------------------

/**
 * A piece drawn for a wall north of the yard, on any side: its left end at `along`, its back `out` cells into the wall
 * (see `wallCell`). `back` pushes the drawing further out by a fraction of a cell, clear of the bars' iron rail.
 */
function onWall(side: WallSide, defId: string, along: number, out: number, back = 0): DoodadPlacement {
    const { cols } = DOODAD_DEFS[defId]!;
    const a = wallCell(side, along, out);
    const b = wallCell(side, along + cols - 1, out);
    const away = wallCell(side, along, out + 1);
    const rotation = (WALL_SIDES.indexOf(side) * 90) as DoodadRotation;
    return {
        defId,
        col: Math.min(a.col, b.col),
        row: Math.min(a.row, b.row),
        ...(rotation !== 0 ? { rotation } : {}),
        ...(back !== 0 ? { offset: { cols: (away.col - a.col) * back, rows: (away.row - a.row) * back } } : {}),
    };
}

/** Long furniture along a side, from left to right as seen from the yard. */
function runOnWall(
    side: WallSide,
    pieces: DoodadRunPieces,
    from: number,
    to: number,
    { out = 0, back = 0, ends }: { out?: number; back?: number; ends?: DoodadRunEnds } = {},
): DoodadPlacement[] {
    return doodadRun(pieces, { col: from, row: 0 }, { col: to, row: 0 }, ends).map((p) => onWall(side, p.defId, p.col, out, back));
}

const onFloor = (defId: string, ...cells: readonly (readonly [col: number, row: number])[]): DoodadPlacement[] =>
    cells.map(([col, row]) => ({ defId, col, row, tiedToTerrain: false }));

// --- The rooms that were here ----------------------------------------------------

/** The king's carpet ran from door to door. The middle of it is long gone; both ends run out under the bars. */
function royalCarpet(): DoodadPlacement[] {
    const { row, rows } = GAOL_YARD_AREA;
    const col = MIDDLE - 1;
    return [
        ...doodadLine('HallRunner', { col, row: row - 2 }, { col, row: row + 1 }),
        ...doodadLine('HallRunner', { col, row: row + rows - 2 }, { col, row: row + rows }),
    ].map((p) => ({ ...p, tiedToTerrain: false }));
}

// --- The prison ------------------------------------------------------------------

/** Barred fronts, a straw bed behind each, and what the last ones in there left on the wall. */
function cells(): DoodadPlacement[] {
    return GAOL_CELLS.flatMap(({ side, from, to, bed }) => [
        onWall(side, 'StrawBed', bed, 1),
        // On the back wall, in the part of the cell the bed leaves free.
        onWall(side, 'WallShackles', bed === from ? bed + 2 : bed - 1, 1),
        ...runOnWall(side, DOODAD_RUNS.gaolCellBars, from, to),
    ]);
}

/** Brass pipes from the cells to one desk. The shift keeps them, and the desk, clear of the bars' iron rail. */
const PIPE_BACK = 0.33;

function listeningDesk(): DoodadPlacement[] {
    return [
        ...runOnWall('north', DOODAD_RUNS.listeningPipe, 1, GAOL_DESK_ALONG - 1, { back: PIPE_BACK, ends: { end: false } }),
        ...runOnWall('north', DOODAD_RUNS.listeningPipe, GAOL_DESK_ALONG + 2, GAOL_DESK_ALONG + 3, { back: PIPE_BACK, ends: { start: false } }),
        onWall('north', 'LedgerDesk', GAOL_DESK_ALONG, 0, PIPE_BACK),
    ];
}

function floorIron(): DoodadPlacement[] {
    return [
        { defId: 'YardDrain', col: MIDDLE - 1, row: MIDDLE - 1 },
        ...GAOL_YARD_POST_CELLS.map(({ col, row }: Cell) => ({ defId: 'ChainRing', col, row })),
        ...GAOL_YARD_GRATES.map(({ col, row, runs }) => ({
            defId: 'RatGrate',
            col,
            row,
            ...(runs === 'northSouth' ? { rotation: 90 as const } : {}),
        })),
    ];
}

/** Doodads of the Jailor's fight. */
export function gaolYardDoodads(): DoodadPlacement[] {
    return [
        ...royalCarpet(),
        ...floorIron(),
        ...cells(),
        ...listeningDesk(),
        onWall('south', 'GaolGate', GAOL_GATE_ALONG, 1),
        onWall('north', 'TallyScratches', 17, 0),
        onWall('east', 'TallyScratches', 6, 0),
        onWall('west', 'TallyScratches', 11, 0),
        onWall('east', 'WallBanner', 10, 0),
        onWall('west', 'WallBanner', 8, 0),
        onWall('south', 'CandleStand', GAOL_GATE_ALONG, 0, 0.2),
        onWall('south', 'CandleStand', GAOL_GATE_ALONG + GAOL_GATE_CELLS_WIDE - 1, 0, 0.2),
        onWall('south', 'YardLamp', GAOL_GATE_ALONG - 1, 0),
        onWall('south', 'YardLamp', GAOL_GATE_ALONG + GAOL_GATE_CELLS_WIDE, 0),
        onWall('north', 'YardLamp', 0, 0),
        onWall('north', 'YardLamp', 15, 0),
        ...onFloor('ClawMarks', [21, 13], [21, 30]),
        ...onFloor('LoosePages', [24, 12]),
    ];
}
