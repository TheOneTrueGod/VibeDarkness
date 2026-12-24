import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logUserState } from './battlenet/userStateLog';
import type { BattleSession } from './BattleSession';
import type { GameEngine } from './GameEngine';
import { REALTIME_SNAPSHOT_INTERVAL_TICKS } from './realtime/realtimeConstants';
import { bindEngineCallbacks } from './sessionEngineBinding';

vi.mock('./battlenet/userStateLog', () => ({ logUserState: vi.fn() }));

/** Runs the tick hook for ticks 1..`ticks` and returns how many states were logged. */
function countLoggedStates(realTime: boolean, ticks: number): number {
    let onTickComplete: (gameTick: number, fingerprintHex: string, paused: boolean) => void = () => undefined;
    const engine = new Proxy({ battleRules: { realTime } } as Record<string, unknown>, {
        get: (target, key: string) => {
            if (key === 'setOnTickComplete') return (hook: typeof onTickComplete) => (onTickComplete = hook);
            return key in target ? target[key] : () => undefined;
        },
    });
    const session = {
        config: { api: {}, isHost: false, playerId: 'p1' },
        getTimeline: () => ({ kind: 'canonical' }),
        netAdapter: null,
    };
    bindEngineCallbacks(session as unknown as BattleSession, engine as unknown as GameEngine);
    for (let tick = 1; tick <= ticks; tick++) onTickComplete(tick, 'fp', false);
    return vi.mocked(logUserState).mock.calls.length;
}

describe('debug state logging', () => {
    beforeEach(() => vi.mocked(logUserState).mockClear());

    it('logs every tick of a turn-based battle', () => {
        expect(countLoggedStates(false, 50)).toBe(50);
    });

    it('logs a real-time battle, which never stops, only now and then', () => {
        expect(countLoggedStates(true, REALTIME_SNAPSHOT_INTERVAL_TICKS * 2 + 50)).toBe(2);
    });
});
