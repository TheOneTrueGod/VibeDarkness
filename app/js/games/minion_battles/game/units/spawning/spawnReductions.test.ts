import { describe, it, expect } from 'vitest';
import type { LevelEvent, SpawnWaveEntry } from '../../../storylines/types';
import type { TriggerCondition, TriggerDef } from '../../triggers/triggerTypes';
import {
    applySpawnReductions,
    collectProgressMilestones,
    reduceAtObjectiveProgress,
    spawnEntryCreatureCount,
} from './spawnReductions';

const wolf = (over: Partial<SpawnWaveEntry> = {}): SpawnWaveEntry => ({
    characterId: 'dark_wolf',
    unitAITreeId: 'hunt',
    spawnBehaviour: 'anywhere',
    ...over,
});

/** `atLeastRound` stands in for any condition; `met` lists the rounds that hold. */
const at = (round: number): TriggerCondition => ({ type: 'atLeastRound', round });
const metIf = (...rounds: number[]) => (cond: TriggerCondition) => cond.type === 'atLeastRound' && rounds.includes(cond.round);

describe('applySpawnReductions', () => {
    it('leaves an entry with no reductions, or none that hold, as it is', () => {
        const plain = wolf({ stackSize: 2 });
        expect(applySpawnReductions(plain, metIf())).toEqual([plain]);
        const reduced = wolf({ stackSize: 2, reductions: [{ when: at(1), creatures: 1 }] });
        expect(applySpawnReductions(reduced, metIf())).toEqual([reduced]);
    });

    it('shrinks a stack by the creatures removed', () => {
        const entry = wolf({ stackSize: 2, reductions: [{ when: at(1), creatures: 1 }] });
        const [single, ...rest] = applySpawnReductions(entry, metIf(1));
        expect(rest).toEqual([]);
        expect(single).toMatchObject({ characterId: 'dark_wolf', spawnCount: 1 });
        expect(single!.stackSize).toBeUndefined();
    });

    it('spawns full stacks plus one smaller stack for the remainder', () => {
        const entry = wolf({ spawnCount: 3, stackSize: 3, reductions: [{ when: at(1), creatures: 2 }] });
        const out = applySpawnReductions(entry, metIf(1));
        // 9 creatures less 2 = 7: two full stacks of 3, then a lone creature.
        expect(out.map((e) => [e.spawnCount, e.stackSize])).toEqual([
            [2, 3],
            [1, undefined],
        ]);
        expect(out.reduce((n, e) => n + spawnEntryCreatureCount(e), 0)).toBe(7);
    });

    it('adds up every reduction that holds, and disables the entry when a reduction names no count', () => {
        const entry = wolf({
            stackSize: 2,
            reductions: [
                { when: at(1), creatures: 1 },
                { when: at(2), creatures: 1 },
            ],
        });
        expect(applySpawnReductions(entry, metIf(1, 2))).toEqual([]);
        expect(applySpawnReductions(wolf({ spawnCount: 4, reductions: [{ when: at(1) }] }), metIf(1))).toEqual([]);
    });
});

describe('collectProgressMilestones', () => {
    const lights = (fraction: number, creatures?: number) => reduceAtObjectiveProgress('lights', fraction, creatures);

    it('reads every reduction keyed to the objective, merges equal thresholds and sorts them', () => {
        const events: LevelEvent[] = [
            {
                type: 'continuousSpawn',
                trigger: { intervalRounds: 1 },
                spawns: [wolf({ stackSize: 2, reductions: [lights(1, 1), lights(0.5, 1)] })],
            },
            {
                type: 'continuousSpawn',
                trigger: { intervalRounds: 2 },
                spawns: [
                    wolf({ reductions: [lights(0.75, 1), reduceAtObjectiveProgress('other', 0.2, 1)] }),
                    wolf({ characterId: 'slime', spawnCount: 2, reductions: [lights(0.5)] }),
                ],
            },
        ];
        const triggers: TriggerDef[] = [
            {
                id: 't',
                events: [{ type: 'everyTick' }],
                actions: [{ type: 'spawnWave', spawns: [wolf({ reductions: [lights(0.5, 1), { when: at(3), creatures: 1 }] })] }],
            } as TriggerDef,
        ];
        expect(collectProgressMilestones(events, triggers, 'lights')).toEqual([
            { fraction: 0.5, characterId: 'dark_wolf', creatures: 2 },
            { fraction: 0.5, characterId: 'slime', creatures: 2 },
            { fraction: 0.75, characterId: 'dark_wolf', creatures: 1 },
            { fraction: 1, characterId: 'dark_wolf', creatures: 1 },
        ]);
        expect(collectProgressMilestones(events, [], 'nothing')).toEqual([]);
    });
});
