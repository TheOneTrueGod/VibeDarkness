/**
 * `boardPiece` component: a unit that moves square to square like a chess piece (rules in `game/boardPieces/`).
 * State only; the tick that plays a due move lives in `game/boardPieces/boardPieceHooks.ts`.
 *
 * A board piece is driven in two steps: it is **activated** with a planned move (`activateBoardPiece`: telegraph
 * now, `pending` set), then, `activationLeadSec` of world time later, the tick **executes** it by casting the
 * def's move ability (`moveAbilityId`) with the plan in `activeMove`. Whoever activates it (a director, or the
 * piece's own `boardPiece` AI tree when no director controls it) only picks the move.
 *
 * Declare on a def with `componentSpec(BOARD_PIECE_COMPONENT, { moveset: 'knight', moveAbilityId: '1801' })`.
 */

import type { Unit } from '../Unit';
import type { UnitDefId } from '../unit_defs/unitDef';
import { inBounds, type BoardBounds, type BoardLastStandDef, type BoardMovePlan, type BoardMovesetId, type BoardVector } from '../../boardPieces/boardTypes';
import { registerGridRules } from '../gridBound';
import { defineUnitComponent, findComponentState, getComponentOptions } from './unitComponent';

export interface BoardPieceOptions {
    moveset: BoardMovesetId;
    /** Ability cast to play a move (reads `activeMove`). */
    moveAbilityId: string;
    /** Fallback (no director): world seconds between this piece's own activations. Default `BOARD_PIECE_SOLO_INTERVAL_SEC`. */
    soloIntervalSec?: number;
    /** Fallback (no director): world seconds from activation to the move. Default `BOARD_PIECE_ACTIVATION_LEAD_SEC`. */
    activationLeadSec?: number;
    /** Survive killing blows by castling, then leave by air (see `BoardLastStandDef`). */
    lastStand?: BoardLastStandDef;
    /** What it becomes on the last row of its board (a pawn: a queen). See `boardPieces/boardPromotion.ts`. */
    promotesTo?: UnitDefId;
}

/** A last stand in progress (null between them: castling can happen any number of times). */
export interface BoardLastStandState {
    /** `triggered`: a killing blow was refused and is answered on the next tick. `departing`: it is leaving. */
    stage: 'triggered' | 'departing';
}

export interface BoardPiecePending {
    plan: BoardMovePlan;
    /** World time it was activated and the world time it plays. */
    activatedAt: number;
    executeAt: number;
    /** The board it was planned on (for notation when the move changes on replay); absent on an open map. */
    bounds?: BoardBounds;
}

export interface BoardPieceState {
    /** Activated move waiting to be played at `executeAt` (world time). */
    pending: BoardPiecePending | null;
    /** The move the current Board Move cast is playing (set when it is executed). */
    activeMove: BoardMovePlan | null;
    /** Has moved at least once (a pawn's double step). */
    hasMoved: boolean;
    /** Forward for pawn rules; null until a director sets it or the fallback AI picks one. */
    forward: BoardVector | null;
    /** Director that controls this piece; null = the piece's own fallback AI drives it. */
    directorId: string | null;
    /** Fallback AI: world time of its next own activation (null = not scheduled yet). */
    nextSoloAt: number | null;
    /** The board its director plays it on (set when claimed); null on an open map. */
    bounds: BoardBounds | null;
    /** Its last stand, while one is being played out. */
    lastStand: BoardLastStandState | null;
}

/** Fallback cadence when no director controls a piece. */
export const BOARD_PIECE_SOLO_INTERVAL_SEC = 3;
/** Default activation lead (telegraph) before a move plays. */
export const BOARD_PIECE_ACTIVATION_LEAD_SEC = 0.3;

export const BOARD_PIECE_COMPONENT = defineUnitComponent<BoardPieceState, BoardPieceOptions>({
    id: 'boardPiece',
    create: () => ({
        pending: null,
        activeMove: null,
        hasMoved: false,
        forward: null,
        directorId: null,
        nextSoloAt: null,
        bounds: null,
        lastStand: null,
    }),
    toJSON: (s) => {
        const out: Record<string, unknown> = {};
        if (s.pending) out.boardPending = s.pending;
        if (s.activeMove) out.boardActiveMove = s.activeMove;
        if (s.hasMoved) out.boardHasMoved = true;
        if (s.forward) out.boardForward = s.forward;
        if (s.directorId) out.boardDirectorId = s.directorId;
        if (s.nextSoloAt != null) out.boardNextSoloAt = s.nextSoloAt;
        if (s.bounds) out.boardBounds = { ...s.bounds };
        if (s.lastStand) out.boardLastStand = { ...s.lastStand };
        return out;
    },
    fromJSON: (s, data) => {
        s.pending = (data.boardPending as BoardPieceState['pending']) ?? null;
        s.activeMove = (data.boardActiveMove as BoardMovePlan | undefined) ?? null;
        s.hasMoved = data.boardHasMoved === true;
        s.forward = (data.boardForward as BoardVector | undefined) ?? null;
        s.directorId = typeof data.boardDirectorId === 'string' ? data.boardDirectorId : null;
        s.nextSoloAt = typeof data.boardNextSoloAt === 'number' ? data.boardNextSoloAt : null;
        s.bounds = (data.boardBounds as BoardBounds | undefined) ? { ...(data.boardBounds as BoardBounds) } : null;
        s.lastStand = (data.boardLastStand as BoardLastStandState | undefined)
            ? { ...(data.boardLastStand as BoardLastStandState) }
            : null;
    },
});

export function boardPieceStateOf(unit: Unit): BoardPieceState | undefined {
    return findComponentState(unit, BOARD_PIECE_COMPONENT);
}

export function boardPieceOptionsOf(unit: Unit): BoardPieceOptions | undefined {
    return getComponentOptions(unit, BOARD_PIECE_COMPONENT);
}

/** Its last stand is being played out; nothing else activates it. */
export function isInBoardLastStand(unit: Unit): boolean {
    return boardPieceStateOf(unit)?.lastStand != null;
}

/** Its move ability is casting. */
export function isPlayingBoardMove(unit: Unit): boolean {
    const abilityId = boardPieceOptionsOf(unit)?.moveAbilityId;
    return abilityId != null && unit.activeAbilities.some((a) => a.abilityId === abilityId);
}

// A piece keeps to its board, and has the square it is moving to.
registerGridRules({
    isSquare: (unit, cell) => {
        const bounds = boardPieceStateOf(unit)?.bounds;
        return !bounds || inBounds(bounds, cell);
    },
    claimedCell: (unit) => (isPlayingBoardMove(unit) ? (boardPieceStateOf(unit)?.activeMove?.to ?? null) : null),
});

export function isBoardPiece(unit: Unit): boolean {
    return unit.components.has(BOARD_PIECE_COMPONENT.id);
}
