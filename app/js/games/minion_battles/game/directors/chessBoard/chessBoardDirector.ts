/**
 * Chess Board director: plays the board pieces standing on a bounded board as one army (the Great Hall's sentient
 * chessboard). Every `moveIntervalSec` of world time it activates `piecesPerActivation` of its pieces: captures
 * first, then its opening book, then quiet moves (`pickBoardActivations`). Each activated piece telegraphs its move
 * for `activationLeadSec` and then plays it (`activateBoardPiece`; the `boardPiece` component tick casts the move).
 *
 * - **Claims** every living, AI-owned board piece standing on the board at creation and on every later tick (pieces
 *   spawned onto the board join the army): sets its `directorId` (its fallback AI then leaves it alone) and its
 *   `forward` (down the board when the army is at the top).
 * - **Tempo** (`moveIntervalSec`, `activationLeadSec`, `piecesPerActivation`) is runtime state with a setter
 *   (`setChessBoardTempo`), so a phase, trigger or debug tool can speed the board up mid-battle.
 * - **Clocks:** cadence and lead are world time, so a Time Stop holds them.
 * - **Escalation:** `escalation` stages change the tempo as the army falls. Each is entered once, in order, when the
 *   share of the pieces it has claimed that are gone reaches the stage's `clearedFraction` (pieces that join later
 *   count too, but a stage is never left).
 * - **Last stands:** while one of its pieces is in its last stand (fleeing, then calling reinforcements) it activates
 *   nothing, so that piece's moves come in a row; the beat resumes once the stand is over.
 * - **Finished** once it has had pieces and none are left alive.
 * - **Keeps going:** with `keepsGoing` an empty board waits for more pieces and losses never change the tempo. It
 *   finishes when the variable is set, and the pieces still standing die then.
 * - **Quickens:** `quickens` changes the tempo once, for good, when a battle variable is set.
 */

import { getBattleVariable } from '../../battleVariables';
import type { EngineContext } from '../../EngineContext';
import type { Unit } from '../../units/Unit';
import { TERRAIN_PROPERTIES } from '../../../terrain/TerrainType';
import { BOARD_PIECE_ACTIVATION_LEAD_SEC, boardPieceStateOf, isBoardPiece, isInBoardLastStand } from '../../units/components/boardPiece';
import type { BoardBounds, BoardCell } from '../../boardPieces/boardTypes';
import { boundedBoardRules, buildBoardView, inBounds, unitCell } from '../../boardPieces/boardView';
import { pickBoardActivations, type BoardActivationCandidate, type BoardOpeningCursor } from '../../boardPieces/boardMoveChoice';
import { CHESS_OPENINGS, type BoardOpeningLine } from '../../boardPieces/boardOpenings';
import { activateBoardPiece, isBoardPieceBusy, isPlayingBoardMove } from '../../boardPieces/boardPieceActivation';
import { boardPieceSnapshot } from '../../boardPieces/boardPieceSnapshot';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

export const CHESS_BOARD_DIRECTOR_TYPE = 'chessBoard' as const;

export const CHESS_BOARD_DEFAULT_MOVE_INTERVAL_SEC = 1;
export const CHESS_BOARD_DEFAULT_PIECES_PER_ACTIVATION = 1;
/** Default strike ring round the board (the moat): pieces hit heroes standing there but never enter it. */
export const CHESS_BOARD_DEFAULT_STRIKE_MARGIN = 1;

export interface ChessBoardDirectorConfig {
    type: typeof CHESS_BOARD_DIRECTOR_TYPE;
    id: string;
    /** The board's squares (mission-global top-left cell, files across, ranks down). */
    board: BoardBounds;
    /** Rings of strike-only cells round the board. Default 1. */
    strikeMargin?: number;
    /** World seconds between activations. Default 1. */
    moveIntervalSec?: number;
    /** World seconds from activation (telegraph) to the move. Default `BOARD_PIECE_ACTIVATION_LEAD_SEC`. */
    activationLeadSec?: number;
    /** Pieces activated each time. Default 1. */
    piecesPerActivation?: number;
    /** Opening books to pick from (names in `CHESS_OPENINGS`), or `'random'` (default) for any of them. */
    openings?: 'random' | readonly string[];
    /** The army starts at the top of the board and plays down it. Default true. */
    armyAtTop?: boolean;
    /** Tempo changes as the army falls, in order of `clearedFraction`. */
    escalation?: readonly ChessBoardEscalationStage[];
    /**
     * An empty board is not the end: it waits for more pieces, and losses never change its tempo. It ends when this
     * battle variable is 1 or more, and the pieces still standing go with it.
     */
    keepsGoing?: { stopWhenVariable: string };
    /** Once this battle variable is 1 or more, the listed tempo values replace the current ones, for good. */
    quickens?: Partial<ChessBoardTempo> & { whenVariable: string };
}

/**
 * One escalation stage: once `clearedFraction` (0-1) of the pieces the director has claimed are gone, the listed tempo
 * values replace the current ones (omitted values are kept, so stages build on each other).
 */
export interface ChessBoardEscalationStage extends Partial<ChessBoardTempo> {
    clearedFraction: number;
}

/** The tempo values a setter may change. */
export interface ChessBoardTempo {
    moveIntervalSec: number;
    activationLeadSec: number;
    piecesPerActivation: number;
}

export interface ChessBoardDirectorState extends ChessBoardTempo {
    board: BoardBounds;
    strikeMargin: number;
    armyAtTop: boolean;
    /** World time of the last activation (or of creation): the cadence anchor. */
    lastActivationAt: number;
    /** World time the next activation is due (`lastActivationAt + moveIntervalSec`). */
    nextActivationAt: number;
    /** Opening book being played (by name) and the next move index in it; null = no book. */
    opening: { name: string; next: number } | null;
    /** Last piece activated, so a quiet move prefers another piece. */
    lastMovedUnitId: string | null;
    /** Has claimed at least one piece (it finishes once those are all gone). */
    hadPieces: boolean;
    /** Pieces claimed so far (the army's size for escalation; reinforcements add to it). */
    claimedCount: number;
    /** Escalation stages (from the config) and how many have been entered. */
    escalation: ChessBoardEscalationStage[];
    stagesEntered: number;
    keepsGoing?: { stopWhenVariable: string };
    /** Kept until it has happened. */
    quickens?: Partial<ChessBoardTempo> & { whenVariable: string };
}

function positiveOr(value: number | undefined, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function nonNegativeOr(value: number | undefined, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function wholeAtLeastOne(value: number | undefined, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

function openingLine(name: string): BoardOpeningLine | undefined {
    return CHESS_OPENINGS.find((l) => l.name === name);
}

function pickOpening(config: ChessBoardDirectorConfig, engine: EngineContext): string | null {
    const names =
        config.openings === undefined || config.openings === 'random'
            ? CHESS_OPENINGS.map((l) => l.name)
            : config.openings.filter((n) => openingLine(n) != null);
    if (names.length === 0) return null;
    return names.length === 1 ? names[0]! : names[engine.generateRandomInteger(0, names.length - 1)]!;
}

/** A living, AI-owned board piece. */
function isLivePiece(unit: Unit): boolean {
    return unit.active && unit.isAlive() && isBoardPiece(unit) && !unit.isPlayerControlled();
}

/** Claim unclaimed pieces standing on the board. Returns the director's living pieces (claimed now or before). */
function claimAndListPieces(state: ChessBoardDirectorState, ctx: DirectorContext): Unit[] {
    const pieces: Unit[] = [];
    const forward = { dc: 0, dr: state.armyAtTop ? 1 : -1 };
    for (const unit of ctx.engine.units) {
        if (!isLivePiece(unit)) continue;
        const piece = boardPieceStateOf(unit)!;
        if (piece.directorId == null && inBounds(state.board, unitCell(unit))) {
            piece.directorId = ctx.directorId;
            piece.forward = { ...forward };
        }
        // A piece that joined claimed (reinforcements) still counts once, and every piece knows its board.
        if (piece.directorId === ctx.directorId && !piece.bounds) {
            piece.bounds = { ...state.board };
            state.claimedCount += 1;
        }
        if (piece.directorId === ctx.directorId) pieces.push(unit);
    }
    if (pieces.length > 0) state.hadPieces = true;
    return pieces;
}

/** Effective passability now (floor layer included). No terrain: everywhere is walkable. */
function walkableIn(engine: EngineContext): (cell: BoardCell) => boolean {
    const terrain = engine.terrainManager;
    if (!terrain) return () => true;
    return (c) => TERRAIN_PROPERTIES[terrain.getEffectiveTerrainType(c.col, c.row)].passable;
}

/** Cells other pieces are about to land on (telegraphed or mid-move): squares the next picks must avoid. */
function claimedDestinations(pieces: readonly Unit[]): BoardCell[] {
    const cells: BoardCell[] = [];
    for (const unit of pieces) {
        const piece = boardPieceStateOf(unit)!;
        if (piece.pending) cells.push(piece.pending.plan.to);
        if (piece.activeMove && isPlayingBoardMove(unit)) cells.push(piece.activeMove.to);
    }
    return cells;
}

/** Enter every escalation stage whose cleared share has been reached (in order; never left). */
function escalate(state: ChessBoardDirectorState, alive: number): void {
    if (state.claimedCount <= 0) return;
    const cleared = (state.claimedCount - alive) / state.claimedCount;
    while (state.stagesEntered < state.escalation.length) {
        const stage = state.escalation[state.stagesEntered]!;
        if (cleared + 1e-9 < stage.clearedFraction) break;
        applyTempo(state, stage);
        state.stagesEntered += 1;
    }
}

/** Apply tempo values (omitted ones kept, invalid ones ignored); a new interval reschedules from the last beat. */
function applyTempo(state: ChessBoardDirectorState, tempo: Partial<ChessBoardTempo>): void {
    if (tempo.moveIntervalSec !== undefined) {
        state.moveIntervalSec = positiveOr(tempo.moveIntervalSec, state.moveIntervalSec);
        state.nextActivationAt = state.lastActivationAt + state.moveIntervalSec;
    }
    if (tempo.activationLeadSec !== undefined) {
        state.activationLeadSec = nonNegativeOr(tempo.activationLeadSec, state.activationLeadSec);
    }
    if (tempo.piecesPerActivation !== undefined) {
        state.piecesPerActivation = wholeAtLeastOne(tempo.piecesPerActivation, state.piecesPerActivation);
    }
}

/** These pieces are done for, and die the usual way. */
function removePieces(pieces: readonly Unit[], engine: EngineContext): void {
    for (const unit of pieces) {
        unit.hp = 0;
        unit.active = false;
        engine.eventBus.emit('unit_died', { unitId: unit.id, killerUnitId: null });
    }
}

function activate(state: ChessBoardDirectorState, pieces: readonly Unit[], ctx: DirectorContext): boolean {
    const candidates: BoardActivationCandidate[] = [];
    for (const unit of pieces) {
        if (isBoardPieceBusy(unit)) continue;
        const snapshot = boardPieceSnapshot(unit);
        if (snapshot) candidates.push({ unit, snapshot });
    }
    if (candidates.length === 0) return false;

    const engine = ctx.engine;
    const rules = boundedBoardRules(state.board, state.strikeMargin, walkableIn(engine));
    const pending = claimedDestinations(pieces);
    const line = state.opening ? openingLine(state.opening.name) : undefined;
    const cursor: BoardOpeningCursor | null =
        line && state.opening ? { line, next: state.opening.next, armyAtTop: state.armyAtTop } : null;

    const picks = pickBoardActivations({
        candidates,
        makeView: (mover, reserved) =>
            buildBoardView({ mover, units: engine.units, ...rules, reserved: [...reserved, ...pending] }),
        count: state.piecesPerActivation,
        rng: (min, max) => engine.generateRandomInteger(min, max),
        opening: cursor,
        lastMovedUnitId: state.lastMovedUnitId,
    });
    if (cursor && state.opening) state.opening.next = cursor.next;
    for (const pick of picks) {
        if (activateBoardPiece(engine, pick.unit, pick.plan, state.activationLeadSec, state.board)) {
            state.lastMovedUnitId = pick.unit.id;
        }
    }
    return true;
}

export const CHESS_BOARD_DIRECTOR = defineDirectorType<ChessBoardDirectorConfig, ChessBoardDirectorState>({
    id: CHESS_BOARD_DIRECTOR_TYPE,
    create(config, ctx) {
        const moveIntervalSec = positiveOr(config.moveIntervalSec, CHESS_BOARD_DEFAULT_MOVE_INTERVAL_SEC);
        const state: ChessBoardDirectorState = {
            board: { ...config.board },
            strikeMargin: Math.max(0, Math.floor(config.strikeMargin ?? CHESS_BOARD_DEFAULT_STRIKE_MARGIN)),
            armyAtTop: config.armyAtTop ?? true,
            moveIntervalSec,
            activationLeadSec: nonNegativeOr(config.activationLeadSec, BOARD_PIECE_ACTIVATION_LEAD_SEC),
            piecesPerActivation: wholeAtLeastOne(config.piecesPerActivation, CHESS_BOARD_DEFAULT_PIECES_PER_ACTIVATION),
            lastActivationAt: ctx.gameTime,
            nextActivationAt: ctx.gameTime + moveIntervalSec,
            opening: null,
            lastMovedUnitId: null,
            hadPieces: false,
            claimedCount: 0,
            escalation: [...(config.escalation ?? [])]
                .filter((s) => Number.isFinite(s.clearedFraction))
                .sort((a, b) => a.clearedFraction - b.clearedFraction)
                .map((s) => ({ ...s })),
            stagesEntered: 0,
            ...(config.keepsGoing ? { keepsGoing: { ...config.keepsGoing } } : {}),
            ...(config.quickens ? { quickens: { ...config.quickens } } : {}),
        };
        const opening = pickOpening(config, ctx.engine);
        if (opening) state.opening = { name: opening, next: 0 };
        claimAndListPieces(state, ctx);
        return state;
    },
    tick(state, ctx) {
        const pieces = claimAndListPieces(state, ctx);
        if (state.quickens && getBattleVariable(ctx.engine, state.quickens.whenVariable) >= 1) {
            applyTempo(state, state.quickens);
            delete state.quickens;
        }
        if (state.keepsGoing) {
            if (getBattleVariable(ctx.engine, state.keepsGoing.stopWhenVariable) >= 1) {
                removePieces(pieces, ctx.engine);
                return 'finished';
            }
            if (pieces.length === 0) {
                // Whoever comes next gets a full beat before its first move.
                state.lastActivationAt = ctx.gameTime;
                state.nextActivationAt = ctx.gameTime + state.moveIntervalSec;
                return;
            }
        } else {
            if (pieces.length === 0) return state.hadPieces ? 'finished' : undefined;
            escalate(state, pieces.length);
        }
        // A piece's last stand plays its moves in a row: hold the board (the beat is taken once it is over).
        if (pieces.some(isInBoardLastStand)) return;
        if (ctx.gameTime < state.nextActivationAt) return;
        // All pieces busy (a long lead): try again next tick rather than skip the beat.
        if (!activate(state, pieces, ctx)) return;
        state.lastActivationAt = ctx.gameTime;
        state.nextActivationAt = ctx.gameTime + state.moveIntervalSec;
    },
    toJSON: (s) => ({
        board: { ...s.board },
        strikeMargin: s.strikeMargin,
        armyAtTop: s.armyAtTop,
        moveIntervalSec: s.moveIntervalSec,
        activationLeadSec: s.activationLeadSec,
        piecesPerActivation: s.piecesPerActivation,
        lastActivationAt: s.lastActivationAt,
        nextActivationAt: s.nextActivationAt,
        opening: s.opening ? { ...s.opening } : null,
        lastMovedUnitId: s.lastMovedUnitId,
        hadPieces: s.hadPieces,
        claimedCount: s.claimedCount,
        ...(s.escalation.length > 0 ? { escalation: s.escalation.map((e) => ({ ...e })), stagesEntered: s.stagesEntered } : {}),
        ...(s.keepsGoing ? { keepsGoing: { ...s.keepsGoing } } : {}),
        ...(s.quickens ? { quickens: { ...s.quickens } } : {}),
    }),
    fromJSON: (d) => {
        const board = d.board as BoardBounds;
        const opening = d.opening as { name: string; next: number } | null | undefined;
        return {
            board: { ...board },
            strikeMargin: Number(d.strikeMargin ?? CHESS_BOARD_DEFAULT_STRIKE_MARGIN),
            armyAtTop: d.armyAtTop !== false,
            moveIntervalSec: Number(d.moveIntervalSec ?? CHESS_BOARD_DEFAULT_MOVE_INTERVAL_SEC),
            activationLeadSec: Number(d.activationLeadSec ?? BOARD_PIECE_ACTIVATION_LEAD_SEC),
            piecesPerActivation: Number(d.piecesPerActivation ?? CHESS_BOARD_DEFAULT_PIECES_PER_ACTIVATION),
            lastActivationAt: Number(d.lastActivationAt ?? 0),
            nextActivationAt: Number(d.nextActivationAt ?? 0),
            opening: opening ? { name: opening.name, next: opening.next } : null,
            lastMovedUnitId: typeof d.lastMovedUnitId === 'string' ? d.lastMovedUnitId : null,
            hadPieces: d.hadPieces === true,
            claimedCount: Number(d.claimedCount ?? 0),
            escalation: Array.isArray(d.escalation) ? (d.escalation as ChessBoardEscalationStage[]).map((e) => ({ ...e })) : [],
            stagesEntered: Number(d.stagesEntered ?? 0),
            ...(d.keepsGoing ? { keepsGoing: { ...(d.keepsGoing as { stopWhenVariable: string }) } } : {}),
            ...(d.quickens
                ? { quickens: { ...(d.quickens as NonNullable<ChessBoardDirectorState['quickens']>) } }
                : {}),
        };
    },
});

/**
 * Change a running Chess Board director's tempo. Omitted values are kept; invalid ones are ignored. A new interval
 * reschedules the next activation from the last one, so speeding the board up takes effect at once. False when
 * there is no such chess director.
 */
export function setChessBoardTempo(
    engine: { directorManager: import('../DirectorManager').DirectorManager },
    directorId: string,
    tempo: Partial<ChessBoardTempo>,
): boolean {
    const state = engine.directorManager.getState(directorId, CHESS_BOARD_DIRECTOR);
    if (!state) return false;
    applyTempo(state, tempo);
    return true;
}

/** Read a Chess Board director's state (tests, debug, UI). */
export function getChessBoardDirectorState(
    engine: { directorManager: import('../DirectorManager').DirectorManager },
    directorId: string,
): Readonly<ChessBoardDirectorState> | undefined {
    return engine.directorManager.getState(directorId, CHESS_BOARD_DIRECTOR);
}
