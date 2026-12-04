import { describe, expect, it } from 'vitest';
import {
    CONTROL_ENEMY_ALPHA_WOLF,
    SPECTATOR_ID,
    campaignCharacterIdFromSelection,
    makeControlSelection,
} from './state';

describe('campaignCharacterIdFromSelection', () => {
    it('returns the selected campaign character', () => {
        expect(campaignCharacterIdFromSelection('char-chip')).toBe('char-chip');
    });

    it('returns null when nothing playable is selected', () => {
        expect(campaignCharacterIdFromSelection(undefined)).toBeNull();
        expect(campaignCharacterIdFromSelection('')).toBeNull();
        expect(campaignCharacterIdFromSelection(SPECTATOR_ID)).toBeNull();
        expect(campaignCharacterIdFromSelection(makeControlSelection('boss'))).toBeNull();
        expect(campaignCharacterIdFromSelection(CONTROL_ENEMY_ALPHA_WOLF)).toBeNull();
    });
});
