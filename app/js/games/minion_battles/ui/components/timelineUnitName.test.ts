import { describe, expect, it } from 'vitest';
import { PLAYER_CHARACTER_ID } from '../../game/units/unit_defs/unitDef';
import { UnitTag } from '../../game/units/unitTag';
import { timelineShowsUnitName } from './timelineUnitName';

describe('timelineShowsUnitName', () => {
    it('keeps the player character name and a boss name', () => {
        expect(timelineShowsUnitName({ characterId: PLAYER_CHARACTER_ID, tags: [] })).toBe(true);
        expect(timelineShowsUnitName({ characterId: 'displacer_spirit', tags: [UnitTag.Boss] })).toBe(true);
    });

    it('hides coined names for other creatures', () => {
        expect(timelineShowsUnitName({ characterId: 'swarmling', tags: [] })).toBe(false);
        expect(timelineShowsUnitName({ characterId: 'lanternite', tags: [] })).toBe(false);
        expect(timelineShowsUnitName({ characterId: 'iron_warden', tags: [] })).toBe(false);
        expect(timelineShowsUnitName({ characterId: 'head_warden', tags: [] })).toBe(false);
        expect(timelineShowsUnitName({ characterId: 'dog', tags: [] })).toBe(false);
    });
});
