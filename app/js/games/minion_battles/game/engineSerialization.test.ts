/**
 * Pins the exact checkpoint shape written by `GameEngine.toJSON` (and the fromJSON -> toJSON round trip).
 * The golden file was generated before `toJSON` / `fromJSON` moved into `engineSerialization.ts`;
 * any diff means the checkpoint format changed (see `game-engine` skill, "Checkpoint versioning").
 */
import { describe, expect, it } from 'vitest';
import '../abilities/AbilityRegistry';
import { applyBleedStack } from '../buffs/bleedRuntime';
import { DISEASE_CLOUD_ABILITY_ID, DiseaseCloudAbility } from '../card_defs/11_enemy_husk/1103_DiseaseCloud/1103Ability';
import { ENEMY_HUSK } from '../constants/enemyConstants';
import { TerrainGrid } from '../terrain/TerrainGrid';
import { TerrainManager } from '../terrain/TerrainManager';
import { TerrainType } from '../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import type { BattleRules } from './battleRules';
import { resetGameObjectIdCounter } from './GameObject';
import { GameEngine } from './GameEngine';
import type { SerializedGameState } from './types';
import { createUnitFromSpawnConfig } from './units/index';

const P = TINY_BATTLE_PLAYER_ID;

function stripVolatile(state: SerializedGameState): SerializedGameState {
    // performanceLog holds wall-clock timings; everything else must be deterministic.
    const { performanceLog: _performanceLog, ...rest } = state;
    return rest as SerializedGameState;
}

/** One tick; answers an open parallel order pause with a wait so the sim keeps ticking. */
function stepAnsweringPauses(engine: GameEngine): void {
    const batch = engine.waitingForOrders;
    if (batch) {
        for (const w of batch.waiters) {
            engine.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
        }
        engine.tryResumeParallel();
    }
    engine.stepSimulationFixedTicks(1);
}

function buildEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: 24, gridH: 16, localPlayerId: P, grass: true });
    spawnTinyPlayerUnit(engine, { playerId: P, x: 100, y: 100, abilities: [] });
    placeTargetDummy(engine, { x: 400, y: 300 });
    engine.registerPlayerControl([], { boss: P });
    // Long enough to cover round start, a light tick, ...
    for (let i = 0; i < 130; i++) stepAnsweringPauses(engine);
    return engine;
}

describe('engine serialization', () => {
    it('toJSON output is byte-identical to the golden checkpoint', async () => {
        const engine = buildEngine();
        const json = JSON.stringify(stripVolatile(engine.toJSON()), null, 2);
        await expect(json).toMatchFileSnapshot('./__snapshots__/engineSerialization.toJSON.json');
    });

    it('fromJSON -> toJSON round trips to the same JSON', () => {
        const engine = buildEngine();
        const first = stripVolatile(engine.toJSON());
        const restored = GameEngine.fromJSON(
            JSON.parse(JSON.stringify(first)) as SerializedGameState,
            P,
            engine.terrainManager,
        );
        const second = stripVolatile(restored.toJSON());
        expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    });
});

describe('a battle restored from a snapshot continues like the one that was never saved', () => {
    const GRID = { w: 24, h: 16, cell: 40 };
    const END_TICK = 900;

    interface BattleScript {
        start: () => GameEngine;
        /** Log what must not change. Called for the first engine and again for a restored one (its bus is new). */
        record: (engine: GameEngine, log: string[]) => void;
        afterTick?: (engine: GameEngine, log: string[]) => void;
    }

    interface BattleRun {
        /** What happened, in order, so a mismatch reads as "one tick too many". */
        log: string[];
        fingerprint: string;
        state: SerializedGameState;
    }

    type SaveWhen = (engine: GameEngine, log: readonly string[]) => boolean;

    /** What a reload or a resyncing client does: a new engine and terrain built from the JSON alone. */
    function saveAndRestore(engine: GameEngine, edit?: (saved: SerializedGameState) => void): GameEngine {
        const saved = JSON.parse(JSON.stringify(engine.toJSON())) as SerializedGameState;
        edit?.(saved);
        const terrain = new TerrainManager(new TerrainGrid(GRID.w, GRID.h, GRID.cell, TerrainType.Grass));
        const restored = GameEngine.fromJSON(saved, P, terrain, {
            checkpointRuntimeFingerprintHex: engine.getRuntimeFingerprintHex(),
        });
        restored.setMissionLightConfig(false, 0);
        return restored;
    }

    function buildGridEngine(battleRules?: Partial<BattleRules>): GameEngine {
        resetGameObjectIdCounter(1);
        return buildTinyBattleEngine({ gridW: GRID.w, gridH: GRID.h, cellSize: GRID.cell, localPlayerId: P, battleRules });
    }

    /** Runs the script to `END_TICK`; saved and restored once, at `saveWhen`. */
    function runBattle(
        script: BattleScript,
        saveWhen?: SaveWhen,
        edit?: (saved: SerializedGameState) => void,
    ): BattleRun {
        let engine = script.start();
        const log: string[] = [];
        script.record(engine, log);
        let restoredOnce = false;
        while (engine.gameTick < END_TICK) {
            const before = engine.gameTick;
            stepAnsweringPauses(engine);
            if (engine.gameTick === before) continue;
            script.afterTick?.(engine, log);
            if (!restoredOnce && saveWhen?.(engine, log)) {
                restoredOnce = true;
                engine = saveAndRestore(engine, edit);
                script.record(engine, log);
            }
        }
        if (saveWhen && !restoredOnce) throw new Error('the battle was never saved');
        return { log, fingerprint: engine.getRuntimeFingerprintHex(), state: stripVolatile(engine.toJSON()) };
    }

    function expectSameBattle(restored: BattleRun, unbroken: BattleRun): void {
        expect(restored.log).toEqual(unbroken.log);
        expect(restored.state).toEqual(unbroken.state);
        // Host and resynced client compare these every tick.
        expect(restored.fingerprint).toBe(unbroken.fingerprint);
    }

    describe('round milestones: a bleeding dummy and a player who has spent every use', () => {
        /** Light Blast and Lanternite Strike: uses that come back at different paces. */
        const LIMITED_USE_ABILITIES = ['0801', '0010'];

        const BLEEDING: BattleScript = {
            start: () => {
                const engine = buildGridEngine();
                spawnTinyPlayerUnit(engine, { playerId: P, x: 100, y: 100, abilities: LIMITED_USE_ABILITIES });
                const dummy = placeTargetDummy(engine, { x: 400, y: 300 });
                applyBleedStack(dummy, engine.gameTime, engine.roundNumber, 200);
                return engine;
            },
            record: (engine, log) => {
                engine.eventBus.on('damage_taken', (e) => log.push(`tick ${engine.gameTick}: bleed ${e.amount}`));
                engine.eventBus.on('round_start', (e) =>
                    log.push(`tick ${engine.gameTick}: round ${e.roundNumber} starts`),
                );
            },
            // Spend everything late in round 1, so uses are recovering across the round boundary.
            afterTick: (engine) => {
                if (engine.gameTick !== 590) return;
                const player = engine.units.find((u) => u.ownerId === P)!;
                for (const runtime of Object.values(player.abilityRuntime)) runtime.currentUses = 0;
            },
        };

        it.each<[string, SaveWhen]>([
            ['in the first moments of a round', (e) => e.gameTick === 10],
            ['in the middle of a round', (e) => e.gameTick === 330],
            ['exactly on a round boundary', (e) => e.roundNumber === 2],
            ['on the first tick of a new round', (e) => e.roundNumber === 2 && e.gameTick > 600],
        ])('saved %s', (_name, saveWhen) => {
            expectSameBattle(runBattle(BLEEDING, saveWhen), runBattle(BLEEDING));
        });

        it('an old checkpoint without the milestones still loads, and does not start its round again', () => {
            const restored = runBattle(BLEEDING, (e) => e.gameTick === 330, (saved) => delete saved.roundMilestones);
            expect(restored.log.filter((line) => line.endsWith('starts'))).toEqual([
                'tick 1: round 1 starts',
                'tick 601: round 2 starts',
            ]);
        });
    });

    /**
     * A Husk may lob Disease Cloud only so many times a round (`aiSettings.maxUsesPerRound`), and its Miasma leaves
     * gas whenever it changes tile.
     */
    describe.each<[string, Partial<BattleRules>]>([
        ['turn based', {}],
        ['real time', { realTime: true }],
    ])('a Husk hunting a player, %s', (_mode, battleRules) => {
        const HUSK_ID = 'husk';
        const LOB = `uses ${DISEASE_CLOUD_ABILITY_ID}`;
        const LOBS_PER_ROUND = DiseaseCloudAbility.aiSettings!.maxUsesPerRound!;

        const HUSK_HUNT: BattleScript = {
            start: () => {
                const engine = buildGridEngine(battleRules);
                const player = spawnTinyPlayerUnit(engine, { playerId: P, x: 100, y: 300, abilities: [] });
                player.hp = player.maxHp = 100_000;
                const husk = createUnitFromSpawnConfig(
                    { ...ENEMY_HUSK, id: HUSK_ID, x: 500, y: 300, ownerId: 'ai' },
                    engine.eventBus,
                    engine,
                );
                engine.addUnit(husk, 'initialGameSpawn');
                return engine;
            },
            record: (engine, log) => {
                engine.eventBus.on('ability_used', (e) => {
                    if (e.unitId === HUSK_ID) log.push(`tick ${engine.gameTick}: uses ${e.abilityId}`);
                });
                engine.eventBus.on('round_start', (e) =>
                    log.push(`tick ${engine.gameTick}: round ${e.roundNumber} starts`),
                );
            },
            afterTick: (engine, log) => {
                const gas = `gas on ${engine.terrainLayers.allEffects.size} tiles`;
                const lastGas = log.filter((line) => line.includes('gas on')).pop();
                if (!lastGas?.endsWith(gas)) log.push(`tick ${engine.gameTick}: ${gas}`);
            },
        };

        const lobsIn = (log: readonly string[]): number => log.filter((line) => line.endsWith(LOB)).length;
        const lobsInRoundOne = (log: readonly string[]): number =>
            lobsIn(log.slice(0, log.findIndex((line) => line.endsWith('round 2 starts'))));

        /** True on the last tick before the Husk walks onto its third tile. */
        function beforeATileChange(unbroken: BattleRun): SaveWhen {
            const line = unbroken.log.find((l) => l.endsWith('gas on 2 tiles'))!;
            const changeTick = Number(/^tick (\d+):/.exec(line)![1]);
            return (engine) => engine.gameTick === changeTick - 1;
        }

        it('saved with no lobs left this round: no more until the next round', () => {
            const unbroken = runBattle(HUSK_HUNT);
            const restored = runBattle(HUSK_HUNT, (_e, log) => lobsIn(log) === LOBS_PER_ROUND);

            expect(lobsInRoundOne(unbroken.log)).toBe(LOBS_PER_ROUND);
            expect(lobsInRoundOne(restored.log)).toBe(LOBS_PER_ROUND);
            expectSameBattle(restored, unbroken);
        });

        it('saved with some lobs left this round: only those are left', () => {
            expectSameBattle(runBattle(HUSK_HUNT, (_e, log) => lobsIn(log) === 1), runBattle(HUSK_HUNT));
        });

        it('saved right before it changes tile: the tile change still counts', () => {
            const unbroken = runBattle(HUSK_HUNT);
            expectSameBattle(runBattle(HUSK_HUNT, beforeATileChange(unbroken)), unbroken);
        });

        it('is not disturbed by a second engine built from its snapshot (a preview, a replay)', () => {
            const unbroken = runBattle(HUSK_HUNT);
            const isBeforeTileChange = beforeATileChange(unbroken);
            const watched = runBattle({
                ...HUSK_HUNT,
                afterTick: (engine, log) => {
                    HUSK_HUNT.afterTick!(engine, log);
                    if (isBeforeTileChange(engine, log)) saveAndRestore(engine);
                },
            });
            expectSameBattle(watched, unbroken);
        });

        it('an old checkpoint without the use counts and tiles still loads, and tracks both again', () => {
            const isOutOfLobs: SaveWhen = (_e, log) => lobsIn(log) === LOBS_PER_ROUND;
            const { log, state } = runBattle(HUSK_HUNT, isOutOfLobs, (saved) => {
                delete saved.abilityUsesThisRound;
                for (const unit of saved.units) delete unit.lastTile;
            });
            // Its count starts from none, so it may lob as often again, but no more than that.
            expect(lobsInRoundOne(log)).toBeLessThanOrEqual(2 * LOBS_PER_ROUND);
            const husk = state.units.find((u) => u.id === HUSK_ID)!;
            expect(husk.lastTile).toEqual({
                col: Math.floor((husk.x as number) / GRID.cell),
                row: Math.floor((husk.y as number) / GRID.cell),
                airborne: false,
            });
        });
    });
});
