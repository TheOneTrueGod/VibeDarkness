import { describe, it, expect } from 'vitest';
import { comboChainAfter, comboFollowUpStatus, formatComboFollowUpStatus } from './comboFollowUpStatus';

describe('comboFollowUpStatus', () => {
    const comboOne = { innateCombo: 1, comboClass: 'B' as const, combosInto: ['A' as const, 'C' as const] };

    it('is a finisher when the ability combos into nothing', () => {
        expect(comboFollowUpStatus('spin', { comboClass: 'C', combosInto: [] }, undefined, ['slash'])).toEqual({ kind: 'finisher' });
    });

    it('is a finisher when the ability has no Combo grant', () => {
        expect(comboFollowUpStatus('plain', {}, undefined, ['slash'])).toEqual({ kind: 'finisher' });
    });

    it('counts earlier appearances against the per-chain limit', () => {
        expect(comboFollowUpStatus('blade', comboOne, undefined, ['slash'])).toEqual({ kind: 'link', used: 0, allowed: 1 });
        expect(comboFollowUpStatus('blade', comboOne, undefined, ['blade', 'slash'])).toEqual({ kind: 'finisher' });
    });

    it('reads the research grant, and unlimited never finishes', () => {
        expect(comboFollowUpStatus('x', {}, { comboMax: 3 }, ['x'])).toEqual({ kind: 'link', used: 1, allowed: 2 });
        expect(comboFollowUpStatus('x', {}, { comboUnlimited: true }, ['x', 'x', 'x'])).toEqual({ kind: 'link', used: 3, allowed: null });
    });

    it('builds the follow-up chain from the paused cast', () => {
        expect(comboChainAfter({ abilityId: 'b', comboChainIds: ['a'] })).toEqual(['a', 'b']);
        expect(comboChainAfter({ abilityId: 'b' })).toEqual(['b']);
    });

    it('formats the badge text', () => {
        expect(formatComboFollowUpStatus({ kind: 'finisher' })).toBe('FINISHER');
        expect(formatComboFollowUpStatus({ kind: 'link', used: 0, allowed: 1 })).toBe('COMBO 0/1');
        expect(formatComboFollowUpStatus({ kind: 'link', used: 2, allowed: null })).toBe('COMBO 2/∞');
    });
});
