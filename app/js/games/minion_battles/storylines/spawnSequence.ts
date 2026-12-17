/**
 * Spawn sequences: a scripted run of spawns at set times after a start condition, built from mission
 * triggers (`game/triggers/`), so it is plain data, deterministic and checkpointed with the trigger state.
 *
 * `spawnSequence` turns beats ("these spawns, N seconds after the start") into one start trigger (fires
 * the first tick `startWhen` holds) plus one trigger per beat (`triggerFired` on the start, `afterSeconds`).
 * Each beat also sets the sequence's battle variable to how many beats have fired, so objectives and level
 * events can follow it: `finished` holds once the last beat has spawned (e.g. "Survive the horde").
 *
 * Lanes (`spawnLanes`) build the beats for several spawn areas that run the same clusters at their own
 * offset, e.g. a horde arriving from three doors in turn.
 */

import type { TriggerCondition, TriggerDef } from '../game/triggers/triggerTypes';
import type { SpawnRect, SpawnWaveEntry, VictoryCondition } from './types';

/** One step of a sequence: `spawns`, `atSeconds` of battle time after the sequence starts. */
export interface SpawnSequenceBeat {
    atSeconds: number;
    spawns: readonly SpawnWaveEntry[];
}

export interface SpawnSequenceDef {
    /** Prefix for the trigger ids and the battle variable. Never rename once shipped (checkpoints key on it). */
    id: string;
    /** The sequence starts the first tick all of these hold (e.g. an objective completed). */
    startWhen: readonly TriggerCondition[];
    beats: readonly SpawnSequenceBeat[];
}

export interface SpawnSequence {
    /** Add these to the mission's `triggers`. */
    triggers: TriggerDef[];
    /** Fires when the sequence starts; level events can gate on it with `afterTrigger`. */
    startTriggerId: string;
    /** Battle variable holding how many beats have fired. */
    beatsVariable: string;
    beatCount: number;
    /** Battle seconds from the start to the last beat. */
    durationSeconds: number;
    /** Holds once every beat has spawned. */
    finished: VictoryCondition;
}

export function spawnSequence(def: SpawnSequenceDef): SpawnSequence {
    if (def.beats.length === 0) throw new Error(`spawnSequence ${def.id}: no beats`);
    const startTriggerId = `${def.id}_start`;
    const beatsVariable = `${def.id}_beats`;
    // Stable order by time, so the beat counter only goes up (beats due on the same tick fire in list order).
    const beats = def.beats
        .map((beat, index) => ({ beat, index }))
        .sort((a, b) => a.beat.atSeconds - b.beat.atSeconds || a.index - b.index)
        .map(({ beat }) => beat);
    const triggers: TriggerDef[] = [
        { id: startTriggerId, events: [{ type: 'everyTick' }], conditions: [...def.startWhen], actions: [] },
        ...beats.map((beat, i): TriggerDef => ({
            id: `${def.id}_beat_${i}`,
            events: [{ type: 'everyTick' }],
            conditions: [{ type: 'triggerFired', triggerId: startTriggerId, afterSeconds: beat.atSeconds }],
            actions: [
                { type: 'spawnWave', spawns: beat.spawns.map((s) => ({ ...s })) },
                { type: 'setBattleVariable', variable: beatsVariable, value: i + 1 },
            ],
        })),
    ];
    return {
        triggers,
        startTriggerId,
        beatsVariable,
        beatCount: beats.length,
        durationSeconds: beats[beats.length - 1]!.atSeconds,
        finished: { type: 'battleVariableAtLeast', variable: beatsVariable, value: beats.length },
    };
}

/** A spawn area and when it starts, for `spawnLanes`. */
export interface SpawnLane {
    /** Where this lane's units rise (mission-global cells; `spawnBehaviour: 'anywhere'`). */
    rect: SpawnRect;
    /** Seconds after the sequence start of this lane's first cluster. */
    offsetSeconds: number;
}

/**
 * Beats for every lane running the same clusters: cluster `i` of a lane spawns in its rect at
 * `lane.offsetSeconds + i * clusterGapSeconds`. Each cluster is a list of entries (their own counts and
 * stacks); `spawnBehaviour`, `spawnRect` and `spawnZoneId` / `spawnTarget` are set from the lane.
 */
export function spawnLanes(
    lanes: readonly SpawnLane[],
    clusters: readonly (readonly SpawnWaveEntry[])[],
    clusterGapSeconds: number,
): SpawnSequenceBeat[] {
    return lanes.flatMap((lane) =>
        clusters.map((cluster, i) => ({
            atSeconds: lane.offsetSeconds + i * clusterGapSeconds,
            spawns: cluster.map(({ spawnZoneId: _zone, spawnTarget: _target, ...entry }) => ({
                ...entry,
                spawnBehaviour: 'anywhere' as const,
                spawnRect: { ...lane.rect },
            })),
        })),
    );
}
