/**
 * Per-player character identity maps (player id => value) a Continue lobby carries with the
 * character selections. Normally only a `character_select` message writes them, and a pre-filled
 * selection never sends one; without them battle units fall back to the default portrait and size.
 * Mirrors `LobbyManager::CARRIED_CHARACTER_IDENTITY_KEYS` on the server (quest continue).
 */
const CARRIED_CHARACTER_IDENTITY_KEYS = {
    characterPortraitIds: 'character_portrait_ids',
    characterDisplayNames: 'character_display_names',
} as const;

export type CarriedCharacterIdentity = Partial<
    Record<keyof typeof CARRIED_CHARACTER_IDENTITY_KEYS, Record<string, string>>
>;

/** The identity maps from the finished lobby's game data, kept only for the carried players. */
export function carriedCharacterIdentity(
    sourceGameData: Record<string, unknown> | null | undefined,
    characterSelections: Record<string, string>,
): CarriedCharacterIdentity {
    const patch: CarriedCharacterIdentity = {};
    if (!sourceGameData) return patch;
    for (const [key, legacyKey] of Object.entries(CARRIED_CHARACTER_IDENTITY_KEYS) as Array<
        [keyof typeof CARRIED_CHARACTER_IDENTITY_KEYS, string]
    >) {
        const map = sourceGameData[key] ?? sourceGameData[legacyKey];
        if (!map || typeof map !== 'object') continue;
        const kept: Record<string, string> = {};
        for (const pid of Object.keys(characterSelections)) {
            const value = (map as Record<string, unknown>)[pid];
            if (typeof value === 'string' && value !== '') kept[pid] = value;
        }
        if (Object.keys(kept).length > 0) patch[key] = kept;
    }
    return patch;
}
