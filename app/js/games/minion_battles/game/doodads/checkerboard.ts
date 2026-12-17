/**
 * Checkerboard doodads: one `ChessSquareLight` / `ChessSquareDark` per cell of a board.
 */

import type { DoodadPlacement } from '../managers/DoodadManager';

export const CHESS_SQUARE_LIGHT_ID = 'ChessSquareLight';
export const CHESS_SQUARE_DARK_ID = 'ChessSquareDark';

/** True for a light square: chess convention, the top-left square (a8 from white's side) is light. */
export function isLightSquare(fileIndex: number, rankIndex: number): boolean {
    return (fileIndex + rankIndex) % 2 === 0;
}

/**
 * Square doodads for a `files` x `ranks` board whose top-left square is `topLeft` (cells in the same
 * space as `topLeft`, e.g. mission-global). Row by row from the top; tied to their floor like the defs.
 */
export function checkerboardDoodads(
    topLeft: { col: number; row: number },
    files = 8,
    ranks = 8,
): DoodadPlacement[] {
    const squares: DoodadPlacement[] = [];
    for (let rank = 0; rank < ranks; rank++) {
        for (let file = 0; file < files; file++) {
            squares.push({
                defId: isLightSquare(file, rank) ? CHESS_SQUARE_LIGHT_ID : CHESS_SQUARE_DARK_ID,
                col: topLeft.col + file,
                row: topLeft.row + rank,
            });
        }
    }
    return squares;
}
