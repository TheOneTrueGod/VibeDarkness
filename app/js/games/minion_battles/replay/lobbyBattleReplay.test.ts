import { describe, expect, it } from 'vitest';
import type { BattleOrderRecord } from '../../../types';
import { GameEngine } from '../game/GameEngine';
import { Unit } from '../game/units/Unit';
import { resetGameObjectIdCounter } from '../game/GameObject';
import { CELL_SIZE, TerrainGrid } from '../terrain/TerrainGrid';
import type { BattleOrder, SerializedGameState } from '../game/types';
import type { TriggerDef } from '../game/triggers/triggerTypes';
import type { IBaseMissionDef } from '../storylines/BaseMissionDef';
import { loadLobbyBattleReplay, type LobbyBattleRecording } from './lobbyBattleReplay';

const VICTORY_AFTER_SECONDS = 2;

/** Won by surviving: the battle ends in victory on its own while players are still giving orders. */
const TRIGGERS: TriggerDef[] = [
    { id: 'start', events: [{ type: 'everyTick' }], actions: [] },
    {
        id: 'end',
        events: [{ type: 'everyTick' }],
        conditions: [{ type: 'triggerFired', triggerId: 'start', afterSeconds: VICTORY_AFTER_SECONDS }],
        actions: [{ type: 'victory' }],
    },
];

const MISSION = {
    missionId: 'stub_survive',
    name: 'Stub Survive',
    segmentIds: [],
    composeMap: () => null,
    createTerrain: () => new TerrainGrid(20, 20),
    triggers: TRIGGERS,
    lightLevelEnabled: false,
} as unknown as IBaseMissionDef;
const MISSIONS = { [MISSION.missionId]: MISSION };

function seedInitialState(): SerializedGameState {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 11 });
    engine.addUnit(
        new Unit({
            id: 'unit_p1',
            x: 6.5 * CELL_SIZE,
            y: 6.5 * CELL_SIZE,
            hp: 100,
            maxHp: 100,
            speed: 120,
            teamId: 'player',
            ownerId: 'p1',
            characterId: 'player',
            portraitId: 'warrior',
            name: 'p1',
        }),
    );
    const state = engine.toJSON() as SerializedGameState;
    engine.destroy();
    return state;
}

/** Play "live" until the mission declares victory, as a battle page does before it reports its recording. */
function playToVictory(initialState: SerializedGameState): { orders: BattleOrderRecord[]; endTick: number } {
    resetGameObjectIdCounter(1);
    const engine = GameEngine.fromJSON(initialState, 'p1', null, { inferMissingOrderPause: false });
    engine.setTriggers(TRIGGERS);
    engine.isPaused = false;
    let endTick: number | null = null;
    engine.state.levelEventManager.setOnVictory(() => {
        endTick = engine.gameTick;
    });
    const orders: BattleOrderRecord[] = [];
    for (let i = 0; i < 1000 && endTick == null; i++) {
        engine.stepSimulationFixedTicks(1);
        const waiting = engine.waitingForOrders;
        if (!waiting) continue;
        for (const waiter of waiting.waiters) {
            const order: BattleOrder = { unitId: waiter.unitId, abilityId: 'wait', targets: [], endTurn: true };
            orders.push({ atTick: waiting.atTick, playerId: 'p1', order, idHash: `${waiting.atTick}` });
            engine.state.orderMgr.queueOrder(waiting.atTick, order);
        }
        engine.tryResumeParallel();
    }
    engine.destroy();
    if (endTick == null) throw new Error('the live battle never ended');
    return { orders, endTick };
}

function clientFor(state: SerializedGameState | null, orders: BattleOrderRecord[]) {
    return {
        getBattleInitialState: async () => (state ? { state, initialFingerprint: '' } : null),
        getBattleOrdersRange: async () => ({ orders }),
    };
}

function recording(over: Partial<LobbyBattleRecording> = {}): LobbyBattleRecording {
    return { lobbyId: 'ABC123', gameId: 'game_1', missionId: MISSION.missionId, viewerPlayerId: 'p1', endTick: 0, ...over };
}

describe('lobby battle replay', () => {
    it('plays a won battle back to the same victory on the same tick, then finishes as ended', async () => {
        const initialState = seedInitialState();
        const live = playToVictory(initialState);
        expect(live.orders.length).toBeGreaterThan(0);

        const result = await loadLobbyBattleReplay(
            clientFor(initialState, live.orders),
            recording({ endTick: live.endTick }),
            { missions: MISSIONS },
        );
        if (!result.ok) throw new Error(result.error);
        const { replay } = result.value;
        const levelEvents = () => replay.getEngine().state.levelEventManager;

        replay.step(live.endTick - 1);
        expect(replay.isFinished()).toBe(false);
        expect(levelEvents().isTerminal).toBe(false);

        replay.step(100);
        expect(replay.getEngine().gameTick).toBe(live.endTick);
        expect(levelEvents().getTerminalOutcome()?.kind).toBe('victory');
        expect(replay.getEndReason()).toBe('ended');

        // Watching part of it again reaches the same end.
        replay.seek(10);
        expect(replay.isFinished()).toBe(false);
        replay.step(live.endTick);
        expect(replay.getEndReason()).toBe('ended');
        replay.dispose();
    });

    it('finishes as ended when the level ends before the recorded end tick, not as stalled', async () => {
        const initialState = seedInitialState();
        const live = playToVictory(initialState);
        const result = await loadLobbyBattleReplay(
            clientFor(initialState, live.orders),
            recording({ endTick: live.endTick + 500 }),
            { missions: MISSIONS },
        );
        if (!result.ok) throw new Error(result.error);
        const { replay } = result.value;
        replay.step(live.endTick + 500);
        expect(replay.getEngine().gameTick).toBe(live.endTick);
        expect(replay.getEndReason()).toBe('ended');
        replay.dispose();
    });

    it('reports a battle it cannot replay instead of building one', async () => {
        const noStart = await loadLobbyBattleReplay(clientFor(null, []), recording(), { missions: MISSIONS });
        expect(noStart.ok).toBe(false);
        const noMission = await loadLobbyBattleReplay(clientFor(seedInitialState(), []), recording(), { missions: {} });
        expect(noMission.ok).toBe(false);
    });
});
