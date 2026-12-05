import { describe, it, expect } from 'vitest';
import { evaluateVictoryCondition, type MissionConditionContext } from './missionConditions';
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
