/**
 * The one entry point for driving a board piece: `activateBoardPiece` telegraphs a move now and plays it
 * `leadSec` of world time later (the `boardPiece` tick casts the piece's move ability then). Directors and the
 * fallback `boardPiece` AI tree both come through here, so the telegraph, the event and the timing are the same
 * whoever is in charge.
 *
 * World time: a Time Stop (another piece's move) or a world slow holds the countdown, so a telegraph never runs
 * out while the world is frozen.
 */

import type { EngineContext } from '../EngineContext';
import type { Unit } from '../units/Unit';
import { boardPieceOptionsOf, boardPieceStateOf, isInBoardLastStand } from '../units/components/boardPiece';
import type { BoardBounds, BoardMovePlan } from './boardTypes';
import { spawnBoardPieceActivationVfx } from './boardPieceVfx';

type ActivationEngine = Pick<EngineContext, 'gameTime' | 'eventBus'>;

/**
 * Activate `unit` with `plan`. False (and nothing happens) when it is not a living board piece or already has a
 * move waiting or playing.
 */
export function activateBoardPiece(
    engine: ActivationEngine,
    unit: Unit,
    plan: BoardMovePlan,
    leadSec: number,
    bounds?: BoardBounds,
): boolean {
    const state = boardPieceStateOf(unit);
    if (!state || !unit.isAlive() || isBoardPieceMoving(unit)) return false;
    const lead = Math.max(0, leadSec);
    const executeAt = engine.gameTime + lead;
    state.pending = { plan, activatedAt: engine.gameTime, executeAt, ...(bounds ? { bounds } : {}) };
    engine.eventBus.emit('board_piece_activated', { unitId: unit.id, plan, executeAt, leadSec: lead });
    spawnBoardPieceActivationVfx(engine as EngineContext, unit, plan, lead);
    return true;
}

/**
 * A move is waiting (telegraphed) or playing (its Board Move cast is running), or the piece is in its last stand
 * (which plays its own moves). Directors and the fallback AI leave a busy piece alone.
 */
export function isBoardPieceBusy(unit: Unit): boolean {
    const state = boardPieceStateOf(unit);
    if (!state) return false;
    return isBoardPieceMoving(unit) || isInBoardLastStand(unit);
}

/** A move is waiting (telegraphed) or playing. */
export function isBoardPieceMoving(unit: Unit): boolean {
    const state = boardPieceStateOf(unit);
    return state != null && (state.pending != null || isPlayingBoardMove(unit));
}

/** Its move ability is casting. */
export function isPlayingBoardMove(unit: Unit): boolean {
    const abilityId = boardPieceOptionsOf(unit)?.moveAbilityId;
    return abilityId != null && unit.activeAbilities.some((a) => a.abilityId === abilityId);
}
