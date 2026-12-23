import { describe, expect, it } from 'vitest';
import { DarknessLevel } from '../../darknessLevels';
import { RUNE_READABLE_LIGHT, runeReadability, runeRevealingLight } from './runeReadability';

describe('runeRevealingLight', () => {
    const lit = (fire: number | null, seen: number | null) =>
        runeRevealingLight({ getLightIntensity: (_c, _r, type) => (type === 'FireLight' ? fire : 9), getLightAt: () => seen }, 0, 0);

    it('is the firelight alone, less any void darkness, and null without lighting', () => {
        expect(lit(0, 9)).toBe(0);
        expect(lit(3, 9)).toBe(3);
        expect(lit(3, 1)).toBe(1);
        expect(lit(null, null)).toBeNull();
    });
});

describe('runeReadability', () => {
    it('is nothing in darkness (or void), awake or not', () => {
        for (const awake of [true, false]) {
            expect(runeReadability(DarknessLevel.FULL_DARKNESS, awake)).toBe(0);
            expect(runeReadability(-3, awake)).toBe(0);
        }
    });

    it('is full in light, fainter for a sleeping rune', () => {
        expect(runeReadability(RUNE_READABLE_LIGHT, true)).toBe(1);
        expect(runeReadability(DarknessLevel.SUNLIGHT, true)).toBe(1);
        const asleep = runeReadability(RUNE_READABLE_LIGHT, false);
        expect(asleep).toBeGreaterThan(0);
        expect(asleep).toBeLessThan(1);
    });

    it('rises steadily with the light', () => {
        const half = runeReadability(RUNE_READABLE_LIGHT / 2, true);
        expect(half).toBeGreaterThan(0);
        expect(half).toBeLessThan(1);
    });
});
