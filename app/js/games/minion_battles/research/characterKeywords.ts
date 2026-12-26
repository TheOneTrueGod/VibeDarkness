/**
 * Character keywords: named traits a character carries into every mission (granted by research
 * `{ type: 'grantKeyword' }` effects). Each keyword is a data definition: its name and reminder card
 * text, plus what it does at mission start. The reminder shows wherever `{Name}` appears in a research
 * description or tooltip (registered as a glossary term in `abilities/keywords/keywordRegistry.ts`).
 *
 * Mission-start behaviours (data, applied by `applyCharacterKeywordsAtMissionStart` in
 * `applyCharacterKeywords.ts`):
 * - `missionStartPets`: pets of the owner, evenly spaced on a circle round their spawn (`ringAround`
 *   placement, which nudges a pet off walls and other units).
 *
 * Keep this module free of runtime imports beyond leaf constants: `keywordRegistry.ts` imports it.
 *
 * Multiplayer: keywords are per character, so every player whose character has a keyword gets its
 * effects once, round their own spawn point (two players with Lanternite Affinity get two friends each).
 */

import { WORD_COMMAND_SUMMON } from '../card_defs/08_light_core/0807_WordCommand/0807Constants';
import type { PetSummonSpec } from '../game/units/petSpawn';

export type CharacterKeywordId = 'lanterniteAffinity';

/** Pets a keyword places round its owner at mission start. */
export interface CharacterKeywordPets {
    summon: PetSummonSpec;
    count: number;
    /** Radius (px) of the circle round the owner they stand on. */
    ringRadiusPx: number;
}

export interface CharacterKeywordDef {
    readonly id: CharacterKeywordId;
    /** Name as written in descriptions, e.g. `{Lanternite Affinity}`. */
    readonly displayName: string;
    /** Reminder card text (legacy-encoded, `{n}` highlights). */
    readonly reminder: string;
    readonly missionStartPets?: readonly CharacterKeywordPets[];
}

/** Bound Lanternites a character with Lanternite Affinity starts each mission with (they count toward Word: Command's cap). */
export const LANTERNITE_AFFINITY_PET_COUNT = 2;
export const LANTERNITE_AFFINITY_RING_RADIUS_PX = 70;

export const CHARACTER_KEYWORDS: Readonly<Record<CharacterKeywordId, CharacterKeywordDef>> = {
    lanterniteAffinity: {
        id: 'lanterniteAffinity',
        displayName: 'Lanternite Affinity',
        reminder: `Start each mission with {${LANTERNITE_AFFINITY_PET_COUNT}} leafy friends at your side`,
        missionStartPets: [
            {
                summon: WORD_COMMAND_SUMMON,
                count: LANTERNITE_AFFINITY_PET_COUNT,
                ringRadiusPx: LANTERNITE_AFFINITY_RING_RADIUS_PX,
            },
        ],
    },
};

export function getCharacterKeyword(id: CharacterKeywordId): CharacterKeywordDef | undefined {
    return CHARACTER_KEYWORDS[id];
}

export function listCharacterKeywords(): CharacterKeywordDef[] {
    return Object.values(CHARACTER_KEYWORDS);
}
