/**
 * BattleNet wiring of mesh orders (plan `docs/plans/mesh-orders-host-sequencer.md`, Step 5): a sequenced joiner sends
 * its orders over the mesh instead of POSTing them, the host relays them to the server under the joiner's id and
 * broadcasts batch-closed without waiting on the save, and the ahead-of-host reconcilers stay quiet while sequenced.
 * The sequencer and follower themselves are covered in `MeshOrderSequencer.test.ts` / `MeshOrderFollower.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { LobbyClient } from '../../../../LobbyClient';
import { resetLobbyLogBatchQueueForTests } from '../../../../lobbyLogBatchQueue';
import type { BattleOrder, SerializedGameState, WaitingForOrders } from '../types';
import { BattleNet, type BattleSessionHandle } from './BattleNet';
import { hashOrderId } from './helpers/orderHashing';
import { PeerLinkTracker } from './PeerLinkTracker';
import type { BattleOrderMeshMessage } from './types';

const HOST = 'host';
const JOINER = 'joiner';

function order(unitId: string, extra: Partial<BattleOrder> = {}): BattleOrder {
    return { unitId, abilityId: 'wait', targets: [], ...extra };
}

function plane(atTick: number, waiters: Array<[unitId: string, ownerId: string]>): WaitingForOrders {
    return { atTick, planeId: `${atTick}:1`, waiters: waiters.map(([unitId, ownerId]) => ({ unitId, ownerId })) };
}

function makeSession(overrides: Partial<BattleSessionHandle> = {}): BattleSessionHandle {
    return {
        getEngineTick: () => 0,
        getRuntimeFingerprintHex: () => 'aaaaaaaaaaaaaaaa',
        getFingerprintTailPaused: () => false,
        getLatestFingerprint: () => ({ tick: 0, fp: 'aaaaaaaaaaaaaaaa', paused: false }),
        getFingerprintRange: () => [],
        getInitialFingerprint: () => '0011223344556677',
        getSerializedSnapshot: () => ({ gameTick: 0 }) as SerializedGameState,
        getSerializedInitialState: () => ({ gameTick: 0 }) as SerializedGameState,
        getPayloadForPersistedInitialStateOrNull: () => ({
            state: { gameTick: 0 } as SerializedGameState,
            initialFingerprint: '0011223344556677',
        }),
        startEngine: () => {},
        loadFromSnapshot: () => {},
        seedRemoteOrderDedupeKeys: vi.fn(),
        applyRemoteOrders: vi.fn((rows: Array<{ idHash?: string }>) => ({
            newlyAppliedKeys: rows.map((r) => r.idHash ?? ''),
            skippedKeys: [],
        })),
        isPausedForOrderSync: () => false,
        getWaitingForOrdersBatch: () => null,
        isDebugSimulationFrozen: () => false,
        isEngineSimulationRunning: () => false,
        isInteractiveTargetingPreviewActive: () => false,
        setMultiplayerAwaitHostCatchup: () => {},
        ...overrides,
    };
}

function heartbeat(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        hostTick: 0,
        hostFingerprint: 'aaaaaaaaaaaaaaaa',
        hostPaused: false,
        ordersTipTick: 0,
        orderBatchAtTick: null,
        pausedAtTick: null,
        expectingFromPlayerIds: null,
        initialFingerprint: '0011223344556677',
        heartbeatSeq: 0,
        ...overrides,
    };
}

function makeApi(overrides: Record<string, unknown> = {}): LobbyClient {
    return {
        appendLobbyLog: vi.fn(async () => ({ success: true })),
        appendLobbyLogBatch: vi.fn(async () => ({ success: true })),
        appendBattleOrder: vi.fn(async (_l: string, _g: string, body: { idHash?: string }) => ({
            accepted: true,
            idHash: body.idHash ?? 'idhash',
        })),
        getBattleOrdersRange: vi.fn(async () => ({ orders: [] })),
        mergeBattleAppliedOrders: vi.fn(async () => ({ success: true, merged: 0 })),
        persistHostCycles: vi.fn(async (_l: string, _g: string, body: { orders?: Array<{ idHash?: string }> }) => ({
            accepted: true,
            acceptedIdHashes: (body.orders ?? []).map((row) => row.idHash ?? ''),
        })),
        getBattleHeartbeat: vi.fn(async () => heartbeat()),
        saveBattleInitialState: vi.fn(async () => {}),
        getBattleInitialState: vi.fn(async () => null),
        saveBattleSnapshot: vi.fn(async () => {}),
        getBattleSnapshot: vi.fn(async () => null),
        appendBattleFingerprints: vi.fn(async () => ({ appended: 0 })),
        getBattleFingerprintsRange: vi.fn(async () => ({ records: [] })),
        ...overrides,
    } as unknown as LobbyClient;
}

/** A peer-link tracker for `self`'s view of the lobby, with the host link up or down. */
function makeLinks(hostUp: boolean): PeerLinkTracker {
    const links = new PeerLinkTracker();
    links.update([HOST], { [HOST]: hostUp });
    return links;
}

function makeJoiner(opts: {
    api?: LobbyClient;
    session?: BattleSessionHandle;
    links?: PeerLinkTracker;
    send?: ((m: BattleOrderMeshMessage) => void) | null;
    meshOrdersEnabled?: boolean;
}): BattleNet {
    return new BattleNet({
        api: opts.api ?? makeApi(),
        session: opts.session ?? makeSession(),
        isHost: false,
        lobbyId: 'l1',
        gameId: 'g1',
        playerId: JOINER,
        hostPlayerId: HOST,
        peerLinks: opts.links ?? makeLinks(true),
        ...(opts.send !== null ? { sendBattleOrderMessage: opts.send ?? vi.fn() } : {}),
        ...(opts.meshOrdersEnabled !== undefined ? { meshOrdersEnabled: opts.meshOrdersEnabled } : {}),
    });
}

function makeHost(opts: { api: LobbyClient; session: BattleSessionHandle; send: (m: BattleOrderMeshMessage) => void }): BattleNet {
    return new BattleNet({
        api: opts.api,
        session: opts.session,
        isHost: true,
        lobbyId: 'l1',
        gameId: 'g1',
        playerId: HOST,
        hostPlayerId: HOST,
        peerLinks: (() => {
            const links = new PeerLinkTracker();
            links.update([JOINER], { [JOINER]: true });
            return links;
        })(),
        sendBattleOrderMessage: opts.send,
    });
}

/** Lets the host persist queue pump (microtask) and its send handler run. */
async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 10; i++) await Promise.resolve();
}

function sentOfKind<K extends BattleOrderMeshMessage['kind']>(
    send: ReturnType<typeof vi.fn>,
    kind: K,
): Array<Extract<BattleOrderMeshMessage, { kind: K }>> {
    return send.mock.calls
        .map((c) => c[0] as BattleOrderMeshMessage)
        .filter((m): m is Extract<BattleOrderMeshMessage, { kind: K }> => m.kind === kind);
}

beforeEach(() => {
    resetLobbyLogBatchQueueForTests();
});

describe('BattleNet mesh orders: joiner submit', () => {
    it('sequenced joiner sends battle-order over the mesh, applies locally and makes no POST', async () => {
        const api = makeApi();
        // Engine ahead of the persisted heartbeat tail: the HTTP path would defer this order.
        const session = makeSession({ getEngineTick: () => 4, isPausedForOrderSync: () => true });
        const send = vi.fn();
        const net = makeJoiner({ api, session, send });
        expect(net.isMeshSequenced()).toBe(true);

        const o = order('unit_j', { endTurn: true });
        await net.submitOrder(o, 5);

        const sent = sentOfKind(send, 'battle-order');
        expect(sent).toEqual([
            { kind: 'battle-order', atTick: 5, idHash: hashOrderId(JOINER, 5, o), order: o, finalized: true },
        ]);
        expect(session.applyRemoteOrders).toHaveBeenCalledTimes(1);
        expect(api.appendBattleOrder).not.toHaveBeenCalled();
        expect(net.hasDeferredOrderFor('unit_j', 5)).toBe(false);
        net.stop();
    });

    it('skipLocalApply (in-place commit) still sends, without a local apply', async () => {
        const session = makeSession();
        const send = vi.fn();
        const net = makeJoiner({ session, send });
        await net.submitOrder(order('unit_j'), 5, { skipLocalApply: true });
        expect(sentOfKind(send, 'battle-order')).toHaveLength(1);
        expect(session.applyRemoteOrders).not.toHaveBeenCalled();
        expect(session.seedRemoteOrderDedupeKeys).toHaveBeenCalledWith([hashOrderId(JOINER, 5, order('unit_j'))]);
        net.stop();
    });

    it('host link down: submit POSTs over HTTP exactly as before and sends nothing', async () => {
        const api = makeApi();
        const send = vi.fn();
        const net = makeJoiner({ api, send, links: makeLinks(false) });
        expect(net.isMeshSequenced()).toBe(false);
        const o = order('unit_j');
        await net.submitOrder(o, 1);
        expect(send).not.toHaveBeenCalled();
        expect(api.appendBattleOrder).toHaveBeenCalledTimes(1);
        expect(api.appendBattleOrder).toHaveBeenCalledWith('l1', 'g1', {
            playerId: JOINER,
            atTick: 1,
            order: o,
            idHash: hashOrderId(JOINER, 1, o),
            finalized: false,
        });
        net.stop();
    });

    it('no mesh sender wired: not sequenced, submit POSTs', async () => {
        const api = makeApi();
        const net = makeJoiner({ api, send: null });
        expect(net.isMeshSequenced()).toBe(false);
        await net.submitOrder(order('unit_j'), 1);
        expect(api.appendBattleOrder).toHaveBeenCalledTimes(1);
        net.stop();
    });

    it('meshOrdersEnabled: false: not sequenced, submit POSTs, no hold', async () => {
        const api = makeApi();
        const send = vi.fn();
        const net = makeJoiner({ api, send, meshOrdersEnabled: false });
        expect(net.isMeshSequenced()).toBe(false);
        expect(net.isHostLinkUp()).toBe(true);
        expect(net.isMeshBatchHoldFor(plane(9, [['unit_j', JOINER]]))).toBe(false);
        await net.submitOrder(order('unit_j'), 1);
        expect(send).not.toHaveBeenCalled();
        expect(api.appendBattleOrder).toHaveBeenCalledTimes(1);
        net.stop();
    });
});

describe('BattleNet mesh orders: host sequencer', () => {
    /** Host paused at plane 5 (hostTick 4) with a host unit and a joiner unit waiting. */
    function hostFixture(persistHostCycles?: ReturnType<typeof vi.fn>) {
        const openPlane = plane(5, [
            ['unit_h', HOST],
            ['unit_j', JOINER],
        ]);
        const api = makeApi({
            getBattleHeartbeat: vi.fn(async () =>
                heartbeat({ hostTick: 4, hostPaused: true, ordersTipTick: 4, orderBatchAtTick: 5, pausedAtTick: 5 }),
            ),
            ...(persistHostCycles ? { persistHostCycles } : {}),
        });
        const session = makeSession({
            getEngineTick: () => 4,
            isPausedForOrderSync: () => true,
            getWaitingForOrdersBatch: () => openPlane,
            getCanonicalOpenPlane: () => openPlane,
            getFingerprintRange: (from: number) => (from === 4 ? [{ tick: 4, fp: 'fp4fp4fp4fp4fp4f', paused: true }] : []),
        });
        const send = vi.fn();
        const net = makeHost({ api, session, send });
        return { api, session, send, net };
    }

    function joinerOrderMessage(o: BattleOrder, atTick = 5): BattleOrderMeshMessage {
        return { kind: 'battle-order', atTick, idHash: hashOrderId(JOINER, atTick, o), order: o, finalized: o.endTurn === true };
    }

    it('accepts a joiner row, applies it and relays it through persistHostCycles with the joiner playerId', async () => {
        const { api, session, send, net } = hostFixture();
        await net.pollOnce(); // heartbeat: append window hostTick 4, batch 5

        const o = order('unit_j', { endTurn: true });
        net.handleBattleOrderMessage(JOINER, joinerOrderMessage(o));
        await flushMicrotasks();

        expect(sentOfKind(send, 'battle-order-result')).toEqual([
            { kind: 'battle-order-result', idHash: hashOrderId(JOINER, 5, o), atTick: 5, accepted: true },
        ]);
        expect(session.applyRemoteOrders).toHaveBeenCalledWith([
            { atTick: 5, order: o, idHash: hashOrderId(JOINER, 5, o), playerId: JOINER },
        ]);
        // `appendBattleOrder` posts as the host: a relayed row must never go there.
        expect(api.appendBattleOrder).not.toHaveBeenCalled();
        expect(api.persistHostCycles).toHaveBeenCalledTimes(1);
        const body = (api.persistHostCycles as ReturnType<typeof vi.fn>).mock.calls[0][2] as {
            playerId: string;
            orders: Array<Record<string, unknown>>;
        };
        expect(body.playerId).toBe(HOST);
        expect(body.orders).toEqual([
            { atTick: 5, order: o, idHash: hashOrderId(JOINER, 5, o), finalized: true, playerId: JOINER },
        ]);
        net.stop();
    });

    it('a relayed row whose save failed rides with the next pause snapshot, still under the joiner playerId', async () => {
        let calls = 0;
        const persistHostCycles = vi.fn(async (_l: string, _g: string, body: { orders?: Array<{ idHash?: string }> }) => {
            calls += 1;
            if (calls === 1) {
                throw new Error('network down');
            }
            return {
                accepted: true,
                acceptedIdHashes: (body.orders ?? []).map((row) => row.idHash ?? ''),
                hostTick: 20,
                snapshotTick: 20,
            };
        });
        const { net } = hostFixture(persistHostCycles);
        await net.pollOnce();

        const o = order('unit_j', { endTurn: true });
        net.handleBattleOrderMessage(JOINER, joinerOrderMessage(o));
        const state = { gameTick: 20, waitingForOrders: plane(21, [['unit_h', HOST]]) } as unknown as SerializedGameState;
        await net.saveSnapshotOnPause(20, state, { engineEpoch: 0, __brand: 'CanonicalToken' as const });

        expect(persistHostCycles).toHaveBeenCalledTimes(2);
        expect(persistHostCycles.mock.calls[1][2]).toMatchObject({
            snapshot: { tick: 20 },
            orders: [{ atTick: 5, idHash: hashOrderId(JOINER, 5, o), playerId: JOINER }],
        });
        expect(net.getOrderSyncSummary().queued).toBe(0);
        net.stop();
    });

    it('rejects an order for a unit the sender does not own, without applying or persisting it', async () => {
        const { api, session, send, net } = hostFixture();
        await net.pollOnce();
        const o = order('unit_h');
        net.handleBattleOrderMessage(JOINER, joinerOrderMessage(o));
        await flushMicrotasks();
        expect(sentOfKind(send, 'battle-order-result')[0]).toMatchObject({ accepted: false, reason: 'not_unit_owner' });
        expect(session.applyRemoteOrders).not.toHaveBeenCalled();
        expect(api.persistHostCycles).not.toHaveBeenCalled();
        net.stop();
    });

    it('broadcasts batch-closed from mergeAppliedOrdersForBatch before the persist resolves', async () => {
        const pending: { release: (() => void) | null } = { release: null };
        const persistHostCycles = vi.fn(
            (_l: string, _g: string, body: { orders?: Array<{ idHash?: string }> }) =>
                new Promise((resolve) => {
                    pending.release = () =>
                        resolve({ accepted: true, acceptedIdHashes: (body.orders ?? []).map((r) => r.idHash ?? '') });
                }),
        );
        const { api, send, net } = hostFixture(persistHostCycles);
        await net.pollOnce();

        const joinerOrder = order('unit_j', { endTurn: true });
        net.handleBattleOrderMessage(JOINER, joinerOrderMessage(joinerOrder));
        const hostOrder = order('unit_h', { endTurn: true });
        void net.submitOrder(hostOrder, 5);
        await flushMicrotasks();
        expect(persistHostCycles).toHaveBeenCalledTimes(1);
        expect(pending.release).not.toBeNull();

        // The engine resolves batch 5 (sessionEngineBinding's onParallelBatchResolved hook).
        void net.mergeAppliedOrdersForBatch(5);

        const closed = sentOfKind(send, 'battle-batch-closed');
        expect(closed).toHaveLength(1);
        expect(closed[0]).toMatchObject({ atTick: 5, fingerprintTick: 4, fingerprint: 'fp4fp4fp4fp4fp4f' });
        expect(closed[0].rows.map((r) => [r.playerId, r.order.unitId, r.idHash])).toEqual([
            [HOST, 'unit_h', hashOrderId(HOST, 5, hostOrder)],
            [JOINER, 'unit_j', hashOrderId(JOINER, 5, joinerOrder)],
        ]);
        // The server merge still waits for the (unresolved) append.
        expect(api.mergeBattleAppliedOrders).not.toHaveBeenCalled();

        // A repeat resolution (ITS flush, retry) does not broadcast again.
        void net.mergeAppliedOrdersForBatch(5);
        expect(sentOfKind(send, 'battle-batch-closed')).toHaveLength(1);

        pending.release?.();
        await flushMicrotasks();
        net.stop();
    });

    it('a host in-place commit (persistCommittedOrder) is in the batch-closed rows', async () => {
        const { send, net } = hostFixture();
        await net.pollOnce();
        const hostOrder = order('unit_h', { endTurn: true });
        const persisted = net.persistCommittedOrder(hostOrder, 5);
        expect(persisted.queued).toBe(true);
        void net.mergeAppliedOrdersForBatch(5);
        const closed = sentOfKind(send, 'battle-batch-closed');
        expect(closed).toHaveLength(1);
        expect(closed[0].rows.map((r) => r.idHash)).toEqual([hashOrderId(HOST, 5, hostOrder)]);
        await flushMicrotasks();
        net.stop();
    });
});

describe('BattleNet mesh orders: joiner poll while sequenced', () => {
    /**
     * The joiner's engine sits on a later pause than the persisted heartbeat tail, the tail moves, and the local
     * ring has no fingerprint at the host tail: on the HTTP path this is "optimistic playback divergence".
     */
    async function pollAheadOfTail(hostUp: boolean): Promise<{ requestResync: ReturnType<typeof vi.spyOn>; softAlign: ReturnType<typeof vi.spyOn> }> {
        let hostTick = 10;
        let engineTick = 20;
        const api = makeApi({
            getBattleHeartbeat: vi.fn(async () =>
                heartbeat({
                    hostTick,
                    hostFingerprint: `fp${hostTick}`.padEnd(16, '0'),
                    hostPaused: true,
                    ordersTipTick: hostTick,
                    orderBatchAtTick: hostTick + 1,
                    pausedAtTick: hostTick + 1,
                    expectingFromPlayerIds: [JOINER],
                }),
            ),
        });
        const session = makeSession({
            getEngineTick: () => engineTick,
            getLatestFingerprint: () => ({ tick: engineTick, fp: 'bbbbbbbbbbbbbbbb', paused: true }),
            isPausedForOrderSync: () => true,
            getWaitingForOrdersBatch: () => plane(engineTick + 1, [['unit_j', JOINER]]),
        });
        const net = makeJoiner({ api, session, links: makeLinks(hostUp) });
        const requestResync = vi.spyOn(net, 'requestResync').mockImplementation(() => {});
        const softAlign = vi.spyOn(net, 'softAlignToHostPausePlane').mockImplementation(() => {});
        for (let i = 0; i < 6; i++) {
            await net.pollOnce();
            hostTick += 2;
            engineTick += 1;
        }
        net.stop();
        return { requestResync, softAlign };
    }

    it('does not resync or soft-align while sequenced and ahead of the heartbeat tail', async () => {
        const { requestResync, softAlign } = await pollAheadOfTail(true);
        expect(requestResync).not.toHaveBeenCalled();
        expect(softAlign).not.toHaveBeenCalled();
    });

    it('control: the same polls with the host link down take the HTTP-path reconcilers (resync)', async () => {
        const { requestResync } = await pollAheadOfTail(false);
        expect(requestResync).toHaveBeenCalled();
    });

    it('publishes meshSequenced and the follower diag on the sync debug bridge', async () => {
        const fakeWindow: { __minionBattlesSyncDebug?: Record<string, unknown> } = {};
        vi.stubGlobal('window', fakeWindow);
        try {
            const net = makeJoiner({});
            await net.pollOnce();
            expect(fakeWindow.__minionBattlesSyncDebug?.meshSequenced).toBe(true);
            expect(fakeWindow.__minionBattlesSyncDebug?.meshOrdersEnabled).toBe(true);
            expect(fakeWindow.__minionBattlesSyncDebug?.meshOrders).toMatchObject({ unconfirmedCount: 0 });
            net.stop();
        } finally {
            vi.unstubAllGlobals();
        }
    });
});
