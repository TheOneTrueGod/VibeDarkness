/**
 * A board piece as the move generator sees it (`BoardPieceSnapshot`), read off a live unit.
 */

import type { Unit } from '../units/Unit';
import { boardPieceOptionsOf, boardPieceStateOf } from '../units/components/boardPiece';
import { getBoardMoveset } from './boardMovesets';
import type { BoardPieceSnapshot } from './boardMoves';
import { unitCell } from './boardView';

/** The unit as a board piece (its cell, moveset, forward, first-move flag), or null when it is not one. */
export function boardPieceSnapshot(unit: Unit): BoardPieceSnapshot | null {
    const state = boardPieceStateOf(unit);
    const moveset = getBoardMoveset(boardPieceOptionsOf(unit)?.moveset);
    if (!state || !moveset) return null;
    return { cell: unitCell(unit), moveset, forward: state.forward, hasMoved: state.hasMoved };
}
