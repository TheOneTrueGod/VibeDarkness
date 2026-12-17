/**
 * Formations: where each piece of a group goes round an anchor piece (a king calling in reinforcements). Slots are
 * relative to the anchor's facing (`BoardFormationSlot`); a slot whose square is off the board, blocked or taken goes
 * to the nearest free square instead, so a formation still fits round a piece in a corner or on an edge.
 * Pure and deterministic (no RNG).
 */

import type { BoardCell, BoardFormationSlot, BoardVector } from './boardTypes';
import { cellKey } from './boardTypes';

/** Squares searched outward from a slot before it gives up (Chebyshev rings). */
export const BOARD_FORMATION_SEARCH_RINGS = 8;

/** The anchor's right hand when facing `forward` (y down: facing down the board, right is west). */
export function boardRightOf(forward: BoardVector): BoardVector {
    return { dc: 0 - forward.dr, dr: forward.dc };
}

/** The square a slot asks for: `forward` ahead of the anchor and `right` to its right. */
export function formationSlotCell(anchor: BoardCell, forward: BoardVector, slot: Pick<BoardFormationSlot, 'forward' | 'right'>): BoardCell {
    const right = boardRightOf(forward);
    return {
        col: anchor.col + forward.dc * slot.forward + right.dc * slot.right,
        row: anchor.row + forward.dr * slot.forward + right.dr * slot.right,
    };
}

/**
 * One square per slot, in slot order (null when nothing free is in reach). `isFree` says whether a piece may stand
 * on a square now (on the board, walkable, empty); the anchor's own square and squares given to earlier slots are
 * never used. Slots whose own square is free keep it; then each blocked slot, in order, takes the free square nearest
 * it (then the one nearest the anchor, then top-left first).
 */
export function placeBoardFormation(
    anchor: BoardCell,
    forward: BoardVector,
    slots: readonly Pick<BoardFormationSlot, 'forward' | 'right'>[],
    isFree: (cell: BoardCell) => boolean,
): (BoardCell | null)[] {
    const taken = new Set<string>([cellKey(anchor)]);
    const open = (c: BoardCell) => !taken.has(cellKey(c)) && isFree(c);
    const wanted = slots.map((slot) => formationSlotCell(anchor, forward, slot));
    const placed: (BoardCell | null)[] = wanted.map((want) => {
        if (!open(want)) return null;
        taken.add(cellKey(want));
        return want;
    });
    return placed.map((exact, i) => {
        if (exact) return exact;
        const want = wanted[i]!;
        let cell: BoardCell | null = null;
        for (let ring = 1; !cell && ring <= BOARD_FORMATION_SEARCH_RINGS; ring++) {
            const candidates: BoardCell[] = [];
            for (let dr = -ring; dr <= ring; dr++) {
                for (let dc = -ring; dc <= ring; dc++) {
                    if (Math.max(Math.abs(dc), Math.abs(dr)) !== ring) continue;
                    const c = { col: want.col + dc, row: want.row + dr };
                    if (open(c)) candidates.push(c);
                }
            }
            const d2 = (a: BoardCell, b: BoardCell) => (a.col - b.col) ** 2 + (a.row - b.row) ** 2;
            candidates.sort((a, b) => d2(a, want) - d2(b, want) || d2(a, anchor) - d2(b, anchor) || a.row - b.row || a.col - b.col);
            cell = candidates[0] ?? null;
        }
        if (cell) taken.add(cellKey(cell));
        return cell;
    });
}
