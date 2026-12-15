import { describe, expect, it } from 'vitest';
import type { CombatLogEntry } from '../../../game/combatLog/CombatLogStore';
import { ROUND_DURATION } from '../../../game/gameConstants';
import { buildCombatLogItems, combatLogBucket, combatLogBucketLabel, type CombatLogItem } from './combatLogGroups';

const QUARTER = ROUND_DURATION / 4;
let nextId = 1;

function entry(overrides: Partial<CombatLogEntry> = {}): CombatLogEntry {
    return {
        id: nextId++,
        roundNumber: 1,
        gameTick: 0,
        gameTime: 0,
        sourceUnitId: 'hero',
        targetUnitId: 'wolf',
        attacker: { unitId: 'hero', characterId: 'player', teamId: 'player', allegiance: 'self' },
        target: { unitId: 'wolf', characterId: 'dark_wolf', teamId: 'enemy', allegiance: 'enemy' },
        amount: 2,
        incomingDamage: 2,
        armourRemoved: 0,
        shieldAbsorbed: 0,
        source: { kind: 'buff', buffType: 'bleed' },
        ...overrides,
    };
}

/** Compact view: dividers as their label, rows as "id xcount". */
function shape(items: CombatLogItem[]): string[] {
    return items.map((item) => (item.type === 'divider' ? `-- ${item.label}` : `${item.entry.id} x${item.count}`));
}

describe('combatLogBucketLabel', () => {
    it('counts rounds in quarter steps', () => {
        expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 11].map(combatLogBucketLabel)).toEqual([
            '0', '1/4', '1/2', '3/4', '1', '1 1/4', '1 1/2', '1 3/4', '2', '2 3/4',
        ]);
    });
});

describe('combatLogBucket', () => {
    it('splits a round into quarters of world time, tolerating float drift at a boundary', () => {
        expect(combatLogBucket(0)).toBe(0);
        expect(combatLogBucket(QUARTER - 0.01)).toBe(0);
        expect(combatLogBucket(QUARTER - 1e-9)).toBe(1);
        expect(combatLogBucket(ROUND_DURATION + QUARTER)).toBe(5);
    });
});

describe('buildCombatLogItems', () => {
    it('groups identical hits within a bucket at the first one, with totals', () => {
        const a = entry({ gameTime: 0.1 });
        const other = entry({ gameTime: 0.2, sourceUnitId: 'wolf', targetUnitId: 'hero' });
        const b = entry({ gameTime: 0.3, incomingDamage: 5, armourRemoved: 3 });
        const c = entry({ gameTime: 0.4 });
        const items = buildCombatLogItems([a, other, b, c]);
        expect(shape(items)).toEqual(['-- 0', `${a.id} x3`, `${other.id} x1`]);
        expect(items[1]).toMatchObject({ totalAmount: 6, totalIncomingDamage: 9, totalArmourRemoved: 3 });
    });

    it('does not group hits with a different amount, source, attacker or target', () => {
        const base = entry();
        const entries = [
            base,
            entry({ amount: 3, incomingDamage: 3 }),
            entry({ source: { kind: 'buff', buffType: 'burn' } }),
            entry({ source: { kind: 'ability', abilityId: '0003' } }),
            entry({ source: { kind: 'ability', abilityId: '0004' } }),
            entry({ sourceUnitId: 'ally' }),
            entry({ targetUnitId: 'boar' }),
            entry({ source: null }),
        ];
        const rows = buildCombatLogItems(entries).filter((i) => i.type === 'row');
        expect(rows).toHaveLength(entries.length);
    });

    it('does not group across buckets and opens each bucket with a divider', () => {
        const a = entry({ gameTime: 1 });
        const b = entry({ gameTime: QUARTER + 0.1 });
        const c = entry({ gameTime: ROUND_DURATION + QUARTER + 0.5 });
        expect(shape(buildCombatLogItems([a, b, c]))).toEqual([
            '-- 0', `${a.id} x1`,
            '-- 1/4', `${b.id} x1`,
            '-- 1 1/4', `${c.id} x1`,
        ]);
    });

    it('skips empty buckets and starts at the first bucket with hits', () => {
        const a = entry({ gameTime: 2 * QUARTER + 0.1 });
        const b = entry({ gameTime: 7 * QUARTER + 0.1 });
        expect(shape(buildCombatLogItems([a, b]))).toEqual(['-- 1/2', `${a.id} x1`, '-- 1 3/4', `${b.id} x1`]);
    });

    it('returns nothing for no entries', () => {
        expect(buildCombatLogItems([])).toEqual([]);
    });
});
