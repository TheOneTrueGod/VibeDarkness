/**
 * Raising enemies while the battle runs, for the directors that do so (`respawner`, `cellRelease`): the spawn itself,
 * with its health scaled to the party like every other enemy of a mission, and what they ask about numbers and units.
 */

import type { EnemySpawnDef } from '../../../storylines/types';
import type { EngineContext } from '../../EngineContext';
import type { SpawnSource } from '../../types';
import { enemyHealthMultiplierFor } from '../enemyHealthScaling';
import type { Unit } from '../Unit';
import { resolveEnemySpawnStats } from '../unit_defs/unitDef';
import { enemySpawnDefToSpawnDefinition } from './adapters';
import { spawnUnit } from './spawnUnit';

export interface SpawnScaledEnemyOptions {
    /** How far from the point it may appear when that tile is taken. Default as in `nearestOpenTo`. */
    maxRadiusTiles?: number;
    /** Default `darknessSpawn`: it condenses out of the dark, and cannot be seen or touched until it has. */
    spawnSource?: SpawnSource;
}

/**
 * Spawn one `template` on the open tile nearest `at`, with a new id (the template's `position` and `unitId` are
 * ignored). Undefined when no tile near it was open.
 */
export function spawnScaledEnemy(
    engine: EngineContext,
    template: EnemySpawnDef,
    at: { x: number; y: number },
    { maxRadiusTiles, spawnSource }: SpawnScaledEnemyOptions = {},
): Unit | undefined {
    const stats = resolveEnemySpawnStats(template);
    const healthMultiplier =
        template.teamId === 'enemy' ? enemyHealthMultiplierFor(template.characterId, engine.enemyScalingPlayerCount) : 1;
    const [unit] = spawnUnit(
        engine,
        {
            ...enemySpawnDefToSpawnDefinition(template),
            hp: Math.round(stats.hp * healthMultiplier),
            speed: stats.speed,
            unitId: undefined,
            placement: { kind: 'nearestOpenTo', x: at.x, y: at.y, ...(maxRadiusTiles !== undefined ? { maxRadiusTiles } : {}) },
        },
        spawnSource,
    );
    return unit;
}

/** A number that depends on how many play: the entry with the highest `minPlayers` the party reaches counts. */
export type CountByPlayers = readonly { minPlayers: number; count: number }[];

/** The count for this party, or undefined when no entry fits it. */
export function countForParty(counts: CountByPlayers | undefined, playerCount: number): number | undefined {
    let best: CountByPlayers[number] | undefined;
    for (const entry of counts ?? []) {
        if (entry.minPlayers <= playerCount && (!best || entry.minPlayers > best.minPlayers)) best = entry;
    }
    return best?.count;
}

/** Is it alive? One that is out of play for a moment (exiled) counts as alive. */
export function isStillInPlay(engine: EngineContext, unitId: string): boolean {
    return engine.getUnit(unitId)?.isAlive() === true || engine.getExiledUnit(unitId) !== undefined;
}
