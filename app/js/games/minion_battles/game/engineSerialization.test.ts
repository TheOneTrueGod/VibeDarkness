/**
 * Pins the exact checkpoint shape written by `GameEngine.toJSON` (and the fromJSON -> toJSON round trip).
 * The golden file was generated before `toJSON` / `fromJSON` moved into `engineSerialization.ts`;
 * any diff means the checkpoint format changed (see `game-engine` skill, "Checkpoint versioning").
 */
import { describe, expect, it } from 'vitest';
import '../abilities/AbilityRegistry';
import { applyBleedStack } from '../buffs/bleedRuntime';
import { TerrainGrid } from '../terrain/TerrainGrid';
import { TerrainManager } from '../terrain/TerrainManager';
import { TerrainType } from '../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import { resetGameObjectIdCounter } from './GameObject';
import { GameEngine } from './GameEngine';
import type { SerializedGameState } from './types';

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
    /** Light Blast and Lanternite Strike: uses that come back at different paces. */
    const LIMITED_USE_ABILITIES = ['0801', '0010'];
    const GRID = { w: 24, h: 16, cell: 40 };
    const END_TICK = 900;

    interface BattleRun {
        /** Bleed hits and round starts, in order, so a mismatch reads as "one tick too many". */
        log: string[];
        fingerprint: string;
        state: SerializedGameState;
    }

    function recordMilestones(engine: GameEngine, log: string[]): void {
        engine.eventBus.on('damage_taken', (e) => log.push(`tick ${engine.gameTick}: bleed ${e.amount}`));
        engine.eventBus.on('round_start', (e) => log.push(`tick ${engine.gameTick}: round ${e.roundNumber} starts`));
    }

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

    /** A bleeding dummy and a player who has spent every use, run to `END_TICK`; saved and restored once at `saveWhen`. */
    function runBattle(
        saveWhen?: (engine: GameEngine) => boolean,
        edit?: (saved: SerializedGameState) => void,
    ): BattleRun {
        resetGameObjectIdCounter(1);
        let engine = buildTinyBattleEngine({ gridW: GRID.w, gridH: GRID.h, cellSize: GRID.cell, localPlayerId: P });
        const player = spawnTinyPlayerUnit(engine, {
            playerId: P,
            x: 100,
            y: 100,
            abilities: LIMITED_USE_ABILITIES,
        });
        const dummy = placeTargetDummy(engine, { x: 400, y: 300 });
        applyBleedStack(dummy, engine.gameTime, engine.roundNumber, 200);

        const log: string[] = [];
        recordMilestones(engine, log);
        const playerId = player.id;
        let restoredOnce = false;
        while (engine.gameTick < END_TICK) {
            const before = engine.gameTick;
            stepAnsweringPauses(engine);
            if (engine.gameTick === before) continue;
            // Spend everything late in round 1, so uses are recovering across the round boundary.
            if (engine.gameTick === 590) {
                for (const runtime of Object.values(engine.getUnit(playerId)!.abilityRuntime)) runtime.currentUses = 0;
            }
            if (!restoredOnce && saveWhen?.(engine)) {
                restoredOnce = true;
                engine = saveAndRestore(engine, edit);
                recordMilestones(engine, log);
            }
        }
        if (saveWhen && !restoredOnce) throw new Error('the battle was never saved');
        return { log, fingerprint: engine.getRuntimeFingerprintHex(), state: stripVolatile(engine.toJSON()) };
    }

    it.each<[string, (engine: GameEngine) => boolean]>([
        ['in the first moments of a round', (e) => e.gameTick === 10],
        ['in the middle of a round', (e) => e.gameTick === 330],
        ['exactly on a round boundary', (e) => e.roundNumber === 2],
        ['on the first tick of a new round', (e) => e.roundNumber === 2 && e.gameTick > 600],
    ])('saved %s', (_name, saveWhen) => {
        const unbroken = runBattle();
        const restored = runBattle(saveWhen);

        expect(restored.log).toEqual(unbroken.log);
        expect(restored.state).toEqual(unbroken.state);
        // Host and resynced client compare these every tick.
        expect(restored.fingerprint).toBe(unbroken.fingerprint);
    });

    it('an old checkpoint without the milestones still loads, and does not start its round again', () => {
        const restored = runBattle((e) => e.gameTick === 330, (saved) => delete saved.roundMilestones);
        expect(restored.log.filter((line) => line.endsWith('starts'))).toEqual([
            'tick 1: round 1 starts',
            'tick 601: round 2 starts',
        ]);
    });
});
