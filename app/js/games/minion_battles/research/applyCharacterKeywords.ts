/** Runs the mission-start behaviour of character keywords (data in `characterKeywords.ts`). */

import { summonPetForOwner, type PetSummonEngine } from '../game/units/petSpawn';
import { resolveSpawnPlacementPositions, type SpawnUnitContext } from '../game/units/spawning/spawnUnit';
import type { Unit } from '../game/units/Unit';
import { getCharacterKeyword, type CharacterKeywordId } from './characterKeywords';

/**
 * Run every keyword's mission-start behaviour for each owner, in the order given. Call once all player
 * units are on the map, so placements avoid every player's tile.
 */
export function applyCharacterKeywordsAtMissionStart(
    engine: PetSummonEngine & SpawnUnitContext,
    owners: readonly { unit: Unit; keywords: readonly CharacterKeywordId[] }[],
): Unit[] {
    const spawned: Unit[] = [];
    for (const { unit, keywords } of owners) {
        for (const id of keywords) {
            for (const { summon, count, ringRadiusPx } of getCharacterKeyword(id)?.missionStartPets ?? []) {
                const positions = resolveSpawnPlacementPositions(
                    engine,
                    { kind: 'ringAround', x: unit.x, y: unit.y, radiusPx: ringRadiusPx },
                    count,
                );
                for (const at of positions) {
                    const pet = summonPetForOwner(engine, unit, summon, at, 'initialGameSpawn');
                    if (pet) spawned.push(pet);
                }
            }
        }
    }
    return spawned;
}
