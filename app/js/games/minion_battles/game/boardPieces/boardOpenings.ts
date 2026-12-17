/**
 * Opening books: a few well-known setups, written as Black's moves (the army at the top of the board, a8 top left)
 * in from-to squares. Only the side's own moves are listed: there is no white army, the party plays White. A
 * director plays the next book move while it is still legal and nothing better (a capture) is on, then leaves the
 * book. It is there to make the first moves look like chess, not to play it.
 */

import type { BoardBounds, BoardCell } from './boardTypes';

export interface BoardOpeningLine {
    name: string;
    /** Moves as `<from><to>` squares ("c7c5"), Black's side. */
    moves: readonly string[];
}

export const CHESS_OPENINGS: readonly BoardOpeningLine[] = [
    { name: 'Sicilian Dragon', moves: ['c7c5', 'd7d6', 'g8f6', 'g7g6', 'f8g7', 'b8c6', 'c8d7'] },
    { name: "King's Indian", moves: ['g8f6', 'g7g6', 'f8g7', 'd7d6', 'e7e5', 'b8c6', 'f6h5'] },
    { name: 'French Defence', moves: ['e7e6', 'd7d5', 'g8f6', 'f8e7', 'c7c5', 'b8c6', 'd8b6'] },
    { name: 'Caro-Kann', moves: ['c7c6', 'd7d5', 'c8f5', 'e7e6', 'b8d7', 'g8f6', 'f8d6'] },
    { name: 'Open Game', moves: ['e7e5', 'b8c6', 'g8f6', 'f8c5', 'd7d6', 'a7a6', 'c8g4'] },
];

function parseSquare(bounds: BoardBounds, sq: string, armyAtTop: boolean): BoardCell | null {
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq.slice(1));
    if (!(file >= 0 && file < bounds.files && rank >= 1 && rank <= bounds.ranks)) return null;
    // Rank 8 is the top row. An army at the bottom plays the line mirrored top to bottom.
    const rankFromTop = armyAtTop ? bounds.ranks - rank : rank - 1;
    return { col: bounds.col + file, row: bounds.row + rankFromTop };
}

/** Board cells of a book move, or null when it does not fit the board. */
export function resolveOpeningMove(
    bounds: BoardBounds,
    move: string,
    armyAtTop: boolean,
): { from: BoardCell; to: BoardCell } | null {
    if (move.length < 4) return null;
    const from = parseSquare(bounds, move.slice(0, 2), armyAtTop);
    const to = parseSquare(bounds, move.slice(2), armyAtTop);
    return from && to ? { from, to } : null;
}
