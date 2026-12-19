import { describe, it, expect, vi } from 'vitest';
import type { LobbyClient } from '../../../../LobbyClient';
import { flushLobbyLogBatchQueueForTests } from '../../../../lobbyLogBatchQueue';
import { BattleEventBus } from './BattleEventBus';
import {
    BATTLE_NET_PAUSED_BEHIND_HOST_TAIL_GRACE_POLLS,
    BATTLE_NET_T2_RESYNC_POLLS,
    HOST_EQUAL_TICK_FINGERPRINT_MISMATCH_MESSAGE,
    RESYNC_REASON_PAUSED_BEHIND_HOST_TAIL,
    STUCK_PAUSE_PLANE_DESYNC_MESSAGE,
    STUCK_PAUSE_PLANE_LOG_POLLS,
} from './constants';
import type { LocalSyncAnomalyContext } from './types';
import { FingerprintBatcher } from './FingerprintBatcher';
import { HeartbeatHttp } from './HeartbeatHttp';
import { HeartbeatState } from './HeartbeatState';
import { HeartbeatTerminalReconciler } from './HeartbeatTerminalReconciler';
import { SnapshotPersistence } from './SnapshotPersistence';
import { SyncReconciler } from './SyncReconciler';
import { SyncStatusController } from './SyncStatusController';
import type { BattleNetContext } from './BattleNetContext';
import type { BattleApi, BattleNetEventMap, BattleSessionHandle } from './types';
import type { SerializedGameState } from '../types';

type LoggedLobbyLine = { message?: string; severity?: string; context?: Record<string, unknown> };

function makeSession(overrides: Partial<BattleSessionHandle> = {}): BattleSessionHandle {
    return {
        getEngineTick: () => 0,
        getRuntimeFingerprintHex: () => 'aaaaaaaa',
        getFingerprintTailPaused: () => false,
        getLatestFingerprint: () => null,
        getFingerprintRange: () => [],
        getInitialFingerprint: () => '00112233',
        getSerializedSnapshot: () => ({ gameTick: 0 } as SerializedGameState),
        getSerializedInitialState: () => ({ gameTick: 0 } as SerializedGameState),
        getPayloadForPersistedInitialStateOrNull: () => null,
        startEngine: () => {},
        loadFromSnapshot: () => {},
        seedRemoteOrderDedupeKeys: () => {},
        applyRemoteOrders: () => ({ newlyAppliedKeys: [], skippedKeys: [] }),
        isPausedForOrderSync: () => false,
        getWaitingForOrdersBatch: () => null,
        isDebugSimulationFrozen: () => false,
        isEngineSimulationRunning: () => false,
        isInteractiveTargetingPreviewActive: () => false,
        setMultiplayerAwaitHostCatchup: () => {},
        getTimeline: () => ({ kind: 'canonical', engineEpoch: 0 }),
        mintCanonicalToken: () => ({ engineEpoch: 0, __brand: 'CanonicalToken' as const }),
        ...overrides,
    };
}

/**
 * `logToLobbyLogBattleSync` casts `ctx.api` to `LobbyClient` at runtime and posts through the batch
 * queue — tests need `appendLobbyLog(Batch)` (not part of the narrower `BattleApi` surface) to
 * inspect logged lines, so the test double's type carries both.
 */
type TestBattleApi = BattleApi & Pick<LobbyClient, 'appendLobbyLog' | 'appendLobbyLogBatch'>;

function makeApi(): TestBattleApi {
    return {
        appendBattleOrder: vi.fn() as unknown as BattleApi['appendBattleOrder'],
        getBattleOrdersRange: vi.fn() as unknown as BattleApi['getBattleOrdersRange'],
        getBattleSnapshot: vi.fn() as unknown as BattleApi['getBattleSnapshot'],
        getBattleHeartbeat: vi.fn() as unknown as BattleApi['getBattleHeartbeat'],
        mergeBattleAppliedOrders: vi.fn() as unknown as BattleApi['mergeBattleAppliedOrders'],
        persistHostCycles: vi.fn() as unknown as BattleApi['persistHostCycles'],
        saveBattleInitialState: vi.fn() as unknown as BattleApi['saveBattleInitialState'],
        getBattleInitialState: vi.fn() as unknown as BattleApi['getBattleInitialState'],
        saveBattleSnapshot: vi.fn() as unknown as BattleApi['saveBattleSnapshot'],
        appendBattleFingerprints: vi.fn() as unknown as BattleApi['appendBattleFingerprints'],
        getBattleFingerprintsRange: vi.fn() as unknown as BattleApi['getBattleFingerprintsRange'],
        appendLobbyLog: vi.fn(async () => undefined) as unknown as LobbyClient['appendLobbyLog'],
        appendLobbyLogBatch: vi.fn(async () => ({ success: true })) as unknown as LobbyClient['appendLobbyLogBatch'],
    };
}

function makeHarness(opts: {
    isHost?: boolean;
    isRecovering?: boolean;
    session?: Partial<BattleSessionHandle>;
} = {}) {
    const events = new BattleEventBus();
    const api = makeApi();
    const session = makeSession(opts.session ?? {});
    const requestResync = vi.fn();
    const notePreviouslySyncedAnchorTick = vi.fn();
    const syncReconcilerRef: { current?: SyncReconciler } = {};
    const ctx: BattleNetContext = {
        api,
        session,
        isHost: opts.isHost ?? false,
        lobbyId: 'l1',
        gameId: 'g1',
        playerId: 'p1',
        heartbeatTraceInstanceId: 1,
        events,
        syncStatus: new SyncStatusController(events),
        get syncReconciler() {
            return syncReconcilerRef.current!;
        },
        heartbeatHttp: new HeartbeatHttp({
            api,
            lobbyId: 'l1',
            gameId: 'g1',
            playerId: 'p1',
            heartbeatTraceInstanceId: 1,
        }),
        heartbeatState: new HeartbeatState(),
        fingerprintBatcher: new FingerprintBatcher({
            api,
            isHost: opts.isHost ?? false,
            lobbyId: 'l1',
            gameId: 'g1',
            playerId: 'p1',
        }),
        snapshotPersistence: new SnapshotPersistence({
            api,
            session,
            isHost: opts.isHost ?? false,
            lobbyId: 'l1',
            gameId: 'g1',
            playerId: 'p1',
            requestResync: () => {},
        }),
        isRecovering: opts.isRecovering ?? false,
        requestResync,
        softAlignToHostPausePlane: () => {},
        notePreviouslySyncedAnchorTick,
        isMeshSequenced: () => false,
        resetForDesyncRecoveryEntry: vi.fn(),
    };
    syncReconcilerRef.current = new SyncReconciler(ctx);
    const reconciler = new HeartbeatTerminalReconciler(ctx);
    const syncStatusSpy = vi.fn();
    events.on('sync-status', syncStatusSpy);
    return { ctx, api, reconciler, requestResync, notePreviouslySyncedAnchorTick, syncStatusSpy };
}

function hb(overrides: Partial<BattleNetEventMap['heartbeat']> = {}): BattleNetEventMap['heartbeat'] {
    return {
        hostTick: 0,
        hostFingerprint: null,
        hostPaused: false,
        ordersTipTick: 0,
        ordersRecordCount: null,
        orderBatchAtTick: null,
        pausedAtTick: null,
        expectingFromPlayerIds: null,
        initialFingerprint: null,
        heartbeatSeq: 0,
        fingerprintTailTick: null,
        fingerprintTailFingerprint: null,
        ...overrides,
    };
}

describe('HeartbeatTerminalReconciler.reconcileFingerprintsEqualHostTick', () => {
    it('non-host: full match sets synced and records anchor tick', () => {
        const { reconciler, notePreviouslySyncedAnchorTick, syncStatusSpy } = makeHarness({
            session: {
                getLatestFingerprint: () => ({ tick: 5, fp: 'deadbeef', paused: false }),
            },
        });
        reconciler.reconcileFingerprintsEqualHostTick(
            5,
            hb({ hostTick: 5, hostFingerprint: 'deadbeef', hostPaused: false }),
        );
        expect(syncStatusSpy).toHaveBeenLastCalledWith('synced');
        expect(notePreviouslySyncedAnchorTick).toHaveBeenCalledWith(5);
    });

    it('host: runtime fingerprint disagrees with heartbeat tail — waiting_for_host', () => {
        const { reconciler, syncStatusSpy } = makeHarness({
            isHost: true,
            session: {
                getLatestFingerprint: () => ({ tick: 3, fp: 'localonly', paused: false }),
            },
        });
        reconciler.reconcileFingerprintsEqualHostTick(
            3,
            hb({ hostTick: 3, hostFingerprint: 'servertail', hostPaused: false }),
        );
        expect(syncStatusSpy).toHaveBeenLastCalledWith('waiting_for_host');
    });

    async function loggedLines(appendLobbyLogBatch: unknown): Promise<LoggedLobbyLine[]> {
        await flushLobbyLogBatchQueueForTests();
        const mock = appendLobbyLogBatch as { mock: { calls: unknown[][] } };
        return mock.mock.calls.flatMap((call) => {
            const body = call[1] as { lines?: LoggedLobbyLine[] } | undefined;
            return body?.lines ?? [];
        });
    }

    it('host: fingerprint mismatch posts a forced desync lobby line once per episode', async () => {
        const { reconciler, api, requestResync } = makeHarness({
            isHost: true,
            session: {
                getLatestFingerprint: () => ({ tick: 3, fp: 'localonly', paused: false }),
                getLocalSyncAnomalyContext: () => ({
                    engineTick: 3,
                    isPaused: true,
                    storyPauseActive: false,
                    waitingForTargetInputLabel: null,
                    waitingForOrdersAtTick: 4,
                    waiterUnitIds: ['unit_1'],
                    itsPreviewActive: false,
                    pendingOrderCount: 1,
                    pendingOrdersAtOrAfterTick: [
                        { gameTick: 4, unitId: 'unit_1', abilityId: 'wait', endTurn: false },
                    ],
                    runtimeFingerprintHex: 'localonly',
                    fingerprintTailPaused: true,
                }),
            },
        });
        const heartbeat = hb({ hostTick: 3, hostFingerprint: 'servertail', hostPaused: false });
        reconciler.reconcileFingerprintsEqualHostTick(3, heartbeat);
        reconciler.reconcileFingerprintsEqualHostTick(3, heartbeat);
        await Promise.resolve();
        const lines = await loggedLines(api.appendLobbyLogBatch);
        const mismatch = lines.filter((l) => l.message === HOST_EQUAL_TICK_FINGERPRINT_MISMATCH_MESSAGE);
        expect(mismatch).toHaveLength(1);
        expect(mismatch[0]?.severity).toBe('warn');
        expect(mismatch[0]?.context).toMatchObject({
            isHost: true,
            fpMismatch: true,
            localFingerprint: 'localonly',
            hostFingerprint: 'servertail',
            localSync: expect.objectContaining({ waitingForOrdersAtTick: 4, waiterUnitIds: ['unit_1'] }),
        });
        expect(requestResync).not.toHaveBeenCalled();
    });

    // Lobbies 5F8964 / FA16E1: ITS Reset runs a forced poll while the preview engine is live. The
    // preview's fingerprint ring disagrees with the host pause flag; treating that as a host storage
    // mismatch raised the banner and uploaded the preview state as the host checkpoint.
    it('host: ITS preview active — pause-flag mismatch is ignored (no banner, no snapshot upload)', async () => {
        const { reconciler, api, syncStatusSpy, requestResync } = makeHarness({
            isHost: true,
            session: {
                getLatestFingerprint: () => ({ tick: 2475, fp: 'samefp', paused: false }),
                isInteractiveTargetingPreviewActive: () => true,
            },
        });
        reconciler.reconcileFingerprintsEqualHostTick(
            2475,
            hb({ hostTick: 2475, hostFingerprint: 'samefp', hostPaused: true, orderBatchAtTick: 2476 }),
        );
        await Promise.resolve();
        const lines = await loggedLines(api.appendLobbyLogBatch);
        expect(syncStatusSpy).not.toHaveBeenCalledWith('waiting_for_host');
        expect(lines.some((l) => l.message === HOST_EQUAL_TICK_FINGERPRINT_MISMATCH_MESSAGE)).toBe(false);
        expect(api.saveBattleSnapshot).not.toHaveBeenCalled();
        expect(requestResync).not.toHaveBeenCalled();
    });

    it('host: ITS preview active — fingerprint mismatch is ignored (no banner, no snapshot upload)', async () => {
        const { reconciler, api, syncStatusSpy } = makeHarness({
            isHost: true,
            session: {
                getLatestFingerprint: () => ({ tick: 2475, fp: 'previewfp', paused: false }),
                isInteractiveTargetingPreviewActive: () => true,
            },
        });
        reconciler.reconcileFingerprintsEqualHostTick(
            2475,
            hb({ hostTick: 2475, hostFingerprint: 'servertail', hostPaused: true }),
        );
        await Promise.resolve();
        expect(syncStatusSpy).not.toHaveBeenCalledWith('waiting_for_host');
        expect(api.saveBattleSnapshot).not.toHaveBeenCalled();
    });

    // Lobby DA8A43: right after battle load the non-host's fingerprint ring is still empty when the
    // first heartbeat (hostTick 0) lands. Treating "no local row yet" as a mismatch forced a full
    // resync at tick 0, every recovery tier failed, and the page reloaded.
    it('non-host: no local fingerprint row for the tick yet waits instead of resyncing', () => {
        const { reconciler, requestResync, syncStatusSpy } = makeHarness({
            session: { getLatestFingerprint: () => null },
        });
        reconciler.reconcileFingerprintsEqualHostTick(0, hb({ hostTick: 0, hostFingerprint: 'ece63bbb3dd6', hostPaused: false }));
        expect(requestResync).not.toHaveBeenCalled();
        expect(syncStatusSpy).toHaveBeenLastCalledWith('waiting_for_host');
    });

    it(`non-host: still no local row after ${BATTLE_NET_T2_RESYNC_POLLS} polls at the same tick requests resync`, () => {
        const { reconciler, requestResync } = makeHarness({
            session: { getLatestFingerprint: () => null },
        });
        for (let i = 0; i < BATTLE_NET_T2_RESYNC_POLLS; i++) {
            reconciler.reconcileFingerprintsEqualHostTick(0, hb({ hostTick: 0, hostFingerprint: 'ece63bbb3dd6' }));
        }
        expect(requestResync).toHaveBeenCalledTimes(1);
        expect(requestResync).toHaveBeenCalledWith('hash-mismatch');
    });

    it('non-host: a real local row that disagrees still resyncs immediately', () => {
        const { reconciler, requestResync } = makeHarness({
            session: { getLatestFingerprint: () => ({ tick: 7, fp: 'localfp', paused: false }) },
        });
        reconciler.reconcileFingerprintsEqualHostTick(7, hb({ hostTick: 7, hostFingerprint: 'hostfp' }));
        expect(requestResync).toHaveBeenCalledWith('hash-mismatch');
    });

    it('non-host: ITS preview active — pause-flag mismatch does not request resync', () => {
        const { reconciler, requestResync } = makeHarness({
            session: {
                getLatestFingerprint: () => ({ tick: 10, fp: 'samefp', paused: false }),
                isInteractiveTargetingPreviewActive: () => true,
            },
        });
        reconciler.reconcileFingerprintsEqualHostTick(
            10,
            hb({ hostTick: 10, hostFingerprint: 'samefp', hostPaused: true }),
        );
        expect(requestResync).not.toHaveBeenCalled();
    });
});

describe('HeartbeatTerminalReconciler.reconcileFingerprintsEqualHostTick: formed plane pause (lobby 0540F9)', () => {
    const TICK = 1708;
    const safeSession = (overrides: Partial<BattleSessionHandle> = {}): Partial<BattleSessionHandle> => ({
        getLatestFingerprint: () => ({ tick: TICK, fp: 'samefp', paused: true }),
        isPausedForOrderSync: () => true,
        getWaitingForOrdersBatch: () => ({ atTick: TICK + 1, waiters: [] }),
        ...overrides,
    });
    const safeHb = (overrides: Partial<BattleNetEventMap['heartbeat']> = {}) =>
        hb({
            hostTick: TICK,
            hostFingerprint: 'samefp',
            hostPaused: false,
            orderBatchAtTick: TICK + 1,
            ...overrides,
        });

    it('safe shape is treated as synced and records the anchor tick', () => {
        const { reconciler, requestResync, notePreviouslySyncedAnchorTick, syncStatusSpy } = makeHarness({
            session: safeSession(),
        });
        reconciler.reconcileFingerprintsEqualHostTick(TICK, safeHb());
        expect(requestResync).not.toHaveBeenCalled();
        expect(syncStatusSpy).toHaveBeenLastCalledWith('synced');
        expect(notePreviouslySyncedAnchorTick).toHaveBeenCalledWith(TICK);
    });

    it('orderBatchAtTick null still resyncs', () => {
        const { reconciler, requestResync } = makeHarness({ session: safeSession() });
        reconciler.reconcileFingerprintsEqualHostTick(TICK, safeHb({ orderBatchAtTick: null }));
        expect(requestResync).toHaveBeenCalledWith('pause-flag-equal-tick-mismatch');
    });

    it('orderBatchAtTick for a different tick still resyncs', () => {
        const { reconciler, requestResync } = makeHarness({ session: safeSession() });
        reconciler.reconcileFingerprintsEqualHostTick(TICK, safeHb({ orderBatchAtTick: TICK + 2 }));
        expect(requestResync).toHaveBeenCalledWith('pause-flag-equal-tick-mismatch');
    });

    it('local batch not engineTick + 1 still resyncs', () => {
        const { reconciler, requestResync } = makeHarness({
            session: safeSession({ getWaitingForOrdersBatch: () => ({ atTick: TICK + 5, waiters: [] }) }),
        });
        reconciler.reconcileFingerprintsEqualHostTick(TICK, safeHb());
        expect(requestResync).toHaveBeenCalledWith('pause-flag-equal-tick-mismatch');
    });

    it('not paused for order sync still resyncs', () => {
        const { reconciler, requestResync } = makeHarness({
            session: safeSession({ isPausedForOrderSync: () => false }),
        });
        reconciler.reconcileFingerprintsEqualHostTick(TICK, safeHb());
        expect(requestResync).toHaveBeenCalledWith('pause-flag-equal-tick-mismatch');
    });

    it('local running while hostPaused is true still resyncs', () => {
        const { reconciler, requestResync } = makeHarness({
            session: safeSession({ getLatestFingerprint: () => ({ tick: TICK, fp: 'samefp', paused: false }) }),
        });
        reconciler.reconcileFingerprintsEqualHostTick(TICK, safeHb({ hostPaused: true }));
        expect(requestResync).toHaveBeenCalledWith('pause-flag-equal-tick-mismatch');
    });

    it('a different fp requests the hash-mismatch resync, not the benign path', () => {
        const { reconciler, requestResync, notePreviouslySyncedAnchorTick } = makeHarness({
            session: safeSession({ getLatestFingerprint: () => ({ tick: TICK, fp: 'otherfp', paused: true }) }),
        });
        reconciler.reconcileFingerprintsEqualHostTick(TICK, safeHb());
        expect(requestResync).toHaveBeenCalledWith('hash-mismatch');
        expect(notePreviouslySyncedAnchorTick).not.toHaveBeenCalled();
    });
});

function stuckPauseContext(overrides: Partial<LocalSyncAnomalyContext> = {}): LocalSyncAnomalyContext {
    return {
        engineTick: 1244,
        isPaused: true,
        storyPauseActive: false,
        waitingForTargetInputLabel: null,
        waitingForOrdersAtTick: null,
        waiterUnitIds: [],
        itsPreviewActive: false,
        pendingOrderCount: 1,
        pendingOrdersAtOrAfterTick: [{ gameTick: 1245, unitId: 'unit_1', abilityId: 'wait', endTurn: false }],
        runtimeFingerprintHex: 'deadbeef',
        fingerprintTailPaused: true,
        ...overrides,
    };
}

describe('HeartbeatTerminalReconciler.observeLocalSyncAnomalies', () => {
    async function loggedLines(appendLobbyLogBatch: unknown): Promise<LoggedLobbyLine[]> {
        await flushLobbyLogBatchQueueForTests();
        const mock = appendLobbyLogBatch as { mock: { calls: unknown[][] } };
        return mock.mock.calls.flatMap((call) => {
            const body = call[1] as { lines?: LoggedLobbyLine[] } | undefined;
            return body?.lines ?? [];
        });
    }

    it(`logs stuck pause plane after ${STUCK_PAUSE_PLANE_LOG_POLLS} polls and does not resync`, async () => {
        const { reconciler, api, requestResync } = makeHarness({
            isHost: true,
            session: {
                getLocalSyncAnomalyContext: () => stuckPauseContext(),
            },
        });
        for (let i = 0; i < STUCK_PAUSE_PLANE_LOG_POLLS; i += 1) {
            reconciler.observeLocalSyncAnomalies(1244);
        }
        await Promise.resolve();
        const lines = await loggedLines(api.appendLobbyLogBatch);
        const stuck = lines.filter((l) => l.message === STUCK_PAUSE_PLANE_DESYNC_MESSAGE);
        expect(stuck).toHaveLength(1);
        expect(stuck[0]?.context).toMatchObject({
            source: 'heartbeat_poll',
            isPaused: true,
            waitingForOrdersAtTick: null,
            pendingOrdersAtOrAfterTick: [{ gameTick: 1245, unitId: 'unit_1', abilityId: 'wait', endTurn: false }],
        });
        expect(requestResync).not.toHaveBeenCalled();
    });

    it('does not log or upload a snapshot while ITS preview is active', async () => {
        const { reconciler, api } = makeHarness({
            isHost: true,
            session: {
                getLocalSyncAnomalyContext: () => stuckPauseContext({ itsPreviewActive: false }),
                isInteractiveTargetingPreviewActive: () => true,
            },
        });
        for (let i = 0; i < STUCK_PAUSE_PLANE_LOG_POLLS + 1; i += 1) {
            reconciler.observeLocalSyncAnomalies(1244);
        }
        await Promise.resolve();
        const lines = await loggedLines(api.appendLobbyLogBatch);
        expect(lines.some((l) => l.message === STUCK_PAUSE_PLANE_DESYNC_MESSAGE)).toBe(false);
        expect(api.saveBattleSnapshot).not.toHaveBeenCalled();
    });

    it('does not log a healthy order pause', async () => {
        const { reconciler, api } = makeHarness({
            isHost: true,
            session: {
                getLocalSyncAnomalyContext: () =>
                    stuckPauseContext({ waitingForOrdersAtTick: 1245, waiterUnitIds: ['unit_1'] }),
            },
        });
        for (let i = 0; i < STUCK_PAUSE_PLANE_LOG_POLLS; i += 1) {
            reconciler.observeLocalSyncAnomalies(1244);
        }
        const lines = await loggedLines(api.appendLobbyLogBatch);
        expect(lines.some((l) => l.message === STUCK_PAUSE_PLANE_DESYNC_MESSAGE)).toBe(false);
    });
});

describe('HeartbeatTerminalReconciler.reconcileNonHostAheadOfHostTail', () => {
    it('requests resync on fingerprint mismatch at host tail', () => {
        const { reconciler, requestResync, syncStatusSpy } = makeHarness({
            session: {
                getFingerprintRange: (from: number, to: number) => {
                    if (from === 4 && to === 4) {
                        return [{ tick: 4, fp: 'local', paused: false }];
                    }
                    return [];
                },
            },
        });
        reconciler.reconcileNonHostAheadOfHostTail(6, hb({ hostTick: 4, hostFingerprint: 'remote', hostPaused: false }));
        expect(requestResync).toHaveBeenCalledWith('hash-mismatch');
        expect(syncStatusSpy).not.toHaveBeenCalledWith('synced');
    });

    it(`after enough unchanged tail polls (streak reaches ${BATTLE_NET_T2_RESYNC_POLLS}), requests ahead-of-host resync`, () => {
        const { reconciler, requestResync } = makeHarness({
            session: {
                isPausedForOrderSync: () => false,
                getFingerprintRange: (from: number, to: number) => {
                    if (from === 5 && to === 5) {
                        return [{ tick: 5, fp: 'samefp', paused: false }];
                    }
                    return [];
                },
            },
        });
        const heartbeat = hb({ hostTick: 5, hostFingerprint: 'samefp', hostPaused: false });
        // First poll seeds tail key; streak increments from the second poll onward.
        for (let i = 0; i < BATTLE_NET_T2_RESYNC_POLLS + 1; i += 1) {
            reconciler.reconcileNonHostAheadOfHostTail(7, heartbeat);
        }
        expect(requestResync).toHaveBeenCalledWith('ahead-of-host');
    });
});

/** Step 4: playahead divergence observability — fingerprint-compare before settling `optimistic_client_playahead`. */
describe('HeartbeatTerminalReconciler.reconcileNonHostAheadOfHostTail: playahead fingerprint divergence observability', () => {
    async function loggedLines(appendLobbyLogBatch: unknown): Promise<LoggedLobbyLine[]> {
        await flushLobbyLogBatchQueueForTests();
        const mock = appendLobbyLogBatch as { mock: { calls: unknown[][] } };
        return mock.mock.calls.flatMap((call) => {
            const body = call[1] as { lines?: LoggedLobbyLine[] } | undefined;
            return body?.lines ?? [];
        });
    }

    it('parallelClear + fingerprint mismatch: logs divergence at error severity with the exact context shape', async () => {
        const { reconciler, api, syncStatusSpy } = makeHarness({
            session: {
                getFingerprintRange: (from: number, to: number) =>
                    from === 4 && to === 4 ? [{ tick: 4, fp: 'local_mismatch', paused: true }] : [],
                getWaitingForOrdersBatch: () => ({ atTick: 10, waiters: [] }),
            },
        });

        reconciler.reconcileNonHostAheadOfHostTail(
            6,
            hb({ hostTick: 4, hostFingerprint: 'host_fp_value', hostPaused: true, expectingFromPlayerIds: [] }),
        );

        const lines = await loggedLines(api.appendLobbyLogBatch);
        const divergence = lines.find((l) => l.message === 'playahead fingerprint divergence at host tail');
        expect(divergence).toBeDefined();
        expect(divergence?.severity).toBe('error');
        expect(divergence?.context).toMatchObject({
            hostTick: 4,
            localFp: 'local_mismatch',
            hostFp: 'host_fp_value',
            localBatchAtTick: 10,
            engineTick: 6,
        });
        // Observability only — must not escalate itself; the branch still settles on its normal status.
        expect(syncStatusSpy).toHaveBeenLastCalledWith('optimistic_client_playahead');
    });

    it('parallelOpen (other player still expected) + fingerprint mismatch: also logs divergence (branch previously skipped this case)', async () => {
        const { reconciler, api } = makeHarness({
            session: {
                getFingerprintRange: (from: number, to: number) =>
                    from === 4 && to === 4 ? [{ tick: 4, fp: 'local_mismatch', paused: true }] : [],
            },
        });

        reconciler.reconcileNonHostAheadOfHostTail(
            6,
            hb({ hostTick: 4, hostFingerprint: 'host_fp_value', hostPaused: true, expectingFromPlayerIds: ['p9'] }),
        );

        const lines = await loggedLines(api.appendLobbyLogBatch);
        const divergence = lines.find((l) => l.message === 'playahead fingerprint divergence at host tail');
        expect(divergence).toBeDefined();
        expect(divergence?.severity).toBe('error');
    });

    it('fingerprints agree at host tail: does not log divergence', async () => {
        const { reconciler, api } = makeHarness({
            session: {
                getFingerprintRange: (from: number, to: number) =>
                    from === 4 && to === 4 ? [{ tick: 4, fp: 'agree_fp', paused: true }] : [],
            },
        });

        reconciler.reconcileNonHostAheadOfHostTail(
            6,
            hb({ hostTick: 4, hostFingerprint: 'agree_fp', hostPaused: true, expectingFromPlayerIds: [] }),
        );

        const lines = await loggedLines(api.appendLobbyLogBatch);
        expect(lines.some((l) => l.message === 'playahead fingerprint divergence at host tail')).toBe(false);
    });
});

describe('HeartbeatTerminalReconciler.reconcileNonHostBehindHostTail', () => {
    it('paused for orders while behind host tail forces full resync after the grace polls (CDC293)', () => {
        const { reconciler, requestResync } = makeHarness({
            session: {
                isPausedForOrderSync: () => true,
                isInteractiveTargetingPreviewActive: () => false,
            },
        });
        const behind = hb({ hostTick: 98, hostFingerprint: 'hostfp00000000', hostPaused: true });

        for (let i = 1; i < BATTLE_NET_PAUSED_BEHIND_HOST_TAIL_GRACE_POLLS; i++) {
            reconciler.reconcileNonHostBehindHostTail(96, behind, i === 1);
            expect(requestResync).not.toHaveBeenCalled();
        }
        reconciler.reconcileNonHostBehindHostTail(96, behind, false);

        expect(requestResync).toHaveBeenCalledWith(RESYNC_REASON_PAUSED_BEHIND_HOST_TAIL);
    });

    it('E7F4B2: the first poll behind the host tail does not resync (applied orders may still arrive)', () => {
        const { reconciler, requestResync } = makeHarness({
            session: {
                isPausedForOrderSync: () => true,
                isInteractiveTargetingPreviewActive: () => false,
            },
        });

        reconciler.reconcileNonHostBehindHostTail(
            1,
            hb({ hostTick: 62, hostFingerprint: 'hostfp00000000', hostPaused: true }),
            true,
        );

        expect(requestResync).not.toHaveBeenCalled();
    });

    it('engine progress restarts the grace count', () => {
        const { reconciler, requestResync } = makeHarness({
            session: {
                isPausedForOrderSync: () => true,
                isInteractiveTargetingPreviewActive: () => false,
            },
        });
        const behind = hb({ hostTick: 98, hostFingerprint: 'hostfp00000000', hostPaused: true });

        for (let i = 1; i < BATTLE_NET_PAUSED_BEHIND_HOST_TAIL_GRACE_POLLS; i++) {
            reconciler.reconcileNonHostBehindHostTail(90, behind, false);
        }
        reconciler.reconcileNonHostBehindHostTail(95, behind, false);

        expect(requestResync).not.toHaveBeenCalled();
    });

    it('behind host tail while simulating forward (not paused) allows catch-up without resync', () => {
        const { reconciler, requestResync } = makeHarness({
            session: {
                isPausedForOrderSync: () => false,
            },
        });

        reconciler.reconcileNonHostBehindHostTail(
            50,
            hb({ hostTick: 55, hostFingerprint: 'hostfp00000000', hostPaused: false }),
            true,
        );

        expect(requestResync).not.toHaveBeenCalled();
    });

    it('no resync while ITS preview is active even if paused flag is set', () => {
        const { reconciler, requestResync } = makeHarness({
            session: {
                isPausedForOrderSync: () => true,
                isInteractiveTargetingPreviewActive: () => true,
            },
        });

        reconciler.reconcileNonHostBehindHostTail(
            96,
            hb({ hostTick: 98, hostFingerprint: 'hostfp00000000', hostPaused: true }),
            true,
        );

        expect(requestResync).not.toHaveBeenCalled();
    });
});

describe('HeartbeatTerminalReconciler.reconcileNonHostPausePlaneTransition', () => {
    it('aligned at new tail when host unpaused and engine caught up — synced', () => {
        const { reconciler, notePreviouslySyncedAnchorTick, syncStatusSpy } = makeHarness({
            session: {
                getFingerprintRange: (from: number, to: number) => {
                    if (from === 8 && to === 8) {
                        return [{ tick: 8, fp: 'ok', paused: false }];
                    }
                    return [];
                },
            },
        });
        const prev = {
            hostPaused: true,
            hostTick: 7,
            hostFingerprint: 'old',
            orderBatchAtTick: 8 as number | null,
            expectingFromPlayerIds: ['a'] as string[] | null,
        };
        reconciler.reconcileNonHostPausePlaneTransition(
            prev,
            hb({ hostTick: 8, hostFingerprint: 'ok', hostPaused: false }),
            8,
        );
        expect(syncStatusSpy).toHaveBeenLastCalledWith('synced');
        expect(notePreviouslySyncedAnchorTick).toHaveBeenCalledWith(8);
    });

    it('no-op while ctx.isRecovering', () => {
        const { reconciler, syncStatusSpy, requestResync } = makeHarness({ isRecovering: true });
        reconciler.reconcileNonHostPausePlaneTransition(
            {
                hostPaused: false,
                hostTick: 0,
                hostFingerprint: 'a',
                orderBatchAtTick: null,
                expectingFromPlayerIds: null,
            },
            hb({ hostTick: 1, hostFingerprint: 'b', hostPaused: true }),
            1,
        );
        expect(requestResync).not.toHaveBeenCalled();
        expect(syncStatusSpy).not.toHaveBeenCalled();
    });
});
