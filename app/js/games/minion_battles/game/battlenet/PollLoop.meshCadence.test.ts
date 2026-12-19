import { describe, it, expect } from 'vitest';
import { PollLoop } from './PollLoop';
import type { BattleNetContext } from './BattleNetContext';
import type { OrderQueueController } from './OrderQueueController';
import type { SyncReconciler } from './SyncReconciler';

function makeLoop(opts: {
    isHost?: boolean;
    sequenced: boolean;
    paused?: boolean;
    running?: boolean;
    deferred?: number;
    recovering?: boolean;
}): PollLoop {
    const ctx = {
        isHost: opts.isHost ?? false,
        isRecovering: opts.recovering ?? false,
        isMeshSequenced: () => opts.sequenced,
        session: {
            isPausedForOrderSync: () => opts.paused ?? false,
            isEngineSimulationRunning: () => opts.running ?? false,
        },
    } as unknown as BattleNetContext;
    const orderQueue = {
        getDeferredLocalOrders: () => new Array(opts.deferred ?? 0).fill({}),
    } as unknown as OrderQueueController;
    return new PollLoop(ctx, {
        orderQueue,
        syncReconciler: {} as SyncReconciler,
        pollOnce: async () => {},
    });
}

describe('PollLoop.needsActiveHeartbeatPolling while mesh-sequenced', () => {
    it('idles when sequenced and paused', () => {
        expect(makeLoop({ sequenced: true, paused: true }).needsActiveHeartbeatPolling()).toBe(false);
    });

    it('idles when sequenced and the sim is running', () => {
        expect(makeLoop({ sequenced: true, running: true }).needsActiveHeartbeatPolling()).toBe(false);
    });

    it('stays active when sequenced with deferred local orders', () => {
        expect(makeLoop({ sequenced: true, deferred: 1 }).needsActiveHeartbeatPolling()).toBe(true);
    });

    it('stays active while recovering even when sequenced', () => {
        expect(makeLoop({ sequenced: true, recovering: true }).needsActiveHeartbeatPolling()).toBe(true);
    });

    it('polls actively when not sequenced and paused or running', () => {
        expect(makeLoop({ sequenced: false, paused: true }).needsActiveHeartbeatPolling()).toBe(true);
        expect(makeLoop({ sequenced: false, running: true }).needsActiveHeartbeatPolling()).toBe(true);
        expect(makeLoop({ sequenced: false }).needsActiveHeartbeatPolling()).toBe(false);
    });

    it('host behaviour is unchanged by the mesh flag', () => {
        expect(makeLoop({ isHost: true, sequenced: true, paused: true }).needsActiveHeartbeatPolling()).toBe(true);
        expect(makeLoop({ isHost: true, sequenced: false }).needsActiveHeartbeatPolling()).toBe(false);
    });
});
