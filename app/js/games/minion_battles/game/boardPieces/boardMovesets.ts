/**
 * Moveset presets. The chess set is the first user; a new grid-moving piece (a "camel" that leaps 3-1, a "wazir"
 * that steps orthogonally) is one more entry here.
 */

import type { BoardMovesetDef, BoardMovesetId, BoardVector } from './boardTypes';

const ORTHOGONAL: readonly BoardVector[] = [
    { dc: 0, dr: -1 },
    { dc: 1, dr: 0 },
    { dc: 0, dr: 1 },
    { dc: -1, dr: 0 },
];

const DIAGONAL: readonly BoardVector[] = [
    { dc: 1, dr: -1 },
    { dc: 1, dr: 1 },
    { dc: -1, dr: 1 },
    { dc: -1, dr: -1 },
];

const KNIGHT_JUMPS: readonly BoardVector[] = [
    { dc: 1, dr: -2 },
    { dc: 2, dr: -1 },
    { dc: 2, dr: 1 },
    { dc: 1, dr: 2 },
    { dc: -1, dr: 2 },
    { dc: -2, dr: 1 },
    { dc: -2, dr: -1 },
    { dc: -1, dr: -2 },
];

/** Slide limit when a board does not bound it (a piece loose on an open map). */
export const BOARD_SLIDE_MAX_STEPS = 7;

export const BOARD_MOVESETS: Readonly<Record<BoardMovesetId, BoardMovesetDef>> = {
    pawn: {
        id: 'pawn',
        name: 'Pawn',
        notationLetter: '',
        vectors: [],
        maxSteps: 1,
        leaps: false,
        pawn: { doubleStepFirstMove: true },
        travel: 'step',
        ai: { advanceWeight: 6, value: 1 },
    },
    knight: {
        id: 'knight',
        name: 'Knight',
        notationLetter: 'N',
        vectors: KNIGHT_JUMPS,
        maxSteps: 1,
        leaps: true,
        travel: 'leap',
        ai: { advanceWeight: 8, value: 3 },
    },
    bishop: {
        id: 'bishop',
        name: 'Bishop',
        notationLetter: 'B',
        vectors: DIAGONAL,
        maxSteps: BOARD_SLIDE_MAX_STEPS,
        leaps: false,
        travel: 'glide',
        ai: { advanceWeight: 5, value: 3 },
    },
    rook: {
        id: 'rook',
        name: 'Rook',
        notationLetter: 'R',
        vectors: ORTHOGONAL,
        maxSteps: BOARD_SLIDE_MAX_STEPS,
        leaps: false,
        travel: 'slide',
        ai: { advanceWeight: 4, value: 5 },
    },
    queen: {
        id: 'queen',
        name: 'Queen',
        notationLetter: 'Q',
        vectors: [...ORTHOGONAL, ...DIAGONAL],
        maxSteps: BOARD_SLIDE_MAX_STEPS,
        leaps: false,
        travel: 'glide',
        ai: { advanceWeight: 5, value: 9 },
    },
    king: {
        id: 'king',
        name: 'King',
        notationLetter: 'K',
        vectors: [...ORTHOGONAL, ...DIAGONAL],
        maxSteps: 1,
        leaps: false,
        travel: 'step',
        // The king keeps back, and only steps out to strike something that comes next to it.
        ai: { advanceWeight: -3, value: 20 },
    },
};

export function getBoardMoveset(id: BoardMovesetId | string | undefined): BoardMovesetDef | undefined {
    return id ? BOARD_MOVESETS[id as BoardMovesetId] : undefined;
}
