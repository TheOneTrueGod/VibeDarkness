import { describe, it, expect } from 'vitest';
import { evaluateVictoryCondition, isProgressAtLeast, type MissionConditionContext } from './missionConditions';
import type { SpecialTile } from '../specialTiles/SpecialTile';

function crystal(i: number, awake: boolean, hp = 1): SpecialTile {
    return { id: `c${i}`, defId: 'CorruptedCrystal', col: i, row: 0, hp, maxHp: 1, dormant: !awake };
}

function ctx(specialTiles: SpecialTile[]): MissionConditionContext {
    return { units: [], specialTiles } as unknown as MissionConditionContext;
}

describe('specialTilesActiveAtLeast', () => {
    const cond = (count: number) => ({ type: 'specialTilesActiveAtLeast' as const, defId: 'CorruptedCrystal', count });

    it('counts awake standing tiles of the def against the threshold', () => {
        const tiles = [crystal(0, true), crystal(1, false), crystal(2, true)];
        expect(evaluateVictoryCondition(ctx(tiles), cond(1))).toBe(true);
        expect(evaluateVictoryCondition(ctx(tiles), cond(2))).toBe(true);
        expect(evaluateVictoryCondition(ctx(tiles), cond(3))).toBe(false);
    });

    it('ignores destroyed tiles and other defs', () => {
        const tiles = [crystal(0, true, 0), { ...crystal(1, true), defId: 'WallCrystal' }];
        expect(evaluateVictoryCondition(ctx(tiles), cond(1))).toBe(false);
    });
});

describe('objectiveProgressAtLeast', () => {
    const cond = (fraction: number) => ({ type: 'objectiveProgressAtLeast' as const, objectiveId: 'lights', fraction });
    const withProgress = (progress: { current: number; total: number } | null): MissionConditionContext =>
        ({ units: [], getObjectiveProgress: (id: string) => (id === 'lights' ? progress : null) }) as unknown as MissionConditionContext;

    it('holds once the objective has reached that share of its total', () => {
        expect(evaluateVictoryCondition(withProgress({ current: 5, total: 12 }), cond(0.5))).toBe(false);
        expect(evaluateVictoryCondition(withProgress({ current: 6, total: 12 }), cond(0.5))).toBe(true);
        expect(evaluateVictoryCondition(withProgress({ current: 9, total: 12 }), cond(0.75))).toBe(true);
        expect(evaluateVictoryCondition(withProgress({ current: 11, total: 12 }), cond(1))).toBe(false);
        expect(evaluateVictoryCondition(withProgress({ current: 12, total: 12 }), cond(1))).toBe(true);
    });

    it('is false with no progress, a zero total, or no progress lookup', () => {
        expect(evaluateVictoryCondition(withProgress(null), cond(0))).toBe(false);
        expect(evaluateVictoryCondition(withProgress({ current: 0, total: 0 }), cond(0))).toBe(false);
        expect(evaluateVictoryCondition(ctx([]), cond(0))).toBe(false);
    });

    it('tolerates float error at the threshold', () => {
        expect(isProgressAtLeast({ current: 7, total: 10 }, 0.7)).toBe(true);
        expect(isProgressAtLeast({ current: 3, total: 10 }, 0.3)).toBe(true);
    });
});
