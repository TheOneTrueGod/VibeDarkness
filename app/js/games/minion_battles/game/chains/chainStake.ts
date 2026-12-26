/** The stake somebody is chained to: a unit that does nothing but stand there until it is broken. */

import type { TeamId } from '../teams';
import { enemySpawnDefToSpawnDefinition } from '../units/spawning/adapters';
import type { SpawnDefinition } from '../units/spawning/spawnDefinition';
import { getUnitDefEntry, type UnitDefId } from '../units/unit_defs/unitDef';

/** Its health is a number of hits, so the party size only picks which. */
export interface ChainStake {
    characterId: string;
    name: string;
    hpSolo: number;
    hpParty: number;
}

/** What to spawn (as an `abilitySpawn`) to raise a stake at a spot, for a party of `playerCount`. */
export function chainStakeSpawn(
    stake: ChainStake,
    { x, y }: { x: number; y: number },
    { teamId, playerCount }: { teamId: TeamId; playerCount: number },
): SpawnDefinition {
    const base = getUnitDefEntry(stake.characterId as UnitDefId)?.baseSpawn;
    return {
        characterId: stake.characterId,
        name: stake.name,
        speed: 0,
        abilities: [],
        unitAITreeId: 'boundFixture',
        ...(base ? enemySpawnDefToSpawnDefinition(base) : {}),
        hp: playerCount > 1 ? stake.hpParty : stake.hpSolo,
        teamId,
        placement: { kind: 'fixedWorld', x, y },
    };
}
