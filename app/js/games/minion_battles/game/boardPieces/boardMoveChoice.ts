/**
 * Move choice: lightweight "feels like chess" heuristics, shared by directors and a piece's own fallback AI.
 *
 * 1. A capture always wins (a piece with a line onto a hostile takes it).
 * 2. Otherwise a director may play its opening book.
 * 3. Otherwise a quiet move: closer to the nearest hostile (by the moveset's `advanceWeight`), with a bonus for a
 *    square that lines up a capture next turn, and a little seeded jitter so the board does not repeat itself.
 *
 * Deterministic: all randomness comes from the `rng` passed in (the engine's seeded RNG).
 */

import type { Unit } from '../units/Unit';
import type { BoardCell, BoardMovePlan } from './boardTypes';
import { isCapture, sameCell } from './boardTypes';
import type { BoardView } from './boardView';
import { generateBoardMoves, type BoardPieceSnapshot } from './boardMoves';
import { resolveOpeningMove, type BoardOpeningLine } from './boardOpenings';

/** Inclusive integer RNG (`generateRandomInteger`). */
export type BoardRng = (min: number, max: number) => number;

/** Base score of any capture; quiet moves stay well below it. */
export const BOARD_CAPTURE_SCORE = 1000;
/** Quiet move that would line up a capture next turn. */
export const BOARD_THREAT_BONUS = 20;
/** Most jitter points added to a quiet move. */
export const BOARD_QUIET_JITTER = 4;
/** A director picks its quiet move among pieces scoring within this much of the best. */
export const BOARD_QUIET_PICK_WINDOW = 8;

function dist(a: BoardCell, b: BoardCell): number {
    return Math.hypot(a.col - b.col, a.row - b.row);
}

function nearestHostileDist(view: BoardView, cell: BoardCell): number | null {
    let best: number | null = null;
    for (const h of view.hostiles) {
        const d = dist(cell, h.cell);
        if (best === null || d < best) best = d;
    }
    return best;
}

/** Score of one move (no jitter). Captures score `BOARD_CAPTURE_SCORE` and up. */
export function scoreBoardMove(view: BoardView, piece: BoardPieceSnapshot, plan: BoardMovePlan): number {
    if (isCapture(plan)) {
        // Prefer captures that land on the board over strikes into the margin, then cheaper attackers.
        return BOARD_CAPTURE_SCORE + (view.isSquare(plan.strike!) ? 10 : 0) - piece.moveset.ai.value * 0.1;
    }
    const before = nearestHostileDist(view, plan.from);
    const after = nearestHostileDist(view, plan.to);
    let score = before !== null && after !== null ? (before - after) * piece.moveset.ai.advanceWeight : 0;
    const next: BoardPieceSnapshot = { ...piece, cell: plan.to, hasMoved: true };
    if (generateBoardMoves(view, next).some(isCapture)) {
        score += piece.moveset.ai.advanceWeight > 0 ? BOARD_THREAT_BONUS : BOARD_THREAT_BONUS / 4;
    }
    return score;
}

export interface ScoredBoardMove {
    plan: BoardMovePlan;
    score: number;
}

/** The piece's best move (captures first, else the best quiet move with jitter), or null when it has none. */
export function chooseBoardMove(view: BoardView, piece: BoardPieceSnapshot, rng: BoardRng): ScoredBoardMove | null {
    let best: ScoredBoardMove | null = null;
    for (const plan of generateBoardMoves(view, piece)) {
        const base = scoreBoardMove(view, piece, plan);
        const score = isCapture(plan) ? base : base + rng(0, BOARD_QUIET_JITTER);
        if (!best || score > best.score) best = { plan, score };
    }
    return best;
}

/**
 * The quiet move that takes the piece furthest from its threats (a fleeing king): the largest distance to the nearest
 * threat, then the largest total distance, then generation order. Never a capture. Null with no threats or no quiet move.
 */
export function chooseFleeMove(view: BoardView, piece: BoardPieceSnapshot, threats: readonly BoardCell[]): BoardMovePlan | null {
    if (threats.length === 0) return null;
    let best: { plan: BoardMovePlan; nearest: number; total: number } | null = null;
    for (const plan of generateBoardMoves(view, piece)) {
        if (isCapture(plan)) continue;
        let nearest = Infinity;
        let total = 0;
        for (const t of threats) {
            const d = Math.hypot(plan.to.col - t.col, plan.to.row - t.row);
            nearest = Math.min(nearest, d);
            total += d;
        }
        if (!best || nearest > best.nearest || (nearest === best.nearest && total > best.total)) {
            best = { plan, nearest, total };
        }
    }
    return best?.plan ?? null;
}

/** A piece a director may activate. */
export interface BoardActivationCandidate {
    unit: Unit;
    snapshot: BoardPieceSnapshot;
}

/** Where a director is in its opening book. */
export interface BoardOpeningCursor {
    line: BoardOpeningLine;
    /** Next move index; advanced past moves that were played or no longer fit. */
    next: number;
    /** The book is written for the army at the top; false mirrors it. */
    armyAtTop: boolean;
}

export interface PickBoardActivationsArgs {
    candidates: readonly BoardActivationCandidate[];
    /** View for `mover` with `reserved` cells blocked (picks made earlier this activation). */
    makeView: (mover: Unit, reserved: readonly BoardCell[]) => BoardView;
    count: number;
    rng: BoardRng;
    opening?: BoardOpeningCursor | null;
    /** Avoid moving the same piece twice in a row for a quiet move when another can move. */
    lastMovedUnitId?: string | null;
}

export interface BoardActivationPick {
    unit: Unit;
    plan: BoardMovePlan;
    /** It came from the opening book. */
    fromBook: boolean;
}

function tryBookMove(
    cursor: BoardOpeningCursor,
    pool: readonly BoardActivationCandidate[],
    makeView: PickBoardActivationsArgs['makeView'],
    reserved: readonly BoardCell[],
): BoardActivationPick | null {
    while (cursor.next < cursor.line.moves.length) {
        const move = cursor.line.moves[cursor.next]!;
        cursor.next++;
        const anyView = pool[0] ? makeView(pool[0].unit, reserved) : null;
        const bounds = anyView?.bounds;
        if (!bounds) return null;
        const cells = resolveOpeningMove(bounds, move, cursor.armyAtTop);
        if (!cells) continue;
        const mover = pool.find((c) => sameCell(c.snapshot.cell, cells.from));
        if (!mover) continue;
        const view = makeView(mover.unit, reserved);
        const plan = generateBoardMoves(view, mover.snapshot).find((p) => !isCapture(p) && sameCell(p.to, cells.to));
        if (plan) return { unit: mover.unit, plan, fromBook: true };
    }
    return null;
}

/**
 * Pick up to `count` pieces to activate, each with its move. Each pick reserves its destination so later picks
 * avoid it, and each piece is picked at most once.
 */
export function pickBoardActivations(args: PickBoardActivationsArgs): BoardActivationPick[] {
    const picks: BoardActivationPick[] = [];
    const reserved: BoardCell[] = [];
    let pool = [...args.candidates];
    for (let i = 0; i < args.count && pool.length > 0; i++) {
        const scored: { cand: BoardActivationCandidate; move: ScoredBoardMove }[] = [];
        for (const cand of pool) {
            const move = chooseBoardMove(args.makeView(cand.unit, reserved), cand.snapshot, args.rng);
            if (move) scored.push({ cand, move });
        }
        let pick: BoardActivationPick | null = null;
        const captures = scored.filter((s) => isCapture(s.move.plan)).sort((a, b) => b.move.score - a.move.score);
        if (captures.length > 0) {
            const top = captures.filter((s) => s.move.score === captures[0]!.move.score);
            const chosen = top[args.rng(0, top.length - 1)]!;
            pick = { unit: chosen.cand.unit, plan: chosen.move.plan, fromBook: false };
        }
        if (!pick && args.opening) pick = tryBookMove(args.opening, pool, args.makeView, reserved);
        if (!pick && scored.length > 0) {
            let quiet = scored;
            if (args.lastMovedUnitId && quiet.length > 1) {
                quiet = quiet.filter((s) => s.cand.unit.id !== args.lastMovedUnitId);
            }
            const bestScore = Math.max(...quiet.map((s) => s.move.score));
            const window = quiet.filter((s) => s.move.score >= bestScore - BOARD_QUIET_PICK_WINDOW);
            const chosen = window[args.rng(0, window.length - 1)]!;
            pick = { unit: chosen.cand.unit, plan: chosen.move.plan, fromBook: false };
        }
        if (!pick) break;
        picks.push(pick);
        reserved.push(pick.plan.to);
        pool = pool.filter((c) => c.unit !== pick!.unit);
    }
    return picks;
}
