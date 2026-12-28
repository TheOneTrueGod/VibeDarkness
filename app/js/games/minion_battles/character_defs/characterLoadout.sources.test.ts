import { describe, expect, it } from 'vitest';
import { resolveCharacterLoadout } from './characterLoadout';

const BASIC_CORE = '004';
const EARTH_CORE = '019';
const ROCKS = '001';
const STICK = '002';
const THROW_TORCH = '005';
const CHARGED_SHIELD = '016';
/** Shared by every weapon, so it stands for none of them. */
const PUNCH_SOURCE = { abilityId: '0120', slot: 'weapon', itemId: null };

describe('resolveCharacterLoadout abilitySources', () => {
    it('records the item behind a weapon and a torch ability', () => {
        const { abilitySources } = resolveCharacterLoadout([BASIC_CORE, STICK, THROW_TORCH], {});
        expect(abilitySources).toEqual([
            { abilityId: '0103', slot: 'weapon', itemId: STICK },
            { abilityId: '0601', slot: 'utility', itemId: THROW_TORCH },
            PUNCH_SOURCE,
        ]);
    });

    it('gives both cards of a two-card weapon the same item', () => {
        const { abilitySources } = resolveCharacterLoadout([BASIC_CORE, CHARGED_SHIELD], {});
        expect(abilitySources).toEqual([
            { abilityId: '0113', slot: 'weapon', itemId: CHARGED_SHIELD },
            { abilityId: '0121', slot: 'weapon', itemId: CHARGED_SHIELD },
            PUNCH_SOURCE,
        ]);
    });

    it('keeps the item when research replaces its card', () => {
        const { abilitySources } = resolveCharacterLoadout([EARTH_CORE, ROCKS], { earth: ['earth_core'] });
        expect(abilitySources).toContainEqual({ abilityId: 'earth_core_throw_rock', slot: 'weapon', itemId: ROCKS });
        expect(abilitySources.map((source) => source.abilityId)).not.toContain('throw_rock');
    });
});
