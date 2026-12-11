import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    ABILITY_TOOLTIP_COMPLEXITY_PRESETS,
    defaultAbilityTooltipComplexity,
    getAbilityTooltipComplexity,
    setAbilityTooltipComplexity,
    setAbilityTooltipComplexityAccount,
    setAbilityTooltipComplexitySaver,
} from './abilityTooltipComplexity';

describe('abilityTooltipComplexity', () => {
    beforeEach(() => {
        setAbilityTooltipComplexitySaver(null);
        setAbilityTooltipComplexityAccount(-1);
        setAbilityTooltipComplexityAccount(null);
    });

    it('defaults to low, and high for accounts 15 and 16', () => {
        expect(defaultAbilityTooltipComplexity(null)).toBe('low');
        expect(defaultAbilityTooltipComplexity(3)).toBe('low');
        expect(defaultAbilityTooltipComplexity(15)).toBe('high');
        expect(defaultAbilityTooltipComplexity(16)).toBe('high');
    });

    it('uses the signed-in account default when nothing is saved', () => {
        setAbilityTooltipComplexityAccount(15);
        expect(getAbilityTooltipComplexity()).toBe('high');
        setAbilityTooltipComplexityAccount(4);
        expect(getAbilityTooltipComplexity()).toBe('low');
    });

    it('uses the level saved on the account, ignoring invalid values', () => {
        setAbilityTooltipComplexityAccount(16, 'minimal');
        expect(getAbilityTooltipComplexity()).toBe('minimal');
        setAbilityTooltipComplexityAccount(16, 'nonsense');
        expect(getAbilityTooltipComplexity()).toBe('high');
    });

    it('applies a pick at once and saves it on the account', async () => {
        const saver = vi.fn().mockResolvedValue(undefined);
        setAbilityTooltipComplexitySaver(saver);
        setAbilityTooltipComplexityAccount(4);
        const done = setAbilityTooltipComplexity('high');
        expect(getAbilityTooltipComplexity()).toBe('high');
        await done;
        expect(saver).toHaveBeenCalledWith('high');
    });

    it('does not let account data fetched during a save undo the pick', async () => {
        let resolve!: () => void;
        setAbilityTooltipComplexitySaver(() => new Promise<void>((r) => { resolve = r; }));
        setAbilityTooltipComplexityAccount(4);
        const done = setAbilityTooltipComplexity('minimal');
        setAbilityTooltipComplexityAccount(4, 'low');
        expect(getAbilityTooltipComplexity()).toBe('minimal');
        resolve();
        await done;
        setAbilityTooltipComplexityAccount(4, 'minimal');
        expect(getAbilityTooltipComplexity()).toBe('minimal');
    });

    it('does not save when signed out', async () => {
        const saver = vi.fn().mockResolvedValue(undefined);
        setAbilityTooltipComplexitySaver(saver);
        await setAbilityTooltipComplexity('minimal');
        expect(getAbilityTooltipComplexity()).toBe('minimal');
        expect(saver).not.toHaveBeenCalled();
    });

    it('presets hide more parts at lower levels', () => {
        expect(ABILITY_TOOLTIP_COMPLEXITY_PRESETS.minimal).toEqual({ keywordCards: false, timeline: false, reach: false, verbalNumbers: true });
        expect(ABILITY_TOOLTIP_COMPLEXITY_PRESETS.veryLow).toEqual({ keywordCards: true, timeline: false, reach: false, verbalNumbers: true });
        expect(ABILITY_TOOLTIP_COMPLEXITY_PRESETS.low).toEqual({ keywordCards: true, timeline: false, reach: false, verbalNumbers: false });
        expect(ABILITY_TOOLTIP_COMPLEXITY_PRESETS.high).toEqual({ keywordCards: true, timeline: true, reach: true, verbalNumbers: false });
    });
});
