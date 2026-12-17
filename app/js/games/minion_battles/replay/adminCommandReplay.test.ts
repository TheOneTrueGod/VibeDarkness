/**
 * Admin commands replay (`docs/plans/admin-join-in-progress.md`, Step 13): a live run with admin rows in its order
 * log is reproduced by `Replay` from the tick-0 state plus the log, and by a seek that starts from a checkpoint
 * taken before the admin tick (the Lobby Archive "Watch Replay" and "Replay from start" paths).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import { GameEngine } from '../game/GameEngine';
import { resetGameObjectIdCounter } from '../game/GameObject';
import type { BattleOrder, SerializedGameState } from '../game/types';
import { buildAdminCommandOrder } from '../game/admin/adminCommandTypes';
import { PLAYER_CHARACTER_ID } from '../game/units/unit_defs/unitDef';
import { CORE_ITEM_IDS } from '../character_defs/items';
import { CELL_SIZE, TerrainGrid } from '../terrain/TerrainGrid';
import { TerrainManager } from '../terrain/TerrainManager';
import { TerrainType } from '../terrain/TerrainType';
import { Replay } from './Replay';

const P1 = TINY_BATTLE_PLAYER_ID;
const ADMIN = 'admin_p';
const LIVE_TICKS = 300;
const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;

type LoggedOrder = { atTick: number; order: BattleOrder };

function freshTerrain(): TerrainManager {
    return new TerrainManager(new TerrainGrid(30, 14, CELL_SIZE, TerrainType.Grass));
}

/** Both the live run and the replay restore from this state, as the real replay does. */
function restoreEngine(state: SerializedGameState): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = GameEngine.fromJSON(state, P1, freshTerrain());
    engine.recordTickStateHistory = false;
    return engine;
}

function seedState(): SerializedGameState {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: 30, gridH: 14, localPlayerId: P1, grass: true });
    spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(3), y: cell(3), abilities: [] });
    const state = JSON.parse(JSON.stringify(engine.toJSON())) as SerializedGameState;
    engine.destroy();
    return state;
}

function adminOrders(): BattleOrder[] {
    return [
        buildAdminCommandOrder({
            commandId: 'adm_join',
            issuerPlayerId: ADMIN,
            command: {
                kind: 'joinCharacter',
                at: { x: cell(8), y: cell(8) },
                character: {
                    characterId: 'char_admin',
                    name: 'Admin Hero',
                    portraitId: 'warrior',
                    equippedItemIds: [CORE_ITEM_IDS.CommandCore, '002'],
                    researchTrees: {},
                },
            },
        }),
        buildAdminCommandOrder({
            commandId: 'adm_boss',
            issuerPlayerId: ADMIN,
            command: { kind: 'spawnUnitDef', characterId: 'alpha_wolf', teamId: 'enemy', at: { x: cell(14), y: cell(8) }, control: 'ai' },
        }),
    ];
}

interface LiveRun {
    orders: LoggedOrder[];
    tick: number;
    fingerprint: string;
    /** Serialized end state (compared where a checkpoint restore makes the running fingerprint incomparable). */
    endState: string;
    adminTick: number;
    checkpoint: { tick: number; state: SerializedGameState };
}

/** A live battle: the admin rows are injected at its second pause plane, like the host would. */
function playLive(initial: SerializedGameState): LiveRun {
    const engine = restoreEngine(initial);
    const orders: LoggedOrder[] = [];
    let planes = 0;
    let adminTick = -1;
    let checkpoint: LiveRun['checkpoint'] | null = null;
    let checkpointDueTick = -1;
    while (engine.gameTick < LIVE_TICKS) {
        engine.stepSimulationFixedTicks(1);
        if (checkpoint === null && checkpointDueTick >= 0 && engine.gameTick >= checkpointDueTick && !engine.waitingForOrders) {
            checkpoint = {
                tick: engine.gameTick,
                state: JSON.parse(JSON.stringify(engine.toJSON())) as SerializedGameState,
            };
        }
        const waiting = engine.waitingForOrders;
        if (!waiting) continue;
        planes += 1;
        if (planes === 1) checkpointDueTick = waiting.atTick + 3;
        if (planes === 2) {
            adminTick = waiting.atTick;
            for (const order of adminOrders()) {
                orders.push({ atTick: waiting.atTick, order });
                engine.state.orderMgr.queueOrder(waiting.atTick, order);
            }
        }
        for (const waiter of waiting.waiters) {
            const order: BattleOrder = { unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true };
            orders.push({ atTick: waiting.atTick, order });
            engine.state.orderMgr.queueOrder(waiting.atTick, order);
        }
        engine.tryResumeParallel();
    }
    expect(planes).toBeGreaterThanOrEqual(2);
    expect(checkpoint).not.toBeNull();
    expect(checkpoint!.tick).toBeLessThan(adminTick);
    const result: LiveRun = {
        orders,
        tick: engine.gameTick,
        fingerprint: engine.getRuntimeFingerprintHex(),
        endState: JSON.stringify(engine.toJSON()),
        adminTick,
        checkpoint: checkpoint!,
    };
    expect(engine.units.some((u) => u.ownerId === ADMIN && u.characterId === PLAYER_CHARACTER_ID)).toBe(true);
    engine.destroy();
    return result;
}

let warnSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    warnSpy.mockRestore();
});

describe('admin commands replay', () => {
    it('replays the order log (with admin rows) from the tick-0 state to the live fingerprint', () => {
        const initial = seedState();
        const live = playLive(initial);
        expect(live.orders.some((o) => o.order.adminCommand !== undefined)).toBe(true);

        const replay = new Replay({
            createEngine: () => restoreEngine(initial),
            orders: live.orders,
            untilTick: live.tick,
        });
        replay.step(live.tick + 50);
        const engine = replay.getEngine();
        expect(engine.gameTick).toBe(live.tick);
        expect(replay.getCurrentFingerprint()).toBe(live.fingerprint);
        expect(engine.units.some((u) => u.ownerId === ADMIN && u.characterId === PLAYER_CHARACTER_ID)).toBe(true);
        expect(engine.units.some((u) => u.characterId === 'alpha_wolf')).toBe(true);
        replay.dispose();
    });

    it('a seek that starts from a checkpoint before the admin tick reaches the same end state', () => {
        const initial = seedState();
        const live = playLive(initial);

        const replay = new Replay({
            createEngine: () => restoreEngine(initial),
            checkpoints: [{ tick: live.checkpoint.tick, createEngine: () => restoreEngine(live.checkpoint.state) }],
            orders: live.orders,
            untilTick: live.tick,
        });
        // A restored engine restarts its running fingerprint, so the checkpoint path compares the serialized state.
        replay.seek(live.tick);
        expect(replay.getEngine().gameTick).toBe(live.tick);
        expect(JSON.stringify(replay.getEngine().toJSON())).toBe(live.endState);
        expect(replay.getGaps()).toHaveLength(0);

        // Backwards past the admin tick and forwards again: the hero disappears, then comes back.
        replay.seek(live.adminTick - 1);
        expect(replay.getEngine().units.some((u) => u.ownerId === ADMIN)).toBe(false);
        replay.seek(live.tick);
        expect(JSON.stringify(replay.getEngine().toJSON())).toBe(live.endState);
        replay.dispose();
    });
});
