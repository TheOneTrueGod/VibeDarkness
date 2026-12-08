import { describe, expect, it } from 'vitest';
import { carriedCharacterIdentity } from './carriedCharacterIdentity';

describe('carriedCharacterIdentity', () => {
    it('keeps portraits and display names for the carried players only', () => {
        const result = carriedCharacterIdentity(
            {
                characterPortraitIds: { p1: 'mage', p2: 'rogue', gone: 'ranger' },
                characterDisplayNames: { p1: 'Hosty', gone: 'Gone' },
            },
            { p1: 'char_1', p2: 'char_2' },
        );
        expect(result).toEqual({
            characterPortraitIds: { p1: 'mage', p2: 'rogue' },
            characterDisplayNames: { p1: 'Hosty' },
        });
    });

    it('reads the legacy snake_case keys', () => {
        const result = carriedCharacterIdentity(
            { character_portrait_ids: { p1: 'mage' } },
            { p1: 'char_1' },
        );
        expect(result).toEqual({ characterPortraitIds: { p1: 'mage' } });
    });

    it('leaves out maps with nothing to carry', () => {
        expect(carriedCharacterIdentity(null, { p1: 'char_1' })).toEqual({});
        expect(carriedCharacterIdentity({ characterPortraitIds: { p2: 'mage' } }, { p1: 'char_1' })).toEqual({});
    });
});
