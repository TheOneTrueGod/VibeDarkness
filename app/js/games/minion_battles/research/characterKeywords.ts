/**
 * Character keywords: named traits a character carries into every mission (granted by research
 * `{ type: 'grantKeyword' }` effects). Each keyword is a data definition: its name and reminder card
 * text, plus what it does at mission start. The reminder shows wherever `{Name}` appears in a research
 * description or tooltip (registered as a glossary term in `abilities/keywords/keywordRegistry.ts`).
 *
 * Mission-start behaviours (data, applied by {@link applyCharacterKeywordsAtMissionStart}):
 * - `missionStartSpawns`: units placed `distanceTiles` from the owner's spawn, toward the nearest map
 *   edge (`towardNearestEdge` placement, which falls back to the nearest open tile).
 *
 * Keep this module free of runtime imports beyond leaf constants: `keywordRegistry.ts` imports it.
 *
 * Multiplayer: keywords are per character, so every player whose character has a keyword gets its
 * effects once, at their own spawn point (two players with Lanternite Affinity get two nests).
 */

import { LANTERNITE_NEST_CHARACTER_ID } from '../game/lanternite/lanterniteIds';
import type { SpawnDefinition } from '../game/units/spawning/spawnDefinition';
import type { SpawnSource } from '../game/types';
import type { Unit } from '../game/units/Unit';

export type CharacterKeywordId = 'lanterniteAffinity';

/** A unit a keyword places near its owner at mission start. */
export interface CharacterKeywordSpawn {
    /** What to spawn; placement is filled in from the owner's spawn point. */
    unit: Omit<SpawnDefinition, 'placement'>;
    /** Tiles from the owner's spawn toward the nearest map edge. */
    distanceTiles: number;
}

export interface CharacterKeywordDef {
    readonly id: CharacterKeywordId;
    /** Name as written in descriptions, e.g. `{Lanternite Affinity}`. */
    readonly displayName: string;
    /** Reminder card text (legacy-encoded, `{n}` highlights). */
    readonly reminder: string;
    readonly missionStartSpawns?: readonly CharacterKeywordSpawn[];
}

/** Tiles between the player's spawn and the Lanternite Affinity nest. */
export const LANTERNITE_AFFINITY_NEST_DISTANCE_TILES = 3;

/** An idle, non-breeding Lanternite Nest (a target for Word: Command), as missions place one. */
const LANTERNITE_AFFINITY_NEST: Omit<SpawnDefinition, 'placement'> = {
    characterId: LANTERNITE_NEST_CHARACTER_ID,
    name: 'Lanternite Nest',
    teamId: 'nature',
    abilities: [],
    aiSettings: { minRange: 0, maxRange: 0 },
    unitAITreeId: 'lanterniteNestIdle',
};

export const CHARACTER_KEYWORDS: Readonly<Record<CharacterKeywordId, CharacterKeywordDef>> = {
    lanterniteAffinity: {
        id: 'lanterniteAffinity',
        displayName: 'Lanternite Affinity',
        reminder: 'Start each mission with a Lanternite Nest nearby',
        missionStartSpawns: [
            { unit: LANTERNITE_AFFINITY_NEST, distanceTiles: LANTERNITE_AFFINITY_NEST_DISTANCE_TILES },
        ],
    },
};

export function getCharacterKeyword(id: CharacterKeywordId): CharacterKeywordDef | undefined {
    return CHARACTER_KEYWORDS[id];
}

export function listCharacterKeywords(): CharacterKeywordDef[] {
    return Object.values(CHARACTER_KEYWORDS);
}

/** Engine surface needed to apply keywords (GameEngine satisfies it). */
export interface CharacterKeywordEngine {
    spawnUnit(def: SpawnDefinition, spawnSource?: SpawnSource): Unit[];
}

/**
 * Run every keyword's mission-start behaviour for each owner, in the order given. Call once all player
 * units are on the map, so placements avoid every player's tile.
 */
export function applyCharacterKeywordsAtMissionStart(
    engine: CharacterKeywordEngine,
    owners: readonly { unit: Unit; keywords: readonly CharacterKeywordId[] }[],
): Unit[] {
    const spawned: Unit[] = [];
    for (const { unit, keywords } of owners) {
        for (const id of keywords) {
            for (const spawn of getCharacterKeyword(id)?.missionStartSpawns ?? []) {
                spawned.push(...engine.spawnUnit(
                    {
                        ...spawn.unit,
                        placement: {
                            kind: 'towardNearestEdge',
                            from: { x: unit.x, y: unit.y },
                            distanceTiles: spawn.distanceTiles,
                        },
                    },
                    'initialGameSpawn',
                ));
            }
        }
    }
    return spawned;
}
