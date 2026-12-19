import { traceBattleHeartbeatLine } from '../../../../battleHeartbeatTrace';
import {
    HEARTBEAT_POLL_IDLE_MS,
    HEARTBEAT_POLL_INTERVAL_HIDDEN_MS,
    HEARTBEAT_POLL_INTERVAL_MS,
} from '../../../../../../global_constants.js';
import type { BattleNetContext } from './BattleNetContext';
import type { OrderQueueController } from './OrderQueueController';
import type { SyncReconciler } from './SyncReconciler';
import type { BattleNetEventMap, BattleNetPollOnceOptions } from './types';

interface PollLoopSiblings {
    orderQueue: OrderQueueController;
    syncReconciler: SyncReconciler;
    /** Performs a single poll iteration; PollLoop owns the timer/visibility plumbing around it. */
    pollOnce: (opts?: BattleNetPollOnceOptions) => Promise<void>;
}

/**
 * Owns the battle-heartbeat poll loop lifecycle: the active flag, scheduling timer,
 * `visibilitychange` listener, and the small set of streak counters that have to
 * be reset on every `start()`. The actual `pollOnce` body lives on `BattleNet`
 * (it remains tightly coupled with several controllers) and is invoked through
 * the `pollOnce` callback in `bindSiblings`.
 */
export class PollLoop {
    private heartbeatPollActive = false;
    private heartbeatPollTimeout: ReturnType<typeof setTimeout> | null = null;
    private visibilityHandler: (() => void) | null = null;
    /** Set by `BattleNet.pollOnce` while a poll iteration is running. */
    isPolling = false;
    /** Increments for each `pollOnce` attempt that acquired the poll lock. */
    heartbeatPollSeq = 0;
    /**
     * Non-host: heartbeat polls while sync status is `waiting_for_host` and the engine is paused
     * for parallel order sync. Used by `BattleNet.pollOnce`'s `waiting_for_host` watchdog.
     */
    waitingForHostUiPollStreak = 0;
    /** A peer nudge arrived while a poll was running; run one more poll when it finishes. */
    private nudgePollPending = false;
    /** Peer nudges received so far (each one announces a server change). */
    private peerNudgesReceived = 0;
    /** {@link peerNudgesReceived} when the latest completed poll started: its GET saw those changes. */
    private nudgesCoveredByPoll = 0;
    /** Start time of the latest poll that ran to completion; null before the first. */
    private lastCompletedPollStartedAtMs: number | null = null;

    constructor(
        private readonly ctx: BattleNetContext,
        private siblings: PollLoopSiblings | null = null,
    ) {}

    bindSiblings(siblings: PollLoopSiblings): void {
        this.siblings = siblings;
    }

    private readonly requireSiblings = (): PollLoopSiblings => {
        if (this.siblings == null) {
            throw new Error('PollLoop: bindSiblings() must be called before use');
        }
        return this.siblings;
    };

    isActive(): boolean {
        return this.heartbeatPollActive;
    }

    /**
     * True when we should poll at the foreground cadence ({@link HEARTBEAT_POLL_INTERVAL_MS})
     * rather than the slower idle cadence ({@link HEARTBEAT_POLL_IDLE_MS}).
     */
    needsActiveHeartbeatPolling(): boolean {
        const { orderQueue } = this.requireSiblings();
        if (this.ctx.isRecovering) {
            return true;
        }
        // Sequenced joiner: orders and batch closes travel over the mesh, so the heartbeat is only a safety net
        // (idle cadence). The link dropping makes isMeshSequenced() false, restoring the 500 ms cadence.
        if (!this.ctx.isHost && this.ctx.isMeshSequenced()) {
            return orderQueue.getDeferredLocalOrders().length > 0;
        }
        if (this.ctx.session.isPausedForOrderSync()) {
            return true;
        }
        if (orderQueue.getDeferredLocalOrders().length > 0) {
            return true;
        }
        if (this.ctx.isHost) {
            return false;
        }
        return this.ctx.session.isEngineSimulationRunning();
    }

    /** Mirrors the latest heartbeat + a snapshot of all sync-relevant state onto `window.__minionBattlesSyncDebug`. */
    publishSyncDebugBridge(hb: BattleNetEventMap['heartbeat']): void {
        if (typeof window === 'undefined') {
            return;
        }
        const { orderQueue } = this.requireSiblings();
        const bridge = window as unknown as {
            __minionBattlesSyncDebug?: Record<string, unknown>;
        };
        const hostTailTick =
            typeof hb.hostTick === 'number' && !Number.isNaN(hb.hostTick) ? hb.hostTick : null;
        const localAtServerTail =
            hostTailTick != null
                ? this.ctx.session.getFingerprintRange(hostTailTick, hostTailTick)[0] ?? null
                : null;

        bridge.__minionBattlesSyncDebug = {
            lobbyId: this.ctx.lobbyId,
            gameId: this.ctx.gameId,
            playerId: this.ctx.playerId,
            isHost: this.ctx.isHost,
            lastHeartbeat: hb,
            lastPollAt: Date.now(),
            pausedForOrderSync: this.ctx.session.isPausedForOrderSync(),
            waitingForHostUiPollStreak: this.waitingForHostUiPollStreak,
            deferredOrderCount: orderQueue.getDeferredLocalOrders().length,
            orderSyncSummary: orderQueue.getOrderSyncSummary(),
            stuckHeartbeats: orderQueue.getHostCatchupHeartbeatStreak(),
            lastOrderFetchSince: orderQueue.getLastOrderFetchSince(),
            lastSeenOrdersRecordCount: orderQueue.getLastSeenOrdersRecordCount(),
            engineTick: this.ctx.session.getEngineTick(),
            clientTick: this.ctx.session.getEngineTick(),
            localLatestFingerprint: this.ctx.session.getLatestFingerprint(),
            /** Ring row at `heartbeat.hostTick` — compare to `hostFingerprint` when engine tick is ahead of tail. */
            localFingerprintAtServerTail: localAtServerTail,
            syncStatus: this.ctx.syncStatus.getStatus(),
            syncDetails: this.ctx.syncStatus.getDetails(),
            heartbeatMaterialKey: this.ctx.heartbeatState.getMaterialKey(),
            heartbeatMaterialChanged: this.ctx.heartbeatState.didLastPollChangeMaterial(),
        };
    }

    start(): void {
        const { orderQueue, syncReconciler, pollOnce } = this.requireSiblings();
        if (this.heartbeatPollActive) {
            console.warn('[BattleNet] start() ignored — heartbeat poll already active', {
                lobbyId: this.ctx.lobbyId,
                gameId: this.ctx.gameId,
                playerId: this.ctx.playerId,
                isHost: this.ctx.isHost,
            });
            return;
        }
        this.heartbeatPollActive = true;
        console.info('[BattleNet] start() — heartbeat poll loop', {
            lobbyId: this.ctx.lobbyId,
            gameId: this.ctx.gameId,
            playerId: this.ctx.playerId,
            isHost: this.ctx.isHost,
        });
        traceBattleHeartbeatLine('BattleNet.start', {
            traceInstanceId: this.ctx.heartbeatTraceInstanceId,
            lobbyId: this.ctx.lobbyId,
            gameId: this.ctx.gameId,
            playerId: this.ctx.playerId,
            isHost: this.ctx.isHost,
        });
        orderQueue.setHostCatchupHeartbeatStreak(0);
        this.waitingForHostUiPollStreak = 0;
        syncReconciler.setLastPollServerTailKey(null);
        syncReconciler.setAheadWithUnchangedServerTailStreak(0);
        if (!this.ctx.isHost) {
            syncReconciler.setLastNonHostHbPausePlane(null);
        }

        const scheduleNextPoll = (): void => {
            if (!this.heartbeatPollActive) {
                return;
            }
            void pollOnce({ pollSource: 'timer' }).finally(() => {
                if (!this.heartbeatPollActive) {
                    return;
                }
                const foregroundMs = this.needsActiveHeartbeatPolling()
                    ? HEARTBEAT_POLL_INTERVAL_MS
                    : HEARTBEAT_POLL_IDLE_MS;
                const delay =
                    typeof document !== 'undefined' && document.visibilityState === 'hidden'
                        ? HEARTBEAT_POLL_INTERVAL_HIDDEN_MS
                        : foregroundMs;
                const needsActive = this.needsActiveHeartbeatPolling();
                const visibilityHidden =
                    typeof document !== 'undefined' && document.visibilityState === 'hidden';
                traceBattleHeartbeatLine('poll schedule arm', {
                    traceInstanceId: this.ctx.heartbeatTraceInstanceId,
                    lobbyId: this.ctx.lobbyId,
                    playerId: this.ctx.playerId,
                    delayMs: delay,
                    foregroundMs,
                    needsActiveHeartbeatPolling: needsActive,
                    visibilityHidden,
                });
                this.heartbeatPollTimeout = setTimeout(() => {
                    this.heartbeatPollTimeout = null;
                    traceBattleHeartbeatLine('poll timer fired', {
                        traceInstanceId: this.ctx.heartbeatTraceInstanceId,
                        lobbyId: this.ctx.lobbyId,
                        playerId: this.ctx.playerId,
                    });
                    scheduleNextPoll();
                }, delay);
            });
        };
        scheduleNextPoll();

        this.visibilityHandler = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
                traceBattleHeartbeatLine('visibilitychange → pollOnce', {
                    traceInstanceId: this.ctx.heartbeatTraceInstanceId,
                    lobbyId: this.ctx.lobbyId,
                    playerId: this.ctx.playerId,
                });
                void pollOnce({ pollSource: 'visibility' });
            }
        };
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', this.visibilityHandler);
        }

        this.ctx.fingerprintBatcher.startPeriodicFlush(1000);
    }

    /**
     * Peer nudge: poll now instead of waiting for the timer. Nudges that land while a poll is
     * running coalesce into a single follow-up poll (that poll may have read the server before
     * the nudged order or merge landed). The regular timer keeps running unchanged.
     */
    requestNudgePoll(): void {
        if (!this.heartbeatPollActive || this.ctx.isRecovering) {
            return;
        }
        if (this.isPolling) {
            this.nudgePollPending = true;
            return;
        }
        const { pollOnce } = this.requireSiblings();
        void pollOnce({ pollSource: 'peer-nudge', bypassThrottle: true });
    }

    /** Counts a peer nudge toward {@link getNudgeCoverage}. */
    notePeerNudge(): void {
        this.peerNudgesReceived += 1;
    }

    /** Called when a poll takes the lock; hand the mark to {@link notePollCompleted} when it finishes. */
    beginPollCoverage(nowMs: number = Date.now()): { nudges: number; startedAtMs: number } {
        return { nudges: this.peerNudgesReceived, startedAtMs: nowMs };
    }

    /** The poll that took `mark` read the heartbeat and ran to completion. */
    notePollCompleted(mark: { nudges: number; startedAtMs: number }): void {
        if (this.lastCompletedPollStartedAtMs != null && mark.startedAtMs < this.lastCompletedPollStartedAtMs) {
            return;
        }
        this.lastCompletedPollStartedAtMs = mark.startedAtMs;
        this.nudgesCoveredByPoll = mark.nudges;
    }

    /**
     * Whether the latest completed poll started after every nudge received so far, and when it
     * started. Nudges a peer could not deliver are invisible here; pair with `PeerLinkTracker`.
     */
    getNudgeCoverage(): { allNudgesPolled: boolean; pollStartedAtMs: number | null } {
        return {
            allNudgesPolled:
                this.lastCompletedPollStartedAtMs != null && this.nudgesCoveredByPoll === this.peerNudgesReceived,
            pollStartedAtMs: this.lastCompletedPollStartedAtMs,
        };
    }

    /** Called by `BattleNet.pollOnce` once `isPolling` clears; runs a coalesced nudge poll. */
    onPollFinished(): void {
        if (!this.nudgePollPending) {
            return;
        }
        this.nudgePollPending = false;
        this.requestNudgePoll();
    }

    stop(): void {
        this.nudgePollPending = false;
        console.info('[BattleNet] stop() — tearing down heartbeat poll', {
            lobbyId: this.ctx.lobbyId,
            gameId: this.ctx.gameId,
            playerId: this.ctx.playerId,
            isHost: this.ctx.isHost,
            hadActivePoll: this.heartbeatPollActive,
        });
        traceBattleHeartbeatLine('BattleNet.stop', {
            traceInstanceId: this.ctx.heartbeatTraceInstanceId,
            lobbyId: this.ctx.lobbyId,
            playerId: this.ctx.playerId,
            hadActivePoll: this.heartbeatPollActive,
        });
        this.heartbeatPollActive = false;
        if (this.heartbeatPollTimeout != null) {
            clearTimeout(this.heartbeatPollTimeout);
            this.heartbeatPollTimeout = null;
        }
        this.ctx.fingerprintBatcher.stopPeriodicFlush();
        if (this.visibilityHandler && typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', this.visibilityHandler);
        }
        this.visibilityHandler = null;
    }
}
