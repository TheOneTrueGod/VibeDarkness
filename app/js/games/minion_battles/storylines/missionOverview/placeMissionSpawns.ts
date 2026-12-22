/**
 * Drops a Mission Overview spawn row onto the preview engine.
 *
 * Health scaling matches `LevelEventManager` (player-count multiplier on the enemy team, via
 * `spawnWaveEntryToSpawnDefinition` / `enemySpawnDefToSpawnDefinition`). Units join through
 * `initialGameSpawn` so they are drawn at once: this engine is not ticked, and a darkness-spawn
 * rise would leave them invisible for the whole preview.
 */
import type { GameEngine } from '../../game/GameEngine';
import type { Unit } from '../../game/units/Unit';
import { enemyHealthMultiplierFor } from '../../game/units/enemyHealthScaling';
import { enemySpawnDefToSpawnDefinition, spawnWaveEntryToSpawnDefinition } from '../../game/units/spawning/adapters';
import { getBaseSpawnDefs, resolveEnemySpawnStats } from '../../game/units/unit_defs/unitDef';
import type { EnemySpawnDef, SpawnWaveEntry } from '../types';
import type { MissionSpawnPlacement } from './missionSpawnSummary';

const BASE_SPAWN_DEFS = getBaseSpawnDefs();

/** Same rewrite as `TriggerManager`'s near-unit spawns: anywhere inside a circle around the anchor. */
function spawnsAround(spawns: readonly SpawnWaveEntry[], x: number, y: number, radiusTiles: number): SpawnWaveEntry[] {
    return spawns.map((entry) => ({
        ...entry,
        spawnBehaviour: 'anywhere',
        spawnTarget: { x, y, radius: radiusTiles },
    }));
}

function placeWaveEntries(engine: GameEngine, spawns: readonly SpawnWaveEntry[]): Unit[] {
    const spawned: Unit[] = [];
    for (const entry of spawns) {
        const base = BASE_SPAWN_DEFS[entry.characterId];
        if (!base) continue;
        const def = spawnWaveEntryToSpawnDefinition(base, entry, 'ai');
        const stats = resolveEnemySpawnStats({ ...base, ...entry });
        const healthMult =
            base.teamId === 'enemy' ? enemyHealthMultiplierFor(entry.characterId, engine.enemyScalingPlayerCount) : 1;
        def.hp = Math.round(stats.hp * healthMult);
        def.speed = stats.speed;
        spawned.push(...engine.spawnUnit(def, 'initialGameSpawn'));
    }
    return spawned;
}

function placeEnemyDefs(engine: GameEngine, defs: readonly EnemySpawnDef[] | undefined): Unit[] {
    if (!defs?.length) return [];
    const spawned: Unit[] = [];
    for (const enemyDef of defs) {
        const def = enemySpawnDefToSpawnDefinition(enemyDef, 'ai');
        const stats = resolveEnemySpawnStats(enemyDef);
        const healthMult =
            enemyDef.teamId === 'enemy'
                ? enemyHealthMultiplierFor(enemyDef.characterId, engine.enemyScalingPlayerCount)
                : 1;
        def.hp = Math.round(stats.hp * healthMult);
        def.speed = stats.speed;
        spawned.push(...engine.spawnUnit(def, 'initialGameSpawn'));
    }
    return spawned;
}

/** Places `placements` and returns the units that actually landed. Sets the engine's player-count scaling. */
export function placeMissionSpawns(
    engine: GameEngine,
    placements: readonly MissionSpawnPlacement[],
    playerCount: number,
): Unit[] {
    engine.enemyScalingPlayerCount = playerCount;
    const anchor = engine.getLocalPlayerUnit();
    const spawned: Unit[] = [];
    for (const placement of placements) {
        const spawns =
            placement.nearUnitRadiusTiles != null && anchor
                ? spawnsAround(placement.spawns, anchor.x, anchor.y, placement.nearUnitRadiusTiles)
                : placement.spawns;
        spawned.push(...placeWaveEntries(engine, spawns));
        spawned.push(...placeEnemyDefs(engine, placement.extraEnemySpawns));
    }
    return spawned;
}
