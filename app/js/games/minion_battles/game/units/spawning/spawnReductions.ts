/**
 * Spawn reductions: `SpawnWaveEntry.reductions` shrink or switch off a spawn entry while a mission condition holds
 * (see `SpawnReduction` in `storylines/types.ts`).
 *
 * - {@link applySpawnReductions} turns one entry into the entries that should actually spawn right now. Every spawn
 *   path in `LevelEventManager` (waves, continuous spawns, proximity bundles, trigger waves) runs entries through it.
 * - {@link collectProgressMilestones} reads the reductions keyed to an objective's progress, for the milestone icons
 *   on that objective's progress bar.
 */

import type { LevelEvent, SpawnReduction, SpawnWaveEntry } from '../../../storylines/types';
import type { TriggerCondition, TriggerDef } from '../../triggers/triggerTypes';

/** Creatures an entry raises before any reduction: `spawnCount × stackSize`. */
export function spawnEntryCreatureCount(entry: SpawnWaveEntry): number {
    return Math.max(0, entry.spawnCount ?? 1) * Math.max(1, entry.stackSize ?? 1);
}

/**
 * The entries to spawn now: `entry` itself when no reduction holds, nothing when every creature is taken away,
 * else full stacks of the entry's `stackSize` plus one smaller stack for the remainder.
 */
export function applySpawnReductions(
    entry: SpawnWaveEntry,
    isMet: (cond: TriggerCondition) => boolean,
): SpawnWaveEntry[] {
    const reductions = entry.reductions;
    if (!reductions?.length) return [entry];
    const total = spawnEntryCreatureCount(entry);
    let removed = 0;
    for (const r of reductions) {
        if (isMet(r.when)) removed += r.creatures ?? total;
    }
    if (removed <= 0) return [entry];
    const remaining = total - removed;
    if (remaining <= 0) return [];

    const stack = Math.max(1, entry.stackSize ?? 1);
    const fullStacks = Math.floor(remaining / stack);
    const remainder = remaining % stack;
    const out: SpawnWaveEntry[] = [];
    if (fullStacks > 0) out.push({ ...entry, spawnCount: fullStacks });
    if (remainder > 0) {
        const { stackSize: _omit, ...rest } = entry;
        out.push({ ...rest, spawnCount: 1, ...(remainder > 1 ? { stackSize: remainder } : {}) });
    }
    return out;
}

/** One milestone on an objective's progress bar: creatures of `characterId` that stop spawning at `fraction`. */
export interface ProgressMilestone {
    fraction: number;
    characterId: string;
    /** Creatures removed at this threshold (one icon each). */
    creatures: number;
}

/** Every spawn entry a mission can raise: level events and trigger `spawnWave` actions. */
export function forEachMissionSpawnEntry(
    levelEvents: readonly LevelEvent[],
    triggers: readonly TriggerDef[],
    visit: (entry: SpawnWaveEntry) => void,
): void {
    for (const evt of levelEvents) {
        if (evt.type === 'spawnWave' || evt.type === 'continuousSpawn') evt.spawns.forEach(visit);
        else if (evt.type === 'proximitySpawn') evt.spawnWaveEntries?.forEach(visit);
    }
    for (const trigger of triggers) {
        for (const action of trigger.actions) {
            if (action.type === 'spawnWave') action.spawns.forEach(visit);
        }
    }
}

function progressFractionFor(reduction: SpawnReduction, objectiveId: string): number | null {
    const when = reduction.when;
    return when.type === 'objectiveProgressAtLeast' && when.objectiveId === objectiveId ? when.fraction : null;
}

/**
 * Milestones for an objective's progress bar: one per (threshold, character) from every reduction whose `when` is
 * an `objectiveProgressAtLeast` leaf for this objective, summed across entries and sorted by threshold. A reduction
 * that disables a whole entry counts all of that entry's creatures.
 */
export function collectProgressMilestones(
    levelEvents: readonly LevelEvent[],
    triggers: readonly TriggerDef[],
    objectiveId: string,
): ProgressMilestone[] {
    const byKey = new Map<string, ProgressMilestone>();
    forEachMissionSpawnEntry(levelEvents, triggers, (entry) => {
        for (const r of entry.reductions ?? []) {
            const fraction = progressFractionFor(r, objectiveId);
            if (fraction == null) continue;
            const creatures = r.creatures ?? spawnEntryCreatureCount(entry);
            if (creatures <= 0) continue;
            const key = `${fraction}|${entry.characterId}`;
            const existing = byKey.get(key);
            if (existing) existing.creatures += creatures;
            else byKey.set(key, { fraction, characterId: entry.characterId, creatures });
        }
    });
    return [...byKey.values()].sort((a, b) => a.fraction - b.fraction || a.characterId.localeCompare(b.characterId));
}

// --- Presets -------------------------------------------------------------

/**
 * Take `creatures` off the entry (omitted: disable it) once the objective's progress reaches `fraction` of its total.
 * Shows as a milestone icon on that objective's progress bar.
 */
export function reduceAtObjectiveProgress(objectiveId: string, fraction: number, creatures?: number): SpawnReduction {
    return {
        when: { type: 'objectiveProgressAtLeast', objectiveId, fraction },
        ...(creatures != null ? { creatures } : {}),
    };
}
