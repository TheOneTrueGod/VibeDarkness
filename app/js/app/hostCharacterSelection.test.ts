import { describe, expect, it } from 'vitest';
import { hostCharacterSelectionPatch } from './hostCharacterSelection';

describe('hostCharacterSelectionPatch', () => {
    const chip = { id: 'char-chip', portraitId: 'portrait-a', name: 'Chip' };

    it('pre-selects the hosted character for the host player', () => {
        expect(hostCharacterSelectionPatch('p1', chip, 7, 7)).toEqual({
            characterSelections: { p1: 'char-chip' },
            characterPortraitIds: { p1: 'portrait-a' },
            characterDisplayNames: { p1: 'Chip' },
        });
    });

    it('treats numeric and string account ids as the same account', () => {
        expect(hostCharacterSelectionPatch('p1', chip, 7, '7')?.characterSelections).toEqual({ p1: 'char-chip' });
    });

    it('selects nothing when the character belongs to another account', () => {
        expect(hostCharacterSelectionPatch('p1', chip, 8, 7)).toBeNull();
    });
});
