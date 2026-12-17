/**
 * Board pieces: units that move square to square like chess pieces (see `./AGENTS.md`).
 *
 * Plain data shared by the move generator, the move chooser, the `boardPiece` unit component, the Board Move
 * ability and directors. No engine imports here.
 */

import type { EnemySpawnDef } from '../../storylines/types';

/** A terrain grid cell (mission-global). */
export interface BoardCell {
    col: number;
    row: number;
}

/** One step direction in cells. */
export interface BoardVector {
    dc: number;
    dr: number;
}

/**
 * How the Board Move cast carries the piece from square to square (the look of the move; the rules are the
 * moveset's). `step`: a short heavy hop. `slide`: grinds along the ground in a straight line. `leap`: a high arc
 * that ignores what is in between. `glide`: floats just above the board, leaving afterimages.
 */
export type BoardTravelStyle = 'step' | 'slide' | 'leap' | 'glide';

export type BoardMovesetId = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

/** How a piece moves and captures. Movesets are data: a new kind of piece is a new entry, not new code. */
export interface BoardMovesetDef {
    id: BoardMovesetId;
    /** Display name ("Knight"). */
    name: string;
    /** Algebraic notation letter ("N"); empty for pawns. */
    notationLetter: string;
    /** Directions it moves and captures along (ignored for pawns, which use `pawn`). */
    vectors: readonly BoardVector[];
    /** Most squares along one vector: 1 for leapers and the king, the board's size for sliders. */
    maxSteps: number;
    /** Jumps straight to the end square: nothing in between blocks it (the knight). */
    leaps: boolean;
    /**
     * Pawn rules: moves one square forward (two on its first move when `doubleStepFirstMove`), never captures
     * forward, captures one square diagonally forward. "Forward" is the piece's `forward` (`boardPiece` state).
     */
    pawn?: { doubleStepFirstMove: boolean };
    travel: BoardTravelStyle;
    /** Move-choice tuning (see `boardMoveChoice.ts`). */
    ai: {
        /** Points per cell closer to the nearest hostile a quiet move ends. Negative keeps the piece back. */
        advanceWeight: number;
        /** Rough material value; a director favours its cheaper pieces for quiet moves. */
        value: number;
    };
}

/**
 * One planned move. `to` is where the piece ends; `strike` (when set) is the cell it hits. A capture on a square
 * ends on the struck square (`to === strike`). A capture of a hostile standing just off the board (a strike-only
 * cell, e.g. the moat round a chessboard) ends on the last square before it, or stays put for a leaper.
 */
export interface BoardMovePlan {
    from: BoardCell;
    to: BoardCell;
    strike?: BoardCell;
    /** Squares passed through in order, excluding `from` and including `to` (just `[to]` for a leap). */
    path: BoardCell[];
    /** Algebraic notation ("Nf6", "Bxc4") when the board has coordinates; else empty. */
    notation: string;
}

/** A board's square area (mission-global top-left cell), for notation and director bounds. */
export interface BoardBounds {
    col: number;
    row: number;
    files: number;
    ranks: number;
}

/**
 * One piece of a formation, placed relative to an anchor piece and its facing: `forward` squares ahead of it (negative
 * = behind) and `right` squares to its right (negative = left). Facing down the board, right is the board's west.
 */
export interface BoardFormationSlot {
    spawn: EnemySpawnDef;
    forward: number;
    right: number;
}

/**
 * A piece's last stand: the first hit that would kill it leaves it at 1 HP instead. It turns invulnerable for
 * `invulnerableSec` (tick time; never ending before the reinforcements arrive), plays `fleeMoves` moves in a row away
 * from its enemies (each telegraphed for `fleeLeadSec`, world time), then calls in `reinforcements` round itself.
 * Once over, the next lethal hit kills it.
 */
export interface BoardLastStandDef {
    invulnerableSec: number;
    fleeMoves: number;
    /** Telegraph per flee move (world seconds). Default `BOARD_LAST_STAND_FLEE_LEAD_SEC`. */
    fleeLeadSec?: number;
    reinforcements: readonly BoardFormationSlot[];
}

/** Default telegraph of a last-stand flee move: short, so the moves come in quick succession. */
export const BOARD_LAST_STAND_FLEE_LEAD_SEC = 0.3;

export function sameCell(a: BoardCell, b: BoardCell): boolean {
    return a.col === b.col && a.row === b.row;
}

export function cellKey(c: BoardCell): string {
    return `${c.col},${c.row}`;
}

export function isCapture(plan: BoardMovePlan): boolean {
    return plan.strike != null;
}
