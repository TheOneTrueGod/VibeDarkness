import type { CampaignCharacter } from '../games/minion_battles/character_defs/CampaignCharacter';
import { getPortrait } from '../games/minion_battles/character_defs/portraits';

/** Game-state fields that pre-select a character for one player in character_select. */
export interface CharacterSelectionPatch {
    characterSelections: Record<string, string>;
    characterPortraitIds: Record<string, string>;
    characterDisplayNames: Record<string, string>;
}

/**
 * Seed the host's character selection when they host a mission from a character's map,
 * so the lobby opens with that character instead of the most recently used one.
 * Returns null when the character belongs to another account (admin hosting for a player).
 */
export function hostCharacterSelectionPatch(
    playerId: string,
    character: Pick<CampaignCharacter, 'id' | 'portraitId' | 'name'>,
    ownerAccountId: number | string,
    hostAccountId: number | string,
): CharacterSelectionPatch | null {
    if (String(ownerAccountId) !== String(hostAccountId)) return null;
    const displayName = character.name || getPortrait(character.portraitId)?.name || 'Character';
    return {
        characterSelections: { [playerId]: character.id },
        characterPortraitIds: { [playerId]: character.portraitId },
        characterDisplayNames: { [playerId]: displayName },
    };
}
