/**
 * The one entry point for driving a board piece: `activateBoardPiece` telegraphs a move now and plays it
 * `leadSec` of world time later (the `boardPiece` tick casts the piece's move ability then). Directors and the
 * fallback `boardPiece` AI tree both come through here, so the telegraph, the event and the timing are the same
 * whoever is in charge.
 *
 * World time: a Time Stop or a world slow holds the countdown, so a telegraph never runs
 * out while the world is frozen.
 */

import type { EngineContext } from '../EngineContext';
import type { Unit } from '../units/Unit';
import { boardPieceStateOf, isInBoardLastStand, isPlayingBoardMove } from '../units/components/boardPiece';
import type { BoardBounds, BoardMovePlan } from './boardTypes';
import { clearBoardPieceActivationVfx, spawnBoardPieceActivationVfx } from './boardPieceVfx';

export { isPlayingBoardMove };

type ActivationEngine = Pick<EngineContext, 'gameTime' | 'eventBus'>;

/**
 * Activate `unit` with `plan`. False (and nothing happens) when it is not a living board piece or is held or already has
 * a move waiting or playing.
 */
export function activateBoardPiece(
    engine: ActivationEngine,
    unit: Unit,
    plan: BoardMovePlan,
    leadSec: number,
    bounds?: BoardBounds,
): boolean {
    const state = boardPieceStateOf(unit);
    if (!state || !unit.isFreeToAct() || isBoardPieceMoving(unit)) return false;
    const lead = Math.max(0, leadSec);
    const executeAt = engine.gameTime + lead;
    state.pending = { plan, activatedAt: engine.gameTime, executeAt, ...(bounds ? { bounds } : {}) };
    engine.eventBus.emit('board_piece_activated', { unitId: unit.id, plan, executeAt, leadSec: lead });
    spawnBoardPieceActivationVfx(engine as EngineContext, unit, plan, lead);
    return true;
}

/** Call off the move a piece is showing, marks and all. */
export function cancelBoardPieceActivation(engine: Pick<EngineContext, 'effects'>, unit: Unit): void {
    const state = boardPieceStateOf(unit);
    if (!state?.pending) return;
    state.pending = null;
    clearBoardPieceActivationVfx(engine, unit);
}

/**
 * A move is waiting (telegraphed) or playing (its Board Move cast is running), the piece is held (stunned, pushed,
 * flung: `Unit.isFreeToAct`) or in its last stand. Directors and the fallback AI leave a busy piece alone.
 */
export function isBoardPieceBusy(unit: Unit): boolean {
    const state = boardPieceStateOf(unit);
    if (!state) return false;
    return isBoardPieceMoving(unit) || !unit.isFreeToAct() || isInBoardLastStand(unit);
}

/** A move is waiting (telegraphed) or playing. */
export function isBoardPieceMoving(unit: Unit): boolean {
    const state = boardPieceStateOf(unit);
    return state != null && (state.pending != null || isPlayingBoardMove(unit));
}
