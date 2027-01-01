/**
 * Promotion (`BoardPieceOptions.promotesTo`): a pawn that stands on the last square of its way becomes another piece
 * there (`units/transformUnit.ts`), whether it stepped there or was pushed. Run from the `boardPiece` tick, once its
 * move is over. Needs a board: an open map has no last row.
 */

import type { Unit } from '../units/Unit';
import { boardPieceOptionsOf, boardPieceStateOf } from '../units/components/boardPiece';
import type { UnitComponentContext } from '../units/components/unitComponentHooks';
import { transformUnit } from '../units/transformUnit';
import { isBoardPieceBusy } from './boardPieceActivation';
import { getBoardMoveset } from './boardMovesets';
import { squareName } from './boardMoves';
import { inBounds } from './boardTypes';
import { spawnBoardLandingVfx, spawnBoardNotationVfx } from './boardPieceVfx';
import { unitCell } from './boardView';

/** The new piece grows out of the square over this long (seconds). */
const PROMOTION_GROW_SEC = 0.3;

/** On its board's last row, seen the way it walks. */
function isAcrossTheBoard(unit: Unit): boolean {
    const state = boardPieceStateOf(unit);
    if (!state?.bounds || !state.forward) return false;
    const cell = unitCell(unit);
    const next = { col: cell.col + state.forward.dc, row: cell.row + state.forward.dr };
    return inBounds(state.bounds, cell) && !inBounds(state.bounds, next);
}

export function tickBoardPromotion(unit: Unit, ctx: UnitComponentContext): void {
    const into = boardPieceOptionsOf(unit)?.promotesTo;
    if (!into || !unit.isAlive() || isBoardPieceBusy(unit) || !isAcrossTheBoard(unit)) return;
    transformUnit(unit, { characterId: into }, ctx);
    unit.growAnimTimer = PROMOTION_GROW_SEC;
    const letter = getBoardMoveset(boardPieceOptionsOf(unit)?.moveset)?.notationLetter ?? '';
    spawnBoardLandingVfx(ctx.engine, unit, unit);
    spawnBoardNotationVfx(ctx.engine, unit, `${squareName(boardPieceStateOf(unit)?.bounds ?? undefined, unitCell(unit))}=${letter}`, true);
}
