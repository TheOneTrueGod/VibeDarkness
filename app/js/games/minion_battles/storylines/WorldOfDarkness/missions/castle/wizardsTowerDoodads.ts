/**
 * How The Wizard's Tower's four rooms are furnished (map doodads, pure decoration), one list per half.
 * All cells are mission-global, like `wizardsTowerLayout.ts`.
 *
 * Doodads never block, so what looks solid (shelves, desks, benches, posts) stands on the rooms' own Brick, and
 * open floor gets flat things only (inlays, rugs, papers, scorch marks). Keep loose clutter off seals, braces,
 * runes and the crystals' squares: those have to be read at a glance.
 */

import { DOODAD_RUNS } from '../../../../game/doodads/doodadDefs';
import { doodadLine } from '../../../../game/doodads/doodadLine';
import { doodadRun, type DoodadRunEnds, type DoodadRunPieces } from '../../../../game/doodads/doodadRun';
import type { DoodadPlacement } from '../../../../game/managers/DoodadManager';
import { SEGMENT_SIZE } from './castleSpawnPresets';
import { WT_BINDING_SEAL_CELL, WT_LAB_SEAL_CELL, WT_STUDY_SEAL_CELL, type WizardsTowerHalf } from './wizardsTowerLayout';

type Cell = { col: number; row: number };

const at = (defId: string, ...cells: readonly (readonly [col: number, row: number])[]): DoodadPlacement[] =>
    cells.map(([col, row]) => ({ defId, col, row }));

/** An odd-sized doodad with its middle cell on `cell`. */
const centredOn = (defId: string, cell: Cell, size: number): DoodadPlacement => ({
    defId,
    col: cell.col - (size - 1) / 2,
    row: cell.row - (size - 1) / 2,
});

/** A pipe: bare pieces along a row, or turned to run down a column. */
const pipeAlongRow = (row: number, fromCol: number, toCol: number): DoodadPlacement[] =>
    doodadLine('CopperPipe', { col: fromCol, row }, { col: toCol, row });
const pipeDownColumn = (col: number, fromRow: number, toRow: number): DoodadPlacement[] =>
    doodadLine('CopperPipe', { col, row: fromRow }, { col, row: toRow }, 1, 90);

/** Long furniture along a row or down a column, capped at both ends unless `ends` leaves one open. */
const alongRow = (pieces: DoodadRunPieces, row: number, fromCol: number, toCol: number, ends?: DoodadRunEnds): DoodadPlacement[] =>
    doodadRun(pieces, { col: fromCol, row }, { col: toCol, row }, ends);
const downColumn = (pieces: DoodadRunPieces, col: number, fromRow: number, toRow: number, ends?: DoodadRunEnds): DoodadPlacement[] =>
    doodadRun(pieces, { col, row: fromRow }, { col, row: toRow }, ends);

const GREAT_CIRCLE_CELLS = 14;
/** Candles outside the great circle's rim in its south-east quarter (cells from the centre), two either side of the ley line. */
const RIM_CANDLES: readonly Cell[] = [
    { col: 4, row: 6 },
    { col: 6, row: 4 },
];

/** The great circle itself, which every tower mission shares. */
function greatCircleInlay(): DoodadPlacement {
    const corner = SEGMENT_SIZE - GREAT_CIRCLE_CELLS / 2;
    return { defId: 'GreatCircle', col: corner, row: corner };
}

/** The candles round one half of the great circle. */
function rimCandles(half: WizardsTowerHalf): DoodadPlacement[] {
    const col = (c: number) => (half === 'east' ? SEGMENT_SIZE + c : SEGMENT_SIZE - 1 - c);
    return RIM_CANDLES.flatMap((c) =>
        at('CandleCluster', [col(c.col), SEGMENT_SIZE + c.row], [col(c.col), SEGMENT_SIZE - 1 - c.row]),
    );
}

/** The boss arena: the great circle with candles all the way round. */
export function greatCircleDoodads(): DoodadPlacement[] {
    return [greatCircleInlay(), ...rimCandles('east'), ...rimCandles('west')];
}

/** Copper and glass: the plumbed crucible and vats, benches, bottle racks, and the marks of old accidents. */
const ALCHEMY_LAB: readonly DoodadPlacement[] = [
    ...at('ScorchMark', [32, 18], [36, 12], [25, 6]),
    ...at('ChalkCircle', [37, 18]),
    ...pipeDownColumn(36, 1, 4),
    ...pipeDownColumn(29, 1, 2),
    ...pipeAlongRow(15, 41, 42),
    centredOn('CrucibleRim', WT_LAB_SEAL_CELL, 5),
    ...at('GreenVat', [28, 3]),
    ...at('AmberVat', [38, 14]),
    ...at('DistillingBench', [40, 4]),
    ...at('AlchemyTable', [25, 9], [31, 17]),
    ...at('Furnace', [33, 17]),
    ...alongRow(DOODAD_RUNS.bottleShelf, 0, 23, 26),
    ...alongRow(DOODAD_RUNS.bottleShelf, 0, 31, 34),
    ...alongRow(DOODAD_RUNS.bottleShelf, 0, 38, 41),
    ...downColumn(DOODAD_RUNS.bottleShelf, 43, 3, 7),
    ...at('BrokenGlass', [26, 10], [39, 3], [41, 18], [32, 12]),
    ...at('LoosePages', [39, 6], [27, 8], [31, 16], [24, 2]),
];

/** Chains and candles: the binding circle and its posts, black offering slabs, shackles on the walls. */
const SUMMONING_ROOM: readonly DoodadPlacement[] = [
    ...at('ChalkCircle', [35, 23]),
    // Whatever was called up here did not stay in the chalk.
    ...at('ScorchMark', [36, 24]),
    centredOn('BindingCircle', WT_BINDING_SEAL_CELL, 7),
    ...at('BindingPost', [37, 34], [34, 37], [40, 37], [37, 40]),
    ...at('CandleCluster', [35, 33], [39, 33], [33, 35], [41, 35], [33, 39], [41, 39], [35, 41], [39, 41]),
    ...alongRow(DOODAD_RUNS.offeringSlab, 41, 24, 28),
    ...downColumn(DOODAD_RUNS.offeringSlab, 41, 24, 28),
    ...at('ClawMarks', [38, 27], [38, 31], [30, 37]),
    ...at('WallShackles', [43, 33], [43, 36], [43, 39], [33, 43], [36, 43], [39, 43]),
    ...at('ArcaneBanner', [43, 24], [43, 28], [24, 43], [28, 43]),
];

/** Books everywhere: the stacks, shelves along both outer walls, a copying desk on its rug, volumes dropped in the aisles. */
const GREAT_LIBRARY: readonly DoodadPlacement[] = [
    ...at('ArcaneRug', [2, 16]),
    // The stacks, and the shelves that wall off the seal's corner. The three that branch off a long shelf's side stay open there.
    ...alongRow(DOODAD_RUNS.bookshelf, 3, 15, 20),
    ...alongRow(DOODAD_RUNS.bookshelf, 6, 15, 20),
    ...alongRow(DOODAD_RUNS.bookshelf, 9, 17, 20),
    ...alongRow(DOODAD_RUNS.bookshelf, 5, 9, 12),
    ...alongRow(DOODAD_RUNS.bookshelf, 9, 1, 12),
    ...downColumn(DOODAD_RUNS.bookshelf, 9, 1, 4),
    ...[3, 6, 9].flatMap((col) => downColumn(DOODAD_RUNS.bookshelf, col, 10, 15, { start: false })),
    // The outer walls.
    ...alongRow(DOODAD_RUNS.bookshelf, 0, 2, 7),
    ...alongRow(DOODAD_RUNS.bookshelf, 0, 14, 19),
    ...downColumn(DOODAD_RUNS.bookshelf, 0, 2, 7),
    ...at('ArcaneBanner', [10, 0], [12, 0], [0, 13], [0, 20], [22, 5], [22, 9]),
    ...at('ReadingTable', [4, 4]),
    ...alongRow(DOODAD_RUNS.scribeDesk, 19, 2, 6),
    ...at('FallenBooks', [4, 12], [8, 14], [17, 4], [19, 8], [11, 14], [13, 2], [2, 3]),
    ...at('LoosePages', [7, 11], [18, 5], [14, 7], [2, 7], [7, 3], [8, 18], [5, 14], [12, 14], [4, 21]),
];

/** The wizard's own room: the scrying pool, a chart of the heavens, the great desk on its rug, books and curios. */
const WIZARDS_STUDY: readonly DoodadPlacement[] = [
    ...at('OrreryInlay', [5, 26]),
    centredOn('ScryingRim', WT_STUDY_SEAL_CELL, 5),
    ...at('ArcaneRug', [15, 37]),
    ...at('WizardDesk', [16, 38]),
    ...downColumn(DOODAD_RUNS.bookshelf, 2, 24, 30),
    ...alongRow(DOODAD_RUNS.bookshelf, 41, 14, 19),
    ...alongRow(DOODAD_RUNS.curioShelf, 41, 4, 7),
    ...at('ArcaneBanner', [0, 33], [0, 39], [10, 43], [12, 43], [22, 33], [22, 38]),
    ...at('FallenBooks', [3, 28], [20, 40], [13, 32]),
    ...at('LoosePages', [12, 39], [20, 33], [7, 32], [3, 26]),
];

/** Doodads of the tower mission played in `half`. */
export function wizardsTowerDoodads(half: WizardsTowerHalf): DoodadPlacement[] {
    const rooms = half === 'east' ? [ALCHEMY_LAB, SUMMONING_ROOM] : [GREAT_LIBRARY, WIZARDS_STUDY];
    return [greatCircleInlay(), ...rimCandles(half), ...rooms.flat()];
}
