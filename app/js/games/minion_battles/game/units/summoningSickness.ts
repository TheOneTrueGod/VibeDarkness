/**
 * Summoning sickness: an enemy spawned mid-battle cannot start casts for {@link SUMMONING_SICKNESS_DURATION}
 * seconds, but still moves. One entry point, called from `GameEngine.addUnit`, so every spawn path (darkness
 * waves, abilities, nests, spawners) gets the same rule on host and replicas. Checkpoint restore does not go
 * through `addUnit` and the buff serializes, so nothing is applied twice.
 *
 * Clock: world time, counted from the moment the unit can first move. A darkness spawn's rise animation
 * (`Unit.spawnTimer`) already blocks AI and movement, so the buff's start is pushed to the end of the rise
 * rather than stacking the sickness on top of it.
 */
import type { Unit } from './Unit';
import type { SpawnSource } from '../types';
import { SummoningSicknessBuff } from '../../buffs/SummoningSicknessBuff';
import { isExemptFromSummoningSickness } from './unit_defs/unitDef';

/** Seconds a freshly spawned enemy cannot start casts (after any spawn rise). */
export const SUMMONING_SICKNESS_DURATION = 1;

/** Spawn sources that never cause sickness: units placed at mission start. */
const EXEMPT_SPAWN_SOURCES: ReadonlySet<SpawnSource> = new Set<SpawnSource>(['initialGameSpawn']);

/** Whether `unit`, just spawned via `spawnSource`, should get summoning sickness. */
export function shouldApplySummoningSickness(unit: Unit, spawnSource: SpawnSource): boolean {
    return unit.teamId === 'enemy'
        && !EXEMPT_SPAWN_SOURCES.has(spawnSource)
        && !isExemptFromSummoningSickness(unit.characterId);
}

/** Give `unit` summoning sickness when the rules say so. Call once, right after the unit joins the battle. */
export function applySummoningSickness(
    unit: Unit,
    spawnSource: SpawnSource,
    gameTime: number,
    roundNumber: number,
): void {
    if (!shouldApplySummoningSickness(unit, spawnSource)) return;
    const buff = new SummoningSicknessBuff(SUMMONING_SICKNESS_DURATION);
    unit.addBuff(buff, gameTime, roundNumber);
    // Count from the end of the rise: the unit cannot move until then either.
    buff.appliedAtTime = gameTime + unit.spawnTimer;
}
