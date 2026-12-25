import { describe, expect, it, vi } from 'vitest';
import { getEnemyHealthMultiplier } from '../../constants/enemyConstants';
import { despawnIfMasterGone } from './boundUnits';
import { enemyHealthMultiplierFor } from './enemyHealthScaling';
import type { Unit } from './Unit';

// Test-only defs, so the mechanics don't depend on which authored units use them.
vi.mock('./unit_defs/unitDef', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./unit_defs/unitDef')>();
    const testDefs: Record<string, object> = {
        test_fixed: { bodyColor: 0, fixedHealth: true },
        test_per_player: { bodyColor: 0, hp: 400, healthPerPlayer: 200 },
        test_stand_in: { bodyColor: 0, standsInFor: 'test_master' },
    };
    return {
        ...actual,
        getUnitDefEntry: (id: Parameters<typeof actual.getUnitDefEntry>[0]) =>
            testDefs[id] ?? actual.getUnitDefEntry(id),
    };
});

function fakeUnit(characterId: string, alive = true): Unit {
    return { id: characterId, characterId, teamId: 'enemy', isAlive: () => alive } as unknown as Unit;
}

describe('enemyHealthMultiplierFor', () => {
    it('scales a normal unit by player count', () => {
        expect(enemyHealthMultiplierFor('slime', 1)).toBe(1);
        expect(enemyHealthMultiplierFor('slime', 4)).toBe(getEnemyHealthMultiplier(4));
    });

    it('never scales a fixed-health unit', () => {
        expect(enemyHealthMultiplierFor('test_fixed', 1)).toBe(1);
        expect(enemyHealthMultiplierFor('test_fixed', 4)).toBe(1);
    });

    it('adds healthPerPlayer for each player instead of the shared multiplier', () => {
        for (const [players, hp] of [[1, 600], [2, 800], [4, 1200]] as const) {
            expect(400 * enemyHealthMultiplierFor('test_per_player', players)).toBeCloseTo(hp);
        }
    });
});

describe('despawnIfMasterGone with stand-ins', () => {
    const run = (others: Unit[]) => {
        const bound = fakeUnit('test_bound');
        const faded = despawnIfMasterGone(bound, { getUnits: () => [bound, ...others], gameTime: 5 }, 'test_master');
        return { faded, despawnAt: bound.ephemeralDespawnAtGameTime };
    };

    it('keeps a bound unit while only a stand-in master lives', () => {
        expect(run([fakeUnit('test_stand_in')])).toEqual({ faded: false, despawnAt: undefined });
    });

    it('fades it with no master or stand-in left', () => {
        expect(run([fakeUnit('test_stand_in', false)])).toEqual({ faded: true, despawnAt: 5 });
    });
});
