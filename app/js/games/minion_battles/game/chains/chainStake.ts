/** The stake somebody is chained to: a unit that does nothing but stand there until it is broken. */

import type { TeamId } from '../teams';
import { ONE_DAMAGE_PER_HIT } from '../units/flatDamageReduction';
import { enemySpawnDefToSpawnDefinition } from '../units/spawning/adapters';
import type { SpawnDefinition } from '../units/spawning/spawnDefinition';
import type { Unit } from '../units/Unit';
import { getUnitDefEntry, type UnitDefId } from '../units/unit_defs/unitDef';

/**
 * How long a stake lasts: health by party size (one hero, or more), or a number of hits of which every one takes
 * exactly 1 (`ONE_DAMAGE_PER_HIT`), whoever lands it.
 */
export type StakeHealth = { solo: number; party: number } | { hits: number };

export interface ChainStake {
    characterId: string;
    name: string;
    health: StakeHealth;
}

export interface StakePlace {
    x: number;
    y: number;
    teamId: TeamId;
    /** How many heroes there are, for a stake with health. */
    playerCount: number;
}

/** Raise a stake at a spot. `spawn` puts it into the battle, as an `abilitySpawn`. */
export function raiseChainStake(
    { characterId, name, health }: ChainStake,
    { x, y, teamId, playerCount }: StakePlace,
    spawn: (definition: SpawnDefinition) => Unit | undefined,
): Unit | undefined {
    const base = getUnitDefEntry(characterId as UnitDefId)?.baseSpawn;
    const byHits = 'hits' in health;
    const stake = spawn({
        characterId,
        name,
        speed: 0,
        abilities: [],
        unitAITreeId: 'boundFixture',
        ...(base ? enemySpawnDefToSpawnDefinition(base) : {}),
        hp: byHits ? health.hits : playerCount > 1 ? health.party : health.solo,
        teamId,
        placement: { kind: 'fixedWorld', x, y },
    });
    if (stake && byHits) stake.flatDamageReductions = [{ ...ONE_DAMAGE_PER_HIT }];
    return stake;
}
