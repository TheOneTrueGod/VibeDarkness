import { describe, expect, it } from 'vitest';
import { DarknessLevel } from '../../darknessLevels';
import { WALL_CRYSTAL_LIGHT_AMOUNT } from '../../../storylines/specialTileDefs';
import { runeReadability } from './runeReadability';

describe('runeReadability', () => {
    it('is full in darkness, for awake and (fainter) sleeping runes', () => {
        expect(runeReadability(DarknessLevel.FULL_DARKNESS, true)).toBe(1);
        const asleep = runeReadability(DarknessLevel.FULL_DARKNESS, false);
        expect(asleep).toBeGreaterThan(0);
        expect(asleep).toBeLessThan(1);
    });

    it('is almost nothing in the middle of a wall crystal light, awake or not', () => {
        expect(runeReadability(WALL_CRYSTAL_LIGHT_AMOUNT, true)).toBeLessThan(0.1);
        expect(runeReadability(WALL_CRYSTAL_LIGHT_AMOUNT, false)).toBeLessThan(0.1);
        expect(runeReadability(DarknessLevel.SUNLIGHT, true)).toBe(runeReadability(WALL_CRYSTAL_LIGHT_AMOUNT, true));
    });

    it('fades steadily as light rises and treats negative light as darkness', () => {
        const half = runeReadability(WALL_CRYSTAL_LIGHT_AMOUNT / 2, true);
        expect(half).toBeLessThan(runeReadability(1, true));
        expect(half).toBeGreaterThan(runeReadability(WALL_CRYSTAL_LIGHT_AMOUNT, true));
        expect(runeReadability(-3, true)).toBe(runeReadability(DarknessLevel.FULL_DARKNESS, true));
    });
});
