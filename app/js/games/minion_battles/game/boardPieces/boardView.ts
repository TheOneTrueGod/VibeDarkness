/**
 * BoardView: what a board piece sees when it plans a move. Which cells are squares it may stand on, which are
 * strike-only cells it may hit but not enter (the moat round a chessboard), and who stands where.
 *
 * Occupancy is read from unit positions: a unit stands on the cell its centre is in, and a piece playing its move on
 * the cell it will land on. A hostile is something to
 * capture; anything else that is not Intangible (other pieces, allied enemies, neutral units) blocks like a piece.
 * Squares reserved by other pieces' pending moves block too, so two activations never pick the same square.
 */

import type { Unit } from '../units/Unit';
import { areEnemies } from '../teams';
import { boardPieceStateOf } from '../units/components/boardPiece';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { BoardBounds, BoardCell } from './boardTypes';
import { cellKey } from './boardTypes';

export type BoardOccupant = { kind: 'hostile'; unit: Unit } | { kind: 'blocker' } | null;

export interface BoardView {
    /** A square a piece may move onto (and pass through). */
    isSquare(cell: BoardCell): boolean;
    /** A cell a piece may strike: every square, plus any strike-only cells (e.g. a ring round the board). */
    isStrikeCell(cell: BoardCell): boolean;
    /** Who stands on `cell`, as seen by the moving piece (`mover` is never its own blocker). */
    occupantAt(cell: BoardCell): BoardOccupant;
    /** Living hostiles standing on strike cells (the targets a piece plays toward). */
    readonly hostiles: readonly { unit: Unit; cell: BoardCell }[];
    /** Board coordinates for notation; absent on an open map. */
    readonly bounds?: BoardBounds;
}

export function unitCell(unit: { x: number; y: number }): BoardCell {
    return { col: Math.floor(unit.x / CELL_SIZE), row: Math.floor(unit.y / CELL_SIZE) };
}

export function cellCentre(cell: BoardCell): { x: number; y: number } {
    return { x: cell.col * CELL_SIZE + CELL_SIZE / 2, y: cell.row * CELL_SIZE + CELL_SIZE / 2 };
}

export function inBounds(bounds: BoardBounds, cell: BoardCell, margin = 0): boolean {
    return (
        cell.col >= bounds.col - margin &&
        cell.col < bounds.col + bounds.files + margin &&
        cell.row >= bounds.row - margin &&
        cell.row < bounds.row + bounds.ranks + margin
    );
}

/** Units that take part in occupancy: alive, in play and not Intangible. */
function standsOnBoard(unit: Unit): boolean {
    return unit.isAlive() && !unit.isUntargetable();
}

/** The cell a unit takes up: where it lands for a piece playing its move, else the one its centre is in. */
function occupiedCell(unit: Unit): BoardCell {
    return boardPieceStateOf(unit)?.activeMove?.to ?? unitCell(unit);
}

export interface BuildBoardViewOptions {
    mover: Unit;
    units: readonly Unit[];
    /** Squares (beyond any `bounds` rule). */
    isSquare: (cell: BoardCell) => boolean;
    /** Strike-only cells besides squares. Default: none. */
    isStrikeOnlyCell?: (cell: BoardCell) => boolean;
    /** Cells other pieces have claimed for their pending moves. */
    reserved?: readonly BoardCell[];
    bounds?: BoardBounds;
}

export function buildBoardView(opts: BuildBoardViewOptions): BoardView {
    const { mover } = opts;
    const occupants = new Map<string, BoardOccupant>();
    const isStrikeCell = (c: BoardCell) => opts.isSquare(c) || (opts.isStrikeOnlyCell?.(c) ?? false);
    const hostiles: { unit: Unit; cell: BoardCell }[] = [];
    for (const u of opts.units) {
        if (u === mover || !standsOnBoard(u)) continue;
        const cell = occupiedCell(u);
        const key = cellKey(cell);
        if (areEnemies(mover.teamId, u.teamId) && !u.isInvincible()) {
            // A hostile and a blocker on one cell: the hostile wins (it is what a capture would hit).
            occupants.set(key, { kind: 'hostile', unit: u });
            if (isStrikeCell(cell)) hostiles.push({ unit: u, cell });
        } else if (!occupants.has(key)) {
            occupants.set(key, { kind: 'blocker' });
        }
    }
    for (const r of opts.reserved ?? []) {
        const key = cellKey(r);
        if (!occupants.has(key)) occupants.set(key, { kind: 'blocker' });
    }
    return {
        isSquare: opts.isSquare,
        isStrikeCell,
        occupantAt: (c) => occupants.get(cellKey(c)) ?? null,
        hostiles,
        bounds: opts.bounds,
    };
}

/**
 * Squares of a bounded board, with `strikeMargin` rings of strike-only cells round it. Board squares and margin
 * cells must also be walkable now (`isWalkable`), so broken or raised ground drops out of play.
 */
export function boundedBoardRules(
    bounds: BoardBounds,
    strikeMargin: number,
    isWalkable: (cell: BoardCell) => boolean,
): Pick<BuildBoardViewOptions, 'isSquare' | 'isStrikeOnlyCell' | 'bounds'> {
    return {
        bounds,
        isSquare: (c) => inBounds(bounds, c) && isWalkable(c),
        isStrikeOnlyCell: (c) => !inBounds(bounds, c) && inBounds(bounds, c, strikeMargin) && isWalkable(c),
    };
}
