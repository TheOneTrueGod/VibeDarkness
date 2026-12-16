import { describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../game/GameEngine';
import { Unit } from '../game/units/Unit';
import { resetGameObjectIdCounter } from '../game/GameObject';
import { CELL_SIZE } from '../terrain/TerrainGrid';
import type { BattleOrder, SerializedGameState } from '../game/types';
import { Replay } from './Replay';

const FIXED_DT = 1 / 60;
const LIVE_TICKS = 160;

function createTwoPlayerEngine(): GameEngine {
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 42 });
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
    return engine;
}

function waitOrder(engine: GameEngine, atTick: number, unitId: string): BattleOrder {
    const unit = engine.getUnit(unitId)!;
    const col = Math.floor(unit.x / CELL_SIZE);
    const row = Math.floor(unit.y / CELL_SIZE);
    const moveDelta = (atTick + unitId.length) % 2 === 0 ? 1 : -1;
    return { unitId, abilityId: 'wait', targets: [], movePath: [{ col: col + moveDelta, row }], endTurn: true };
}

/** A "live" battle: step, and answer each order pause the way players would. Returns the order log. */
function playLive(initialState: SerializedGameState): {
    orders: { atTick: number; order: BattleOrder }[];
    tick: number;
    fingerprint: string;
} {
    resetGameObjectIdCounter(1);
    const engine = GameEngine.fromJSON(initialState, 'p1', null);
    const orders: { atTick: number; order: BattleOrder }[] = [];
    while (engine.gameTick < LIVE_TICKS) {
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        const waiting = engine.waitingForOrders;
        if (!waiting) continue;
        for (const waiter of waiting.waiters) {
            const order = waitOrder(engine, waiting.atTick, waiter.unitId);
            orders.push({ atTick: waiting.atTick, order });
            engine.state.orderMgr.queueOrder(waiting.atTick, order);
        }
        engine.tryResumeParallel();
    }
    const result = { orders, tick: engine.gameTick, fingerprint: engine.getRuntimeFingerprintHex() };
    engine.destroy();
    return result;
}

function seedInitialState(): SerializedGameState {
    resetGameObjectIdCounter(1);
    const seed = createTwoPlayerEngine();
    const state = seed.toJSON() as SerializedGameState;
    seed.destroy();
    return state;
}

function replayEngineFactory(initialState: SerializedGameState): () => GameEngine {
    return () => {
        resetGameObjectIdCounter(1);
        return GameEngine.fromJSON(initialState, 'p1', null);
    };
}

describe('Replay', () => {
    it('replays the order log to the live tick and matches the live fingerprint', () => {
        const initialState = seedInitialState();
        const live = playLive(initialState);
        expect(live.orders.length).toBeGreaterThan(0);

        const replay = new Replay({
            createEngine: replayEngineFactory(initialState),
            orders: live.orders,
            untilTick: live.tick,
        });
        replay.step(live.tick + 50);

        expect(replay.getEngine().gameTick).toBe(live.tick);
        expect(replay.getCurrentFingerprint()).toBe(live.fingerprint);
        expect(replay.isFinished()).toBe(true);
        expect(replay.getEndReason()).toBe('reached');
        replay.dispose();
    });

    it('replays a fresh battle from its saved tick-0 state without an inferred tick-1 pause', () => {
        // Live: a freshly built battle (no restore), like the host's deterministic load.
        resetGameObjectIdCounter(1);
        const liveEngine = createTwoPlayerEngine();
        const initialState = liveEngine.toJSON() as SerializedGameState;
        expect(initialState.waitingForOrders ?? null).toBeNull();
        const orders: { atTick: number; order: BattleOrder }[] = [];
        while (liveEngine.gameTick < LIVE_TICKS) {
            (liveEngine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
            const waiting = liveEngine.waitingForOrders;
            if (!waiting) continue;
            for (const waiter of waiting.waiters) {
                const order = waitOrder(liveEngine, waiting.atTick, waiter.unitId);
                orders.push({ atTick: waiting.atTick, order });
                liveEngine.state.orderMgr.queueOrder(waiting.atTick, order);
            }
            liveEngine.tryResumeParallel();
        }
        expect(orders[0].atTick).toBeGreaterThan(1);
        const liveTick = liveEngine.gameTick;
        const liveUnits = liveEngine.units.map((u) => ({ id: u.id, x: u.x, y: u.y }));
        liveEngine.destroy();

        // Default restore infers a pause at tick 1 that the live battle never had: the replay stalls.
        const inferred = new Replay({
            createEngine: () => {
                resetGameObjectIdCounter(1);
                return GameEngine.fromJSON(initialState, 'p1', null);
            },
            orders,
            untilTick: liveTick,
        });
        inferred.step(liveTick);
        expect(inferred.getEngine().gameTick).toBe(0);
        inferred.dispose();

        const replay = new Replay({
            createEngine: () => {
                resetGameObjectIdCounter(1);
                return GameEngine.fromJSON(initialState, 'p1', null, { inferMissingOrderPause: false });
            },
            orders,
            untilTick: liveTick,
        });
        replay.step(liveTick);
        expect(replay.getEngine().gameTick).toBe(liveTick);
        expect(replay.getEngine().units.map((u) => ({ id: u.id, x: u.x, y: u.y }))).toEqual(liveUnits);
        replay.dispose();
    });

    it('stops at an order pause the log has no orders for', () => {
        const initialState = seedInitialState();
        const live = playLive(initialState);
        const firstPauseTick = live.orders[0].atTick;

        const replay = new Replay({
            createEngine: replayEngineFactory(initialState),
            orders: [],
            untilTick: live.tick,
        });
        replay.step(live.tick);

        expect(replay.isFinished()).toBe(true);
        expect(replay.getEngine().gameTick).toBe(firstPauseTick - 1);
        expect(replay.getEndReason()).toBe('stalled');
        replay.dispose();
    });

    it('reports a stall when the log was recorded with different timings (orders off by a few ticks)', () => {
        // The live case behind "replay jumps to the present": ability timings changed after the battle,
        // so the replay's pauses form a few ticks away from the recorded order ticks.
        const initialState = seedInitialState();
        const live = playLive(initialState);
        const shifted = live.orders.map((o) => ({ ...o, atTick: o.atTick + 5 }));
        const replay = new Replay({
            createEngine: replayEngineFactory(initialState),
            orders: shifted,
            untilTick: live.tick,
        });
        const states: { finished: boolean; endReason: string | null }[] = [];
        replay.subscribe((s) => states.push({ finished: s.finished, endReason: s.endReason }));
        replay.step(live.tick);

        expect(replay.getEngine().gameTick).toBeLessThan(live.tick);
        expect(states[states.length - 1]).toEqual({ finished: true, endReason: 'stalled' });
        replay.dispose();
    });

    it('switches whose view it shows without changing the simulation, and keeps it across a backwards seek', () => {
        const initialState = seedInitialState();
        const live = playLive(initialState);
        const replay = new Replay({
            createEngine: replayEngineFactory(initialState),
            orders: live.orders,
            untilTick: live.tick,
        });
        replay.step(60);
        replay.setLocalPlayerId('p2');
        expect(replay.getEngine().localPlayerId).toBe('p2');
        expect(replay.getEngine().getLocalPlayerUnit()?.id).toBe('unit_p2');

        replay.seek(20);
        expect(replay.getEngine().gameTick).toBe(20);
        expect(replay.getEngine().localPlayerId).toBe('p2');

        replay.step(live.tick);
        expect(replay.getEndReason()).toBe('reached');
        expect(replay.getCurrentFingerprint()).toBe(live.fingerprint);
        replay.dispose();
    });

    it('bridges a hole in the order log by resuming from the next checkpoint', () => {
        const initialState = seedInitialState();
        // Live run that saves a snapshot at every order pause, like the host's saveSnapshotOnPause.
        resetGameObjectIdCounter(1);
        const liveEngine = GameEngine.fromJSON(initialState, 'p1', null);
        const orders: { atTick: number; order: BattleOrder }[] = [];
        const snapshots: { tick: number; state: SerializedGameState }[] = [];
        while (liveEngine.gameTick < LIVE_TICKS) {
            (liveEngine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
            const waiting = liveEngine.waitingForOrders;
            if (!waiting) continue;
            // Carry the fingerprint chain (as an ITS commit-plane snapshot does) so the end fingerprint is comparable.
            const state = liveEngine.toJSON() as SerializedGameState;
            state.checkpointRuntimeFingerprintHex = liveEngine.getRuntimeFingerprintHex();
            snapshots.push({ tick: liveEngine.gameTick, state });
            for (const waiter of waiting.waiters) {
                const order = waitOrder(liveEngine, waiting.atTick, waiter.unitId);
                orders.push({ atTick: waiting.atTick, order });
                liveEngine.state.orderMgr.queueOrder(waiting.atTick, order);
            }
            liveEngine.tryResumeParallel();
        }
        const liveTick = liveEngine.gameTick;
        const liveFingerprint = liveEngine.getRuntimeFingerprintHex();
        liveEngine.destroy();

        // The server never got the second pause's orders (the live client dropped them and resynced).
        const batchTicks = [...new Set(orders.map((o) => o.atTick))];
        expect(batchTicks.length).toBeGreaterThanOrEqual(3);
        const droppedTick = batchTicks[1];
        const holeyLog = orders.filter((o) => o.atTick !== droppedTick);
        const checkpoints = snapshots
            .filter((snap) => snap.tick >= droppedTick)
            .map((snap) => ({ tick: snap.tick, createEngine: () => GameEngine.fromJSON(snap.state, 'p1', null) }));

        const withoutCheckpoints = new Replay({ createEngine: replayEngineFactory(initialState), orders: holeyLog, untilTick: liveTick });
        withoutCheckpoints.step(liveTick);
        expect(withoutCheckpoints.getEndReason()).toBe('stalled');
        expect(withoutCheckpoints.getEngine().gameTick).toBe(droppedTick - 1);
        withoutCheckpoints.dispose();

        const replay = new Replay({
            createEngine: replayEngineFactory(initialState),
            orders: holeyLog,
            untilTick: liveTick,
            checkpoints,
        });
        replay.step(liveTick);
        expect(replay.getGaps()).toEqual([{ fromTick: droppedTick - 1, toTick: checkpoints[0].tick }]);
        expect(replay.getEndReason()).toBe('reached');
        expect(replay.getEngine().gameTick).toBe(liveTick);
        expect(replay.getCurrentFingerprint()).toBe(liveFingerprint);

        // Seeking back before the hole and playing on reaches the same end through the same gap.
        replay.seek(2);
        expect(replay.getEngine().gameTick).toBe(2);
        replay.step(liveTick);
        expect(replay.getGaps()).toHaveLength(1);
        expect(replay.getCurrentFingerprint()).toBe(liveFingerprint);
        replay.dispose();
    });

    it('play() stops its frame loop once it reaches untilTick', () => {
        const frames: FrameRequestCallback[] = [];
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
            frames.push(cb);
            return frames.length;
        });
        vi.stubGlobal('cancelAnimationFrame', () => {});
        try {
            const initialState = seedInitialState();
            const live = playLive(initialState);
            const replay = new Replay({
                createEngine: replayEngineFactory(initialState),
                orders: live.orders,
                untilTick: 30,
            });
            const states: boolean[] = [];
            replay.subscribe((s) => states.push(s.finished));
            replay.play();
            // Real-time pacing: 100 ms frames advance 6 ticks each.
            let t = 0;
            while (frames.length > 0 && t < 100) {
                const cb = frames.shift()!;
                cb(t * 100);
                t += 1;
            }
            expect(replay.getEngine().gameTick).toBe(30);
            expect(replay.isFinished()).toBe(true);
            expect(frames.length).toBe(0);
            expect(states[states.length - 1]).toBe(true);
            replay.dispose();
        } finally {
            vi.unstubAllGlobals();
        }
    });
});
