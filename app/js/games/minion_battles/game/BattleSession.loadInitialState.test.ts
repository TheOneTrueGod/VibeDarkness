/**
 * Loading a battle's tick-0 initial state (`ordersBakedThroughTick: -1`: initial-state recovery and
 * "replay mission from start") must restore it as saved. The live battle forms its first order pause
 * only after tick 1 runs; a pause inferred at tick 1 waits for an order the log never has.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MinionBattlesApi } from '../api/minionBattlesApi';
import type { PlayerState } from '../../../types';
import { BattleSession } from './BattleSession';
import type { GameEngine } from './GameEngine';

const FIXED_DT = 1 / 60;

beforeAll(() => {
    if (globalThis.requestAnimationFrame === undefined) {
        vi.stubGlobal(
            'requestAnimationFrame',
            (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
        );
        vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>));
    }
    // loadFromSnapshot saves / restores the camera through localStorage. User-state logging off:
    // with a storage it would post every tick through the lobby API this stub does not have.
    const store = new Map<string, string>([['vibedarkness.debug.userStateLogging', '0']]);
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
    });
});

afterAll(() => {
    vi.unstubAllGlobals();
});

function makeApiStub(): MinionBattlesApi {
    return {
        setCurrentPlayerId: vi.fn(),
        sendMessage: vi.fn().mockResolvedValue({ messageId: 1 }),
    } as unknown as MinionBattlesApi;
}

/** Step until the first parallel order pause forms; returns its batch tick. */
function stepToFirstOrderPause(engine: GameEngine): number {
    engine.stop();
    for (let i = 0; i < 400; i++) {
        if (engine.waitingForOrders) return engine.waitingForOrders.atTick;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
    throw new Error('expected an order pause');
}

describe('BattleSession.loadFromSnapshot (tick-0 initial state)', () => {
    it('restores the initial state without inventing a tick-1 order pause', async () => {
        const session = new BattleSession({
            api: makeApiStub(),
            missionId: 'dark_awakening',
            playerId: 'p1',
            isHost: true,
        });
        const players: Record<string, PlayerState> = { p1: { id: 'p1', name: 'P1', color: '#fff' } };
        await session.load({ players, characterSelections: { p1: 'warrior' }, battleSeed: 1 });
        const initialState = session.initialSerializedState;
        expect(initialState).toBeTruthy();
        expect(initialState!.waitingForOrders ?? null).toBeNull();
        const liveFirstPauseTick = stepToFirstOrderPause(session.getEngine()!);

        session.loadFromSnapshot(initialState!, { ordersBakedThroughTick: -1 });
        const restored = session.getEngine()!;
        restored.stop();
        try {
            expect(restored.gameTick).toBe(0);
            expect(restored.waitingForOrders).toBeNull();
            expect(stepToFirstOrderPause(restored)).toBe(liveFirstPauseTick);
        } finally {
            restored.destroy();
        }
    });
});
