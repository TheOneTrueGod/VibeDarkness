import { describe, expect, it } from 'vitest';
import type { AdminLobbyReplay } from '../../../LobbyClient';
import { GameEngine } from '../game/GameEngine';
import { Unit } from '../game/units/Unit';
import { resetGameObjectIdCounter } from '../game/GameObject';
import { CELL_SIZE, TerrainGrid } from '../terrain/TerrainGrid';
import type { BattleOrder, SerializedGameState } from '../game/types';
import type { IBaseMissionDef } from '../storylines/BaseMissionDef';
import { buildArchivedLobbyReplay, defaultReplayViewerId } from './archivedLobbyReplay';

const FIXED_DT = 1 / 60;
const LIVE_TICKS = 160;

/** Smallest mission the snapshot loader accepts: an open grass field, no segments or events. */
const STUB_MISSION = {
    missionId: 'stub_field',
    name: 'Stub Field',
    segmentIds: [],
    composeMap: () => null,
    createTerrain: () => new TerrainGrid(20, 20),
    triggers: [],
    lightLevelEnabled: false,
} as unknown as IBaseMissionDef;

const PLAYERS: AdminLobbyReplay['players'] = [
    { id: 'p2', name: 'Guest', color: '#a3b3ff', isHost: false },
    { id: 'p1', name: 'Host', color: '#4ecdc4', isHost: true },
];

function seedInitialState(): SerializedGameState {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    for (const [i, ownerId] of ['p1', 'p2'].entries()) {
        engine.addUnit(
            new Unit({
                id: `unit_${ownerId}`,
                x: (6 + i * 2) * CELL_SIZE + CELL_SIZE / 2,
                y: 6 * CELL_SIZE + CELL_SIZE / 2,
                hp: 100,
                maxHp: 100,
                speed: 120,
                teamId: 'player',
                ownerId,
                characterId: 'player',
                portraitId: 'warrior',
                name: ownerId,
            }),
        );
    }
    const state = engine.toJSON() as SerializedGameState;
    engine.destroy();
    return state;
}

/** Play the battle "live", answering each order pause; returns the server-shaped order log. */
function playLive(initialState: SerializedGameState): {
    orders: AdminLobbyReplay['orders'];
    tick: number;
    fingerprint: string;
} {
    resetGameObjectIdCounter(1);
    const engine = GameEngine.fromJSON(initialState, 'p1', null);
    const orders: AdminLobbyReplay['orders'] = [];
    while (engine.gameTick < LIVE_TICKS) {
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        const waiting = engine.waitingForOrders;
        if (!waiting) continue;
        for (const waiter of waiting.waiters) {
            const unit = engine.getUnit(waiter.unitId)!;
            const col = Math.floor(unit.x / CELL_SIZE) + (waiting.atTick % 2 === 0 ? 1 : -1);
            const order: BattleOrder = {
                unitId: waiter.unitId,
                abilityId: 'wait',
                targets: [],
                movePath: [{ col, row: Math.floor(unit.y / CELL_SIZE) }],
                endTurn: true,
            };
            orders.push({ atTick: waiting.atTick, playerId: waiter.ownerId, order, idHash: `${waiting.atTick}` });
            engine.state.orderMgr.queueOrder(waiting.atTick, order);
        }
        engine.tryResumeParallel();
    }
    const result = { orders, tick: engine.gameTick, fingerprint: engine.getRuntimeFingerprintHex() };
    engine.destroy();
    return result;
}

function archiveData(overrides: Partial<AdminLobbyReplay> = {}): AdminLobbyReplay {
    return {
        lobbyId: 'ABC123',
        gameId: 'game_1',
        missionId: STUB_MISSION.missionId,
        initialState: seedInitialState(),
        orders: [],
        players: PLAYERS,
        endTick: null,
        checkpoints: [],
        ...overrides,
    };
}

describe('archived lobby replay', () => {
    it('plays the archived order log from tick 0 to the last recorded tick, matching the live battle', () => {
        const initialState = seedInitialState();
        const live = playLive(initialState);
        expect(live.orders.length).toBeGreaterThan(0);

        resetGameObjectIdCounter(1);
        const result = buildArchivedLobbyReplay(
            archiveData({ initialState, orders: live.orders, endTick: live.tick }),
            { missions: { [STUB_MISSION.missionId]: STUB_MISSION } },
        );
        if (!result.ok) throw new Error(result.error);
        const { replay, viewerPlayerId, endTick } = result.value;

        expect(replay.getEngine().gameTick).toBe(0);
        expect(viewerPlayerId).toBe('p1');
        expect(replay.getEngine().localPlayerId).toBe('p1');
        expect(endTick).toBe(live.tick);

        replay.step(live.tick + 100);
        expect(replay.getEngine().gameTick).toBe(live.tick);
        expect(replay.getEndReason()).toBe('reached');
        expect(replay.getCurrentFingerprint()).toBe(live.fingerprint);
        replay.dispose();
    });

    it('reports an unknown mission instead of building a replay', () => {
        const result = buildArchivedLobbyReplay(archiveData({ missionId: 'no_such_mission' }), { missions: {} });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toContain('no_such_mission');
    });

    it('opens on the host, else the first player, else the first player with a character', () => {
        const initialState = { characterSelections: { p9: 'char_x' } } as unknown as SerializedGameState;
        expect(defaultReplayViewerId({ players: PLAYERS, initialState })).toBe('p1');
        expect(defaultReplayViewerId({ players: [PLAYERS[0]], initialState })).toBe('p2');
        expect(defaultReplayViewerId({ players: [], initialState })).toBe('p9');
    });
});
