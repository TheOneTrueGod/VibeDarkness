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
import type { BoardBounds, BoardLastStandDef, BoardMovePlan, BoardMovesetId, BoardVector } from '../../boardPieces/boardTypes';
import { defineUnitComponent, findComponentState, getComponentOptions } from './unitComponent';

export interface BoardPieceOptions {
    moveset: BoardMovesetId;
    /** Ability cast to play a move (reads `activeMove`). */
    moveAbilityId: string;
    /** Fallback (no director): world seconds between this piece's own activations. Default `BOARD_PIECE_SOLO_INTERVAL_SEC`. */
    soloIntervalSec?: number;
    /** Fallback (no director): world seconds from activation to the move. Default `BOARD_PIECE_ACTIVATION_LEAD_SEC`. */
    activationLeadSec?: number;
    /** Survive the first lethal hit, flee, then call in reinforcements (see `BoardLastStandDef`). */
    lastStand?: BoardLastStandDef;
}

/** A last stand under way (or over). Kept once over, so it runs only once. */
export interface BoardLastStandState {
    stage: 'start' | 'flee' | 'done';
    /** Flee moves still to play. */
    movesLeft: number;
    /** Tick time invulnerability may end (it also waits for the reinforcements); null before it starts or once ended. */
    invulnerableUntilTickTime: number | null;
    /** The last stand added `Invincible` (and so removes it). */
    addedInvincibleTag: boolean;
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
    /** Its last stand, once triggered (null = not yet). */
    lastStand: BoardLastStandState | null;
}

/** Fallback cadence when no director controls a piece. */
export const BOARD_PIECE_SOLO_INTERVAL_SEC = 3;
/** Default activation lead (telegraph) before a move plays. */
export const BOARD_PIECE_ACTIVATION_LEAD_SEC = 1;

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

/** Its last stand has started and is not over yet (it plays its own moves; nothing else activates it). */
export function isInBoardLastStand(unit: Unit): boolean {
    const stage = boardPieceStateOf(unit)?.lastStand?.stage;
    return stage === 'start' || stage === 'flee';
}

export function isBoardPiece(unit: Unit): boolean {
    return unit.components.has(BOARD_PIECE_COMPONENT.id);
}
