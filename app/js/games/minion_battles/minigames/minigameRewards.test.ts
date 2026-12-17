import { describe, expect, it } from 'vitest';
import type { FishingMinigameDef } from './minigameTypes';
import { FISHING_REACH } from './fishing/fishingReach';
import { clampMinigameScore, minigameMaxScore, minigameRewardDelta } from './minigameRewards';

const DEF: FishingMinigameDef = {
    kind: 'fishing',
    gridSize: 8,
    fish: [{ size: 'large', count: 6, points: 1 }],
    hooks: 3,
    hookReach: FISHING_REACH.plus,
    rewardPerPoint: { hunger: 5 },
};

describe('minigame rewards', () => {
    it('pays rewardPerPoint for each point', () => {
        expect(minigameRewardDelta(DEF, 1)).toEqual({ hunger: 5 });
        expect(minigameRewardDelta(DEF, 4)).toEqual({ hunger: 20 });
    });

    it('caps the score at the fish on the board', () => {
        expect(minigameMaxScore(DEF)).toBe(6);
        expect(minigameRewardDelta(DEF, 99)).toEqual({ hunger: 30 });
    });

    it('pays nothing for no points or a bad score', () => {
        expect(minigameRewardDelta(DEF, 0)).toBeUndefined();
        expect(minigameRewardDelta(DEF, -3)).toBeUndefined();
        expect(clampMinigameScore(DEF, Number.NaN)).toBe(0);
        expect(clampMinigameScore(DEF, 2.7)).toBe(2);
    });
});
