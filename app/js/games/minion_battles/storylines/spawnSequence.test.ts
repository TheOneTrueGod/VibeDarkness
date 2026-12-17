import { describe, it, expect } from 'vitest';
import { spawnLanes, spawnSequence } from './spawnSequence';
import type { SpawnWaveEntry } from './types';

const entry = (characterId: string): SpawnWaveEntry => ({ characterId, unitAITreeId: 'hunt' });

describe('spawnSequence', () => {
    it('starts on its conditions, then fires each beat its seconds after the start and counts the beats', () => {
        const seq = spawnSequence({
            id: 'seq',
            startWhen: [{ type: 'objectiveCompleted', objectiveId: 'go' }],
            beats: [
                { atSeconds: 2, spawns: [entry('b')] },
                { atSeconds: 0, spawns: [entry('a')] },
            ],
        });
        expect(seq.triggers[0]).toMatchObject({
            id: seq.startTriggerId,
            events: [{ type: 'everyTick' }],
            conditions: [{ type: 'objectiveCompleted', objectiveId: 'go' }],
        });
        // Beats in time order; each sets the counter to how many have fired.
        expect(seq.triggers.slice(1).map((t) => [t.conditions, t.actions])).toEqual([
            [
                [{ type: 'triggerFired', triggerId: seq.startTriggerId, afterSeconds: 0 }],
                [
                    { type: 'spawnWave', spawns: [entry('a')] },
                    { type: 'setBattleVariable', variable: seq.beatsVariable, value: 1 },
                ],
            ],
            [
                [{ type: 'triggerFired', triggerId: seq.startTriggerId, afterSeconds: 2 }],
                [
                    { type: 'spawnWave', spawns: [entry('b')] },
                    { type: 'setBattleVariable', variable: seq.beatsVariable, value: 2 },
                ],
            ],
        ]);
        expect(seq.finished).toEqual({ type: 'battleVariableAtLeast', variable: seq.beatsVariable, value: 2 });
        expect(seq.durationSeconds).toBe(2);
        expect(new Set(seq.triggers.map((t) => t.id)).size).toBe(seq.triggers.length);
    });

    it('runs the same clusters through every lane at its own offset, inside its rect', () => {
        const west = { minCol: 0, minRow: 0, maxCol: 1, maxRow: 1 };
        const east = { minCol: 8, minRow: 0, maxCol: 9, maxRow: 1 };
        const beats = spawnLanes(
            [
                { rect: west, offsetSeconds: 0 },
                { rect: east, offsetSeconds: 1 },
            ],
            [[entry('a')], [entry('b'), { ...entry('c'), spawnZoneId: 'elsewhere' }]],
            0.25,
        );
        expect(beats.map((b) => [b.atSeconds, b.spawns.map((s) => [s.characterId, s.spawnRect, s.spawnBehaviour, s.spawnZoneId])])).toEqual([
            [0, [['a', west, 'anywhere', undefined]]],
            [0.25, [['b', west, 'anywhere', undefined], ['c', west, 'anywhere', undefined]]],
            [1, [['a', east, 'anywhere', undefined]]],
            [1.25, [['b', east, 'anywhere', undefined], ['c', east, 'anywhere', undefined]]],
        ]);
    });
});
