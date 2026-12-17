import { describe, expect, it } from 'vitest';
import { boardRightOf, formationSlotCell, placeBoardFormation } from './boardFormation';
import { cellKey, type BoardCell } from './boardTypes';

/** The king's guard: rooks either side, three pawns in front, the queen behind. */
const GUARD = [
    { forward: 0, right: -1 },
    { forward: 0, right: 1 },
    { forward: 1, right: -1 },
    { forward: 1, right: 0 },
    { forward: 1, right: 1 },
    { forward: -1, right: 0 },
];
const DOWN = { dc: 0, dr: 1 };
const board = (c: BoardCell) => c.col >= 0 && c.row >= 0 && c.col < 8 && c.row < 8;

describe('board formations', () => {
    it('lays slots out by the anchor facing (facing down the board, right is west)', () => {
        expect(boardRightOf(DOWN)).toEqual({ dc: -1, dr: 0 });
        expect(boardRightOf({ dc: 1, dr: 0 })).toEqual({ dc: 0, dr: 1 });
        expect(formationSlotCell({ col: 4, row: 4 }, DOWN, { forward: 1, right: 0 })).toEqual({ col: 4, row: 5 });
        expect(formationSlotCell({ col: 4, row: 4 }, DOWN, { forward: -1, right: 0 })).toEqual({ col: 4, row: 3 });
        expect(formationSlotCell({ col: 4, row: 4 }, DOWN, { forward: 0, right: 1 })).toEqual({ col: 3, row: 4 });
    });

    it('places every slot on its own square in open ground', () => {
        const cells = placeBoardFormation({ col: 4, row: 4 }, DOWN, GUARD, board);
        expect(cells).toEqual([
            { col: 5, row: 4 },
            { col: 3, row: 4 },
            { col: 5, row: 5 },
            { col: 4, row: 5 },
            { col: 3, row: 5 },
            { col: 4, row: 3 },
        ]);
    });

    it('fits the whole formation on the board round a king in a corner, on distinct free squares', () => {
        const anchor = { col: 0, row: 7 }; // bottom-left corner, facing down (off the board)
        const blocked = new Set([cellKey({ col: 1, row: 6 })]);
        const cells = placeBoardFormation(anchor, DOWN, GUARD, (c) => board(c) && !blocked.has(cellKey(c)));
        expect(cells.every((c) => c != null)).toBe(true);
        const keys = cells.map((c) => cellKey(c!));
        expect(new Set(keys).size).toBe(GUARD.length);
        for (const c of cells) {
            expect(board(c!)).toBe(true);
            expect(cellKey(c!)).not.toBe(cellKey(anchor));
            expect(blocked.has(cellKey(c!))).toBe(false);
            // Still gathered round the king.
            expect(Math.max(Math.abs(c!.col - anchor.col), Math.abs(c!.row - anchor.row))).toBeLessThanOrEqual(3);
        }
        // The free slots keep their own squares: the rook to the king's left (east) and the queen behind (north).
        expect(cells[0]).toEqual({ col: 1, row: 7 });
        expect(cells[5]).toEqual({ col: 0, row: 6 });
    });

    it('gives null to a slot with nothing free in reach', () => {
        const cells = placeBoardFormation({ col: 0, row: 0 }, DOWN, GUARD, () => false);
        expect(cells.every((c) => c === null)).toBe(true);
    });
});
