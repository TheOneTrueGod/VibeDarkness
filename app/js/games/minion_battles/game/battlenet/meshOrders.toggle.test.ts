/**
 * Turning the lobby setting "Direct orders" on and off mid-battle (`BattleNet.setMeshOrdersEnabled`): a joiner swaps
 * between the mesh and the HTTP order path without losing a row, sending one twice or resyncing; the host ignores the
 * setting. Real `BattleNet` + follower / sequencer over a fake session and API. The follower's own rules while off are
 * in `MeshOrderFollower.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LobbyClient } from '../../../../LobbyClient';
import { resetLobbyLogBatchQueueForTests } from '../../../../lobbyLogBatchQueue';
import type { SimTimeline } from '../interaction/simTimeline';
import type { BattleOrder, SerializedGameState, WaitingForOrders } from '../types';
import { createBattleNet, type BattleNet, type BattleSessionHandle } from './BattleNet';
import { hashOrderId } from './helpers/orderHashing';
import { PeerLinkTracker } from './PeerLinkTracker';
import type { BattleOrderMeshMessage, MeshOrderRow } from './types';

const HOST = 'host';
const JOINER = 'joiner';

function order(unitId: string, abilityId = 'wait'): BattleOrder {
    return { unitId, abilityId, targets: [], endTurn: true };
}

function rowOf(playerId: string, atTick: number, o: BattleOrder): MeshOrderRow {
    return { atTick, playerId, idHash: hashOrderId(playerId, atTick, o), order: o, finalized: true };
}

function closed(atTick: number, rows: MeshOrderRow[]): BattleOrderMeshMessage {
    return { kind: 'battle-batch-closed', atTick, rows, fingerprintTick: atTick - 1, fingerprint: 'fp_of_the_host' };
}

function planeAt(atTick: number): WaitingForOrders {
    return {
        atTick,
        planeId: `${atTick}:1`,
        waiters: [
            { unitId: 'unit_h', ownerId: HOST },
            { unitId: 'unit_j', ownerId: JOINER },
        ],
    };
}

async function flush(): Promise<void> {
    for (let i = 0; i < 10; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

interface Rig {
    net: BattleNet;
    links: PeerLinkTracker;
    send: ReturnType<typeof vi.fn>;
    applyRemoteOrders: ReturnType<typeof vi.fn>;
    retry: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    poll: ReturnType<typeof vi.fn>;
    resync: ReturnType<typeof vi.spyOn>;
    /** Engine tick, open plane, ITS preview. */
    state: { tick: number; plane: WaitingForOrders | null; preview: boolean };
    heartbeat: Record<string, unknown>;
    /** Pause the fake engine at plane `atTick`, with the server's host tail at the same pause. */
    pauseAt(atTick: number): WaitingForOrders;
    sent(kind: BattleOrderMeshMessage['kind']): BattleOrderMeshMessage[];
}

function makeRig(opts: { isHost?: boolean; meshOrdersEnabled?: boolean; linked?: boolean } = {}): Rig {
    const isHost = opts.isHost === true;
    const state: Rig['state'] = { tick: 0, plane: null, preview: false };
    const heartbeat: Record<string, unknown> = {
        hostTick: 0,
        hostFingerprint: 'aaaaaaaaaaaaaaaa',
        hostPaused: true,
        ordersTipTick: -1,
        ordersRecordCount: 0,
        orderBatchAtTick: null,
        pausedAtTick: null,
        expectingFromPlayerIds: null,
        initialFingerprint: '0011223344556677',
        heartbeatSeq: 0,
    };
    const post = vi.fn(async (_l: string, _g: string, body: { idHash?: string }) => ({
        accepted: true,
        idHash: body.idHash ?? '',
    }));
    const poll = vi.fn(async () => ({ ...heartbeat }));
    const api = {
        appendLobbyLog: vi.fn(async () => ({ success: true })),
        appendLobbyLogBatch: vi.fn(async () => ({ success: true })),
        appendBattleOrder: post,
        getBattleOrdersRange: vi.fn(async () => ({ orders: [] })),
        mergeBattleAppliedOrders: vi.fn(async () => ({ success: true, merged: 0 })),
        persistHostCycles: vi.fn(async (_l: string, _g: string, body: { orders?: Array<{ idHash?: string }> }) => ({
            accepted: true,
            acceptedIdHashes: (body.orders ?? []).map((r) => r.idHash ?? ''),
        })),
        getBattleHeartbeat: poll,
        appendBattleFingerprints: vi.fn(async () => ({ appended: 0 })),
        getBattleFingerprintsRange: vi.fn(async () => ({ records: [] })),
    } as unknown as LobbyClient;
    const applyRemoteOrders = vi.fn((rows: Array<{ idHash?: string }>) => ({
        newlyAppliedKeys: rows.map((r) => r.idHash ?? ''),
        skippedKeys: [],
    }));
    const retry = vi.fn();
    const session: Partial<BattleSessionHandle> = {
        getEngineTick: () => state.tick,
        getRuntimeFingerprintHex: () => 'aaaaaaaaaaaaaaaa',
        getFingerprintTailPaused: () => true,
        getLatestFingerprint: () => ({ tick: state.tick, fp: 'aaaaaaaaaaaaaaaa', paused: true }),
        getFingerprintRange: (from: number) => [{ tick: from, fp: 'aaaaaaaaaaaaaaaa', paused: true }],
        getInitialFingerprint: () => '0011223344556677',
        getSerializedSnapshot: () => ({ gameTick: state.tick }) as SerializedGameState,
        seedRemoteOrderDedupeKeys: vi.fn(),
        applyRemoteOrders,
        isPausedForOrderSync: () => state.plane != null,
        getWaitingForOrdersBatch: () => state.plane,
        getCanonicalOpenPlane: () => state.plane,
        isDebugSimulationFrozen: () => false,
        isEngineSimulationRunning: () => state.plane == null,
        isInteractiveTargetingPreviewActive: () => state.preview,
        getTimeline: (): SimTimeline =>
            state.preview
                ? { kind: 'preview', runId: 1, engineEpoch: 0, markTick: state.tick, batchAtTick: state.tick + 1 }
                : { kind: 'canonical', engineEpoch: 0 },
        setMultiplayerAwaitHostCatchup: () => {},
        retryParallelResume: retry,
    };
    const links = new PeerLinkTracker();
    const peer = isHost ? JOINER : HOST;
    links.update([peer], { [peer]: opts.linked !== false });
    const send = vi.fn();
    const net = createBattleNet({
        api,
        session: session as BattleSessionHandle,
        isHost,
        lobbyId: 'l1',
        gameId: 'g1',
        playerId: isHost ? HOST : JOINER,
        hostPlayerId: HOST,
        peerLinks: links,
        sendBattleOrderMessage: send,
        ...(opts.meshOrdersEnabled !== undefined ? { meshOrdersEnabled: opts.meshOrdersEnabled } : {}),
    });
    const resync = vi.spyOn(net, 'requestResync').mockImplementation(() => {});
    // The link-up mark is taken on first use: at tick 0, so every later plane can be held.
    net.isMeshBatchHoldFor(planeAt(1));
    return {
        net,
        links,
        send,
        applyRemoteOrders,
        retry,
        post,
        poll,
        resync,
        state,
        heartbeat,
        pauseAt: (atTick) => {
            state.tick = atTick - 1;
            state.plane = planeAt(atTick);
            Object.assign(heartbeat, { hostTick: atTick - 1, orderBatchAtTick: atTick, pausedAtTick: atTick });
            return state.plane;
        },
        sent: (kind) => send.mock.calls.map((c) => c[0] as BattleOrderMeshMessage).filter((m) => m.kind === kind),
    };
}

beforeEach(() => {
    resetLobbyLogBatchQueueForTests();
});

describe('joiner: turning direct orders off', () => {
    it('releases a held pause and POSTs the unconfirmed row once', async () => {
        const rig = makeRig();
        const p = rig.pauseAt(12);
        const mine = order('unit_j');
        await rig.net.submitOrder(mine, 12);
        expect(rig.net.isMeshBatchHoldFor(p)).toBe(true);
        expect(rig.post).not.toHaveBeenCalled();

        rig.net.setMeshOrdersEnabled(false);
        expect(rig.net.isMeshSequenced()).toBe(false);
        expect(rig.net.isHostLinkUp()).toBe(true); // claims and admin commands keep the link
        expect(rig.net.isMeshBatchHoldFor(p)).toBe(false);
        expect(rig.retry).toHaveBeenCalledTimes(1);
        await flush();
        expect(rig.poll).toHaveBeenCalledTimes(1);
        expect(rig.post).toHaveBeenCalledTimes(1);
        expect(rig.post.mock.calls[0]![2]).toMatchObject({ atTick: 12, idHash: hashOrderId(JOINER, 12, mine) });

        // The host's answer to the mesh copy still arrives: nothing more to do.
        rig.net.handleBattleOrderMessage(HOST, {
            kind: 'battle-order-result',
            idHash: hashOrderId(JOINER, 12, mine),
            atTick: 12,
            accepted: true,
        });
        await flush();
        expect(rig.post).toHaveBeenCalledTimes(1);
        expect(rig.applyRemoteOrders).toHaveBeenCalledTimes(1); // the local apply at submit
        expect(rig.resync).not.toHaveBeenCalled();
        rig.net.stop();
    });

    it.each([
        { name: 'stays quiet', recover: false },
        { name: 'also across a recovery entry, which keeps deferred rows', recover: true },
    ])('a resend deferred on tick_ahead_of_host, then refused as tick_in_past: $name', async ({ recover }) => {
        const rig = makeRig();
        rig.pauseAt(12);
        const softAlign = vi
            .spyOn(rig.net as unknown as { softAlignAfterStaleOrderBatch(reason: string): Promise<void> }, 'softAlignAfterStaleOrderBatch')
            .mockResolvedValue(undefined);
        await rig.net.submitOrder(order('unit_j'), 12);
        // The host is ahead of its saved tail: the server still sees it on an earlier pause.
        Object.assign(rig.heartbeat, { hostTick: 8, orderBatchAtTick: 9, pausedAtTick: 9 });
        rig.post.mockResolvedValueOnce({ accepted: false, idHash: '', rejectedReason: 'tick_ahead_of_host', hostTick: 8 });
        rig.net.setMeshOrdersEnabled(false);
        await flush();
        expect(rig.post).toHaveBeenCalledTimes(1);
        expect(rig.net.hasDeferredOrderFor('unit_j', 12)).toBe(true);
        if (recover) rig.net.resetForDesyncRecoveryEntry();

        // The host saved the row and moved on between this heartbeat and the POST.
        Object.assign(rig.heartbeat, { hostTick: 11, orderBatchAtTick: 12, pausedAtTick: 12 });
        rig.post.mockResolvedValueOnce({ accepted: false, idHash: '', rejectedReason: 'tick_in_past', hostTick: 12 });
        await rig.net.pollOnce({ forceHttp: true });
        await flush();
        expect(rig.post).toHaveBeenCalledTimes(2);
        expect(rig.net.hasDeferredOrderFor('unit_j', 12)).toBe(false);
        expect(rig.resync).not.toHaveBeenCalled();
        expect(softAlign).not.toHaveBeenCalled();
        rig.net.stop();
    });

    it('ignores the content of a batch-closed: no rows applied, no resync', async () => {
        const rig = makeRig();
        rig.net.setMeshOrdersEnabled(false);
        await flush();
        rig.pauseAt(12);
        rig.net.handleBattleOrderMessage(HOST, closed(12, [rowOf(HOST, 12, order('unit_h'))]));
        rig.state.tick = 20;
        rig.net.handleBattleOrderMessage(HOST, closed(15, [rowOf(HOST, 15, order('unit_h'))]));
        expect(rig.applyRemoteOrders).not.toHaveBeenCalled();
        expect(rig.resync).not.toHaveBeenCalled();
        rig.net.stop();
    });

    it('an order submitted before the forced poll returns is not blocked by a stale waiter list', async () => {
        const rig = makeRig();
        rig.pauseAt(8);
        rig.heartbeat.expectingFromPlayerIds = [HOST];
        await rig.net.pollOnce({ forceHttp: true });
        // The host moved on over the mesh; this client's last heartbeat still names only the host.
        rig.pauseAt(12);
        rig.heartbeat.expectingFromPlayerIds = [HOST, JOINER];
        rig.net.setMeshOrdersEnabled(false);
        await rig.net.submitOrder(order('unit_j'), 12);
        await flush();
        await rig.net.pollOnce({ forceHttp: true }); // flushes it if it was deferred
        await flush();
        expect(rig.sent('battle-order')).toHaveLength(0);
        expect(rig.post).toHaveBeenCalledTimes(1);
        rig.net.stop();
    });

    it('during an ITS preview: a queued batch-closed is dropped and the commit POSTs', async () => {
        const rig = makeRig();
        rig.pauseAt(12);
        rig.state.preview = true;
        rig.net.handleBattleOrderMessage(HOST, closed(12, [rowOf(HOST, 12, order('unit_h'))]));
        rig.net.setMeshOrdersEnabled(false);
        await flush();
        rig.state.preview = false;
        await rig.net.submitOrder(order('unit_j'), 12, { skipLocalApply: true });
        await rig.net.pollOnce({ forceHttp: true });
        await flush();
        expect(rig.applyRemoteOrders).not.toHaveBeenCalled();
        expect(rig.sent('battle-order')).toHaveLength(0);
        expect(rig.post).toHaveBeenCalledTimes(1);
        expect(rig.resync).not.toHaveBeenCalled();
        rig.net.stop();
    });
});

describe('joiner: turning direct orders on again', () => {
    it('polls once, sequences the next submit and holds the next pause, but not one closed while off', async () => {
        const rig = makeRig({ meshOrdersEnabled: false });
        rig.state.tick = 9;
        rig.net.handleBattleOrderMessage(HOST, closed(16, [rowOf(HOST, 16, order('unit_h'))]));
        rig.net.setMeshOrdersEnabled(true);
        expect(rig.net.isMeshSequenced()).toBe(true);
        await flush();
        expect(rig.poll).toHaveBeenCalledTimes(1);

        expect(rig.net.isMeshBatchHoldFor(rig.pauseAt(16))).toBe(false);
        const p20 = rig.pauseAt(20);
        await rig.net.submitOrder(order('unit_j'), 20);
        expect(rig.sent('battle-order')).toHaveLength(1);
        expect(rig.post).not.toHaveBeenCalled();
        expect(rig.net.isMeshBatchHoldFor(p20)).toBe(true);
        expect(rig.resync).not.toHaveBeenCalled();
        rig.net.stop();
    });

    it('does not hold the pause that was already open', async () => {
        const rig = makeRig({ meshOrdersEnabled: false });
        const p = rig.pauseAt(12);
        rig.net.setMeshOrdersEnabled(true);
        expect(rig.net.isMeshBatchHoldFor(p)).toBe(false);
        await flush();
        rig.net.stop();
    });

    it('during an ITS preview: the commit goes over the mesh, once', async () => {
        const rig = makeRig({ meshOrdersEnabled: false });
        const p = rig.pauseAt(12);
        rig.state.preview = true;
        rig.net.setMeshOrdersEnabled(true);
        await flush();
        rig.state.preview = false;
        await rig.net.submitOrder(order('unit_j'), 12, { skipLocalApply: true });
        expect(rig.sent('battle-order')).toHaveLength(1);
        expect(rig.post).not.toHaveBeenCalled();
        expect(rig.net.isMeshBatchHoldFor(p)).toBe(false);
        rig.net.stop();
    });
});

describe('joiner: repeated changes and link changes', () => {
    it('the same value again does nothing', async () => {
        const rig = makeRig();
        rig.net.setMeshOrdersEnabled(true);
        await flush();
        expect(rig.poll).not.toHaveBeenCalled();
        rig.net.setMeshOrdersEnabled(false);
        await flush();
        rig.net.setMeshOrdersEnabled(false);
        await flush();
        expect(rig.poll).toHaveBeenCalledTimes(1);
        expect(rig.retry).toHaveBeenCalledTimes(1);
        rig.net.stop();
    });

    it('off, on, off in one go POSTs the unconfirmed row once', async () => {
        const rig = makeRig();
        rig.pauseAt(12);
        await rig.net.submitOrder(order('unit_j'), 12);
        rig.net.setMeshOrdersEnabled(false);
        rig.net.setMeshOrdersEnabled(true);
        rig.net.setMeshOrdersEnabled(false);
        await vi.waitFor(() => expect(rig.post).toHaveBeenCalledTimes(1));
        await flush();
        expect(rig.post).toHaveBeenCalledTimes(1);
        rig.net.stop();
    });

    it('link down, off, on stays on HTTP until the link returns', async () => {
        const rig = makeRig();
        rig.links.update([HOST], { [HOST]: false });
        await flush();
        const polls = rig.poll.mock.calls.length;
        rig.net.setMeshOrdersEnabled(false);
        rig.net.setMeshOrdersEnabled(true);
        await flush();
        expect(rig.net.isMeshSequenced()).toBe(false);
        expect(rig.poll).toHaveBeenCalledTimes(polls);
        rig.pauseAt(12);
        await rig.net.pollOnce({ forceHttp: true });
        await rig.net.submitOrder(order('unit_j'), 12);
        expect(rig.post).toHaveBeenCalledTimes(1);
        expect(rig.sent('battle-order')).toHaveLength(0);

        rig.links.update([HOST], { [HOST]: true });
        expect(rig.net.isMeshSequenced()).toBe(true);
        expect(rig.net.isMeshBatchHoldFor(rig.pauseAt(20))).toBe(true);
        rig.net.stop();
    });

    it('the link returning while off does not sequence', async () => {
        const rig = makeRig({ linked: false, meshOrdersEnabled: false });
        rig.links.update([HOST], { [HOST]: true });
        expect(rig.net.isMeshSequenced()).toBe(false);
        expect(rig.net.isMeshBatchHoldFor(rig.pauseAt(12))).toBe(false);
        rig.net.stop();
    });
});

describe('host', () => {
    it('with the setting off still accepts a mesh order and broadcasts the close', async () => {
        const rig = makeRig({ isHost: true, meshOrdersEnabled: false });
        rig.pauseAt(5);
        await rig.net.pollOnce();
        const o = order('unit_j');
        const { idHash } = rowOf(JOINER, 5, o);
        rig.net.handleBattleOrderMessage(JOINER, { kind: 'battle-order', atTick: 5, idHash, order: o, finalized: true });
        expect(rig.sent('battle-order-result')).toEqual([
            { kind: 'battle-order-result', idHash, atTick: 5, accepted: true },
        ]);
        void rig.net.mergeAppliedOrdersForBatch(5);
        expect(rig.sent('battle-batch-closed')).toMatchObject([{ atTick: 5, rows: [{ playerId: JOINER, idHash }] }]);
        await flush();
        rig.net.stop();
    });
});
