/**
 * Move generation for board pieces: every legal move a piece has on a `BoardView`, chess style.
 *
 * - Sliders and steppers walk each vector square by square up to `maxSteps`, stopping at the first blocker
 *   (no move there) or hostile (a capture of it, then stop). Leapers (`leaps`) land straight on the end cell.
 * - Pawns step forward (two on the first move), never capture forward, and capture one diagonal forward.
 * - A capture of a hostile on a strike-only cell (off the board) ends on the last square before it; a leaper or a
 *   pawn strikes it from where it stands.
 */

import type { BoardBounds, BoardCell, BoardMovePlan, BoardMovesetDef, BoardVector } from './boardTypes';
import { sameCell } from './boardTypes';
import type { BoardView } from './boardView';

export interface BoardPieceSnapshot {
    cell: BoardCell;
    moveset: BoardMovesetDef;
    /** Pawn forward. Required for pawns; ignored otherwise. */
    forward: BoardVector | null;
    hasMoved: boolean;
}

function add(c: BoardCell, v: BoardVector, n = 1): BoardCell {
    return { col: c.col + v.dc * n, row: c.row + v.dr * n };
}

/** Algebraic square name ("e4") of a cell on a bounded board (a8 top left), or '' off it. */
export function squareName(bounds: BoardBounds | undefined, cell: BoardCell): string {
    if (!bounds) return '';
    const file = cell.col - bounds.col;
    const rankFromTop = cell.row - bounds.row;
    if (file < 0 || file >= bounds.files || rankFromTop < 0 || rankFromTop >= bounds.ranks) return '';
    return `${String.fromCharCode(97 + file)}${bounds.ranks - rankFromTop}`;
}

/** Notation for a move ("Nf6", "exd5", "Rxa1"); '' without board coordinates. */
export function moveNotation(
    bounds: BoardBounds | undefined,
    moveset: BoardMovesetDef,
    plan: Pick<BoardMovePlan, 'from' | 'to' | 'strike'>,
): string {
    const target = plan.strike ?? plan.to;
    const dest = squareName(bounds, target) || squareName(bounds, plan.to);
    if (!dest) return '';
    const captures = plan.strike != null;
    if (moveset.pawn) {
        return captures ? `${squareName(bounds, plan.from).charAt(0)}x${dest}` : dest;
    }
    return `${moveset.notationLetter}${captures ? 'x' : ''}${dest}`;
}

function makePlan(
    view: BoardView,
    piece: BoardPieceSnapshot,
    to: BoardCell,
    path: BoardCell[],
    strike?: BoardCell,
): BoardMovePlan {
    const plan: BoardMovePlan = { from: piece.cell, to, path, notation: '' };
    if (strike) plan.strike = strike;
    plan.notation = moveNotation(view.bounds, piece.moveset, plan);
    return plan;
}

/**
 * A capture of the hostile on `strike`, reached along `path` (squares before it, in order). Ends on the struck
 * square when it is a square; otherwise on the last square of `path` (or in place).
 */
function capturePlan(view: BoardView, piece: BoardPieceSnapshot, path: BoardCell[], strike: BoardCell): BoardMovePlan {
    if (view.isSquare(strike)) return makePlan(view, piece, strike, [...path, strike], strike);
    const to = path.length > 0 ? path[path.length - 1]! : piece.cell;
    return makePlan(view, piece, to, path, strike);
}

function pawnMoves(view: BoardView, piece: BoardPieceSnapshot): BoardMovePlan[] {
    const f = piece.forward;
    if (!f) return [];
    const out: BoardMovePlan[] = [];
    const one = add(piece.cell, f);
    if (view.isSquare(one) && view.occupantAt(one) === null) {
        out.push(makePlan(view, piece, one, [one]));
        const two = add(piece.cell, f, 2);
        if (piece.moveset.pawn?.doubleStepFirstMove && !piece.hasMoved && view.isSquare(two) && view.occupantAt(two) === null) {
            out.push(makePlan(view, piece, two, [one, two]));
        }
    }
    // Diagonals forward: the forward step plus one square to either side of it.
    const sides: BoardVector[] = [
        { dc: f.dr, dr: f.dc },
        { dc: -f.dr, dr: -f.dc },
    ];
    for (const s of sides) {
        const diag = add(one, s);
        if (!view.isStrikeCell(diag)) continue;
        if (view.occupantAt(diag)?.kind === 'hostile') out.push(capturePlan(view, piece, [], diag));
    }
    return out;
}

/** Every move `piece` has on `view`. */
export function generateBoardMoves(view: BoardView, piece: BoardPieceSnapshot): BoardMovePlan[] {
    if (piece.moveset.pawn) return pawnMoves(view, piece);
    const out: BoardMovePlan[] = [];
    for (const v of piece.moveset.vectors) {
        const path: BoardCell[] = [];
        for (let step = 1; step <= piece.moveset.maxSteps; step++) {
            const c = add(piece.cell, v, step);
            if (!view.isStrikeCell(c)) break;
            const occ = view.occupantAt(c);
            if (occ?.kind === 'hostile') {
                out.push(capturePlan(view, piece, piece.moveset.leaps ? [] : path, c));
                break;
            }
            if (occ || !view.isSquare(c)) break;
            const toPath = piece.moveset.leaps ? [c] : [...path, c];
            out.push(makePlan(view, piece, c, toPath));
            path.push(c);
        }
    }
    return out;
}

/**
 * Re-check a planned move against the board as it is now (things moved during the telegraph). A slide stops at
 * the first hostile now standing in its path and strikes it, or just before anything else now in the way; a leap
 * whose landing square is now taken by a non-hostile is called off. Returns null when nothing is left to play.
 * A changed plan comes back with empty `notation` (recompute it with `moveNotation`).
 */
export function revalidateBoardMove(view: BoardView, plan: BoardMovePlan, leaps: boolean): BoardMovePlan | null {
    const kept: BoardCell[] = [];
    const steps = leaps ? [plan.to] : plan.path;
    for (const c of steps) {
        const occ = view.occupantAt(c);
        if (occ?.kind === 'hostile') {
            return { from: plan.from, to: c, path: [...kept, c], strike: c, notation: '' };
        }
        if (occ) break;
        kept.push(c);
    }
    const reachedEnd = kept.length === steps.length;
    if (reachedEnd) {
        // The struck cell (off-board capture) may have emptied: the move still plays and strikes the empty cell.
        return plan;
    }
    if (leaps || kept.length === 0) return null;
    const to = kept[kept.length - 1]!;
    return sameCell(to, plan.from) ? null : { from: plan.from, to, path: kept, notation: '' };
}
