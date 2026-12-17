import { describe, expect, it } from 'vitest';
import type { FishingMinigameDef } from '../minigameTypes';
import { minigameSeed } from '../minigameRandom';
import { FISHING_REACH } from './fishingReach';
import type { FishingReachOffset } from '../minigameTypes';
import {
    createFishingBoard,
    fishingCaughtCount,
    fishingCaughtInOrder,
    fishingFishCount,
    fishingMaxPoints,
    fishingScore,
    isFishingDone,
    placeHook,
    type FishingBoardState,
    type FishingFish,
} from './fishingBoard';

const DEF: FishingMinigameDef = {
    kind: 'fishing',
    gridSize: 8,
    fish: [{ size: 'large', count: 6, points: 1 }],
    hooks: 3,
    hookReach: FISHING_REACH.plus,
    rewardPerPoint: { hunger: 5 },
};

/** A board with fish at exactly these tiles. */
function boardWith(
    cells: Array<[number, number]>,
    reach: readonly FishingReachOffset[] = FISHING_REACH.plus,
    hooksLeft = 3,
    size = 8,
): FishingBoardState {
    return {
        size,
        hooksLeft,
        hooks: [],
        reach,
        fish: cells.map(([col, row], id): FishingFish => ({ id, col, row, size: 'large', points: 1, caught: false, facing: 1 })),
    };
}

function at(state: FishingBoardState, id: number): [number, number] {
    const f = state.fish.find((x) => x.id === id)!;
    return [f.col, f.row];
}

describe('createFishingBoard', () => {
    it('lays out the same board for the same seed, and a different one for another seed', () => {
        const a = createFishingBoard(DEF, 'go_fishing');
        const b = createFishingBoard(DEF, 'go_fishing');
        const c = createFishingBoard(DEF, 'another_mission');
        expect(b).toEqual(a);
        expect(c.fish.map((f) => [f.col, f.row])).not.toEqual(a.fish.map((f) => [f.col, f.row]));
    });

    it('scatters every fish on distinct tiles inside the grid, with every hook unused', () => {
        const board = createFishingBoard(DEF, 'go_fishing');
        expect(board.size).toBe(8);
        expect(board.hooksLeft).toBe(3);
        expect(board.fish).toHaveLength(6);
        const keys = new Set(board.fish.map((f) => `${f.col},${f.row}`));
        expect(keys.size).toBe(6);
        for (const f of board.fish) {
            expect(f.col).toBeGreaterThanOrEqual(0);
            expect(f.col).toBeLessThan(8);
            expect(f.row).toBeGreaterThanOrEqual(0);
            expect(f.row).toBeLessThan(8);
            expect(f.caught).toBe(false);
        }
    });
});

describe('placeHook', () => {
    it('catches fish on the hook tile and its four cardinal neighbours, not diagonals', () => {
        // 0 on the hook, 1-4 north / south / east / west, 5 diagonal, 6 two tiles away.
        const board = boardWith([[3, 3], [3, 2], [3, 4], [4, 3], [2, 3], [4, 4], [5, 3]]);
        const next = placeHook(board, 3, 3);
        expect(next.fish.filter((f) => f.caught).map((f) => f.id)).toEqual([0, 1, 2, 3, 4]);
        expect(next.fish.find((f) => f.id === 1)!.caughtByHook).toBe(0);
        expect(fishingCaughtCount(next)).toBe(5);
        // The diagonal fish was not caught: it swims away diagonally.
        expect(at(next, 5)).toEqual([5, 5]);
    });

    it('with a vertical 1x3 reach, catches only the hook tile and the tiles directly above and below it', () => {
        // 0 on the hook, 1 above, 2 below, 3 east, 4 two tiles above.
        const board = boardWith([[3, 3], [3, 2], [3, 4], [4, 3], [3, 1]], FISHING_REACH.verticalLine3);
        const next = placeHook(board, 3, 3);
        expect(next.fish.filter((f) => f.caught).map((f) => f.id)).toEqual([0, 1, 2]);
        expect(at(next, 3)).toEqual([5, 3]);
        expect(at(next, 4)).toEqual([3, 0]);
    });

    it('moves every other fish one tile straight away from the hook', () => {
        const board = boardWith([[5, 3], [3, 0], [6, 6], [0, 5]]);
        const next = placeHook(board, 3, 3);
        expect(at(next, 0)).toEqual([6, 3]); // east
        expect(at(next, 1)).toEqual([3, 0]); // north, already on the edge
        expect(at(next, 2)).toEqual([7, 7]); // diagonal
        expect(at(next, 3)).toEqual([0, 6]); // south-west, slides along the west edge
    });

    it('leaves a fish in place when the tile it would swim into stays taken', () => {
        // Fish 1 is on the edge (cannot move further east); fish 0 wants its tile.
        const board = boardWith([[6, 3], [7, 3]]);
        const next = placeHook(board, 4, 3);
        expect(at(next, 1)).toEqual([7, 3]);
        expect(at(next, 0)).toEqual([6, 3]);
    });

    it('lets a fish follow into a tile the fish ahead of it just left', () => {
        const board = boardWith([[5, 3], [6, 3]]);
        const next = placeHook(board, 3, 3);
        expect(at(next, 1)).toEqual([7, 3]);
        expect(at(next, 0)).toEqual([6, 3]);
    });

    it('faces a fish the way it swam', () => {
        const board = boardWith([[1, 3]]);
        expect(placeHook(board, 4, 3).fish[0]!.facing).toBe(-1);
    });

    it('spends a hook per placement and does nothing once they are gone or off the board', () => {
        let board = createFishingBoard(DEF, 'go_fishing');
        expect(placeHook(board, -1, 0)).toBe(board);
        expect(placeHook(board, 8, 0)).toBe(board);
        board = placeHook(board, 0, 0);
        board = placeHook(board, 7, 7);
        expect(isFishingDone(board)).toBe(false);
        board = placeHook(board, 4, 4);
        expect(board.hooksLeft).toBe(0);
        expect(board.hooks).toHaveLength(3);
        expect(isFishingDone(board)).toBe(true);
        expect(placeHook(board, 2, 2)).toBe(board);
    });

    it('never catches more fish than the board holds', () => {
        let board = createFishingBoard({ ...DEF, hooks: 64 }, 'go_fishing');
        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 8; col++) board = placeHook(board, col, row);
        }
        expect(fishingCaughtCount(board)).toBeLessThanOrEqual(fishingFishCount(DEF));
    });
});

describe('minigameSeed', () => {
    it('salts the mission id, so a new salt deals a new board for the same mission', () => {
        expect(minigameSeed('go_fishing', {})).toBe('go_fishing');
        const unsalted = createFishingBoard(DEF, minigameSeed('go_fishing', {}));
        const salted = createFishingBoard(DEF, minigameSeed('go_fishing', { seedSalt: '4' }));
        expect(createFishingBoard(DEF, minigameSeed('go_fishing', { seedSalt: '4' }))).toEqual(salted);
        expect(salted.fish.map((f) => [f.col, f.row])).not.toEqual(unsalted.fish.map((f) => [f.col, f.row]));
    });
});

describe('fish sizes', () => {
    const MIXED: FishingMinigameDef = {
        ...DEF,
        fish: [
            { size: 'large', count: 3, points: 4 },
            { size: 'small', count: 3, points: 2 },
        ],
    };

    it('scatters each size group with its points, and sums the most points the board can give', () => {
        const board = createFishingBoard(MIXED, 'go_fishing');
        expect(board.fish.filter((f) => f.size === 'large' && f.points === 4)).toHaveLength(3);
        expect(board.fish.filter((f) => f.size === 'small' && f.points === 2)).toHaveLength(3);
        expect(fishingFishCount(MIXED)).toBe(6);
        expect(fishingMaxPoints(MIXED)).toBe(18);
    });

    it('scores the points of the fish caught, listed in catch order', () => {
        const board: FishingBoardState = {
            ...boardWith([[0, 0], [7, 7], [4, 4]]),
            fish: [
                { id: 0, col: 0, row: 0, size: 'small', points: 2, caught: false, facing: 1 },
                { id: 1, col: 7, row: 7, size: 'large', points: 4, caught: false, facing: 1 },
                { id: 2, col: 4, row: 4, size: 'large', points: 4, caught: false, facing: 1 },
            ],
        };
        let next = placeHook(board, 7, 7);
        next = placeHook(next, 0, 0);
        expect(fishingScore(next)).toBe(6);
        expect(fishingCaughtInOrder(next).map((f) => f.size)).toEqual(['large', 'small']);
    });
});
