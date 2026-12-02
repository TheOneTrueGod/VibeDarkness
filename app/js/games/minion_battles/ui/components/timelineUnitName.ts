import { PLAYER_CHARACTER_ID } from '../../game/units/unit_defs/unitDef';
import { UnitTag } from '../../game/units/unitTag';

/** A unit the timeline may label by name: the player's character, or a boss. */
export function timelineShowsUnitName(unit: { characterId: string; tags: readonly string[] }): boolean {
    if (unit.characterId === PLAYER_CHARACTER_ID) return true;
    return unit.tags.includes(UnitTag.Boss);
}
