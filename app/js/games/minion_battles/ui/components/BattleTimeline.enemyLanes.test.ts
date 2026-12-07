import { describe, expect, it } from 'vitest';
import { enemyLaneTopPercent } from './BattleTimeline';

describe('enemyLaneTopPercent', () => {
    const ids = Array.from({ length: 8 }, (_, i) => `unit_${i}`);

    it('is stable for a unit id', () => {
        expect(enemyLaneTopPercent('unit_3')).toBe(enemyLaneTopPercent('unit_3'));
    });

    it('stays inside the lane band', () => {
        for (const id of ids) {
            const top = enemyLaneTopPercent(id);
            expect(top).toBeGreaterThanOrEqual(16);
            expect(top).toBeLessThanOrEqual(68);
        }
    });

    it('spreads ids that differ only in their last character across the band', () => {
        const tops = ids.map(enemyLaneTopPercent);
        expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(20);
    });
});
