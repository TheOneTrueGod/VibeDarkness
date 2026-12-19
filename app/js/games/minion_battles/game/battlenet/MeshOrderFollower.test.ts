/**
 * MeshOrderFollower (joiner side of mesh orders): fake clock + fake session, deps as spies. Covers the hold, batch
 * closed (normal, early, played past, during a preview), fingerprint checks, results and timeouts, heartbeat
 * confirmation and safety release, link drop fallback and recovery reset.
 */
import { describe, expect, it, vi } from 'vitest';
import type { BattleOrder, WaitingForOrders } from '../types';
import type { SimTimeline } from '../interaction/simTimeline';
import { hashOrderId } from './helpers/orderHashing';
import { MESH_ORDER_RESULT_TIMEOUT_MS } from './constants';
import { MeshOrderFollower, type MeshOrderFollowerDeps } from './MeshOrderFollower';
import type { BattleOrderMeshMessage, BattleSessionHandle, MeshOrderRow } from './types';

const ME = 'joiner_p';
const HOST = 'host_p';
const OTHER = 'other_p';

class FakeClock {
    t = 1_000_000;
    private timers: Array<{ at: number; fn: () => void; id: number }> = [];
    private nextId = 1;
    now = (): number => this.t;
    setTimer = (fn: () => void, ms: number): unknown => {
        const id = this.nextId++;
        this.timers.push({ at: this.t + ms, fn, id });
        return id;
    };
    clearTimer = (h: unknown): void => {
        this.timers = this.timers.filter((x) => x.id !== h);
    };
    pending(): number {
        return this.timers.length;
    }
    advance(ms: number): void {
        const end = this.t + ms;
        for (;;) {
            this.timers.sort((a, b) => a.at - b.at || a.id - b.id);
            const next = this.timers[0];
            if (!next || next.at > end) break;
            this.timers.shift();
            this.t = next.at;
            next.fn();
        }
        this.t = end;
    }
}

const flush = async (): Promise<void> => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
};

interface FakeSession {
    tick: number;
    plane: WaitingForOrders | null;
    preview: boolean;
    /** tick -> fingerprint hex in the local ring */
    ring: Map<number, string>;
    retry: ReturnType<typeof vi.fn>;
}

function fakeSessionHandle(s: FakeSession): BattleSessionHandle {
    const handle: Partial<BattleSessionHandle> = {
        getEngineTick: () => s.tick,
        getWaitingForOrdersBatch: () => s.plane,
        isInteractiveTargetingPreviewActive: () => s.preview,
        getTimeline: (): SimTimeline =>
            s.preview
                ? { kind: 'preview', runId: 1, engineEpoch: 0, markTick: s.tick, batchAtTick: s.tick + 1 }
                : { kind: 'canonical', engineEpoch: 0 },
        getFingerprintRange: (from: number, to: number) => {
            const out: Array<{ tick: number; fp: string; paused: boolean }> = [];
            for (let t = from; t <= to; t++) {
                const fp = s.ring.get(t);
                if (fp !== undefined) out.push({ tick: t, fp, paused: true });
            }
            return out;
        },
        retryParallelResume: () => s.retry(),
    };
    return handle as BattleSessionHandle;
}

function order(unitId: string, abilityId = 'move', endTurn = true): BattleOrder {
    return { unitId, abilityId, targets: [], ...(endTurn ? { endTurn: true } : {}) } as BattleOrder;
}

function row(playerId: string, atTick: number, unitId: string, abilityId = 'move'): MeshOrderRow {
    const o = order(unitId, abilityId);
    return { atTick, playerId, idHash: hashOrderId(playerId, atTick, o), order: o, finalized: true };
}

function plane(atTick: number): WaitingForOrders {
    return {
        atTick,
        planeId: `${atTick}:1`,
        waiters: [
            { unitId: 'u_me', ownerId: ME },
            { unitId: 'u_other', ownerId: OTHER },
        ],
    };
}

interface Rig {
    f: MeshOrderFollower;
    s: FakeSession;
    clock: FakeClock;
    sent: BattleOrderMeshMessage[];
    applied: Set<string>;
    refuse: Set<string>;
    applyRows: ReturnType<typeof vi.fn>;
    postViaHttp: ReturnType<typeof vi.fn>;
    forcePoll: ReturnType<typeof vi.fn>;
    requestResync: ReturnType<typeof vi.fn>;
    log: ReturnType<typeof vi.fn>;
    sequenced: { value: boolean };
}

function makeRig(opts: { tick?: number; onForcePoll?: (rig: Rig) => void; noSend?: boolean } = {}): Rig {
    const clock = new FakeClock();
    const s: FakeSession = { tick: opts.tick ?? 9, plane: null, preview: false, ring: new Map(), retry: vi.fn() };
    const sent: BattleOrderMeshMessage[] = [];
    const applied = new Set<string>();
    const refuse = new Set<string>();
    const sequenced = { value: true };
    const rig = {} as Rig;
    const applyRows = vi.fn((rows: MeshOrderRow[]) => {
        let allKnown = true;
        for (const r of rows) {
            if (refuse.has(r.idHash)) allKnown = false;
            else applied.add(r.idHash);
        }
        return { allKnown };
    });
    const postViaHttp = vi.fn();
    const forcePoll = vi.fn(async () => {
        opts.onForcePoll?.(rig);
    });
    const requestResync = vi.fn();
    const log = vi.fn();
    const deps: MeshOrderFollowerDeps = {
        playerId: ME,
        hostPlayerId: HOST,
        session: fakeSessionHandle(s),
        send: opts.noSend ? null : (m) => sent.push(m),
        isSequenced: () => sequenced.value,
        applyRows,
        isApplied: (idHash) => applied.has(idHash),
        postViaHttp,
        forcePoll,
        requestResync,
        log,
        now: clock.now,
        setTimer: clock.setTimer,
        clearTimer: clock.clearTimer,
    };
    const f = new MeshOrderFollower(deps);
    Object.assign(rig, { f, s, clock, sent, applied, refuse, applyRows, postViaHttp, forcePoll, requestResync, log, sequenced });
    // The link comes up at the rig's starting tick.
    f.handleHostLinkChanged(true);
    return rig;
}

function closed(atTick: number, rows: MeshOrderRow[], fingerprint: string | null = null): BattleOrderMeshMessage {
    return { kind: 'battle-batch-closed', atTick, rows, fingerprintTick: atTick - 1, fingerprint };
}

function result(r: MeshOrderRow, accepted: boolean, reason?: 'bad_id_hash' | 'not_open_yet' | 'tick_in_past' | 'not_waiter' | 'not_unit_owner'): BattleOrderMeshMessage {
    return { kind: 'battle-order-result', idHash: r.idHash, atTick: r.atTick, accepted, ...(reason ? { reason } : {}) };
}

/** Advance the fake engine to pause at `atTick - 1` with plane `atTick`. */
function pauseAt(rig: Rig, atTick: number, fp = 'fp_ok'): WaitingForOrders {
    rig.s.tick = atTick - 1;
    rig.s.ring.set(atTick - 1, fp);
    rig.s.plane = plane(atTick);
    return rig.s.plane;
}

describe('MeshOrderFollower', () => {
    describe('submit', () => {
        it('applies locally, broadcasts battle-order and tracks the row', () => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            expect(rig.applyRows).toHaveBeenCalledWith([mine]);
            expect(rig.sent).toEqual([
                { kind: 'battle-order', atTick: 12, idHash: mine.idHash, order: mine.order, finalized: true },
            ]);
            expect(rig.f.getDiag().unconfirmedCount).toBe(1);
            expect(rig.postViaHttp).not.toHaveBeenCalled();
        });

        it('skips the local apply when the caller already applied the row', () => {
            const rig = makeRig();
            rig.f.submit(row(ME, 12, 'u_me'), { skipLocalApply: true });
            expect(rig.applyRows).not.toHaveBeenCalled();
            expect(rig.sent).toHaveLength(1);
        });

        it('posts over HTTP when no mesh sender is wired', () => {
            const rig = makeRig({ noSend: true });
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            expect(rig.postViaHttp).toHaveBeenCalledWith(mine, { resend: false });
        });
    });

    describe('hold and batch closed', () => {
        it('holds the plane until batch closed, then applies its rows and retries the resume', () => {
            const rig = makeRig();
            const p = pauseAt(rig, 12);
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            expect(rig.f.isHoldFor(p)).toBe(true);
            expect(rig.f.getDiag().heldPlaneAtTick).toBe(12);

            const theirs = row(OTHER, 12, 'u_other');
            rig.f.handleMessage(HOST, closed(12, [mine, theirs], 'fp_ok'));
            expect(rig.applyRows).toHaveBeenLastCalledWith([mine, theirs]);
            expect(rig.applied.has(theirs.idHash)).toBe(true);
            expect(rig.s.retry).toHaveBeenCalledTimes(1);
            expect(rig.f.isHoldFor(p)).toBe(false);
            expect(rig.requestResync).not.toHaveBeenCalled();
        });

        it('a duplicate batch-closed is a no-op', () => {
            const rig = makeRig();
            pauseAt(rig, 12);
            const msg = closed(12, [row(OTHER, 12, 'u_other')], 'fp_ok');
            rig.f.handleMessage(HOST, msg);
            rig.f.handleMessage(HOST, msg);
            expect(rig.applyRows).toHaveBeenCalledTimes(1);
            expect(rig.s.retry).toHaveBeenCalledTimes(1);
        });

        it('does not hold during an ITS preview', () => {
            const rig = makeRig();
            const p = pauseAt(rig, 12);
            rig.s.preview = true;
            expect(rig.f.isHoldFor(p)).toBe(false);
            rig.s.preview = false;
            expect(rig.f.isHoldFor(p)).toBe(true);
        });

        it('does not hold the plane open when the link came up, nor earlier ones', () => {
            const rig = makeRig({ tick: 20 });
            // Paused at tick 20 when the link came up: plane 21 was already open.
            expect(rig.f.isHoldFor(plane(21))).toBe(false);
            expect(rig.f.isHoldFor(plane(15))).toBe(false);
            pauseAt(rig, 25);
            expect(rig.f.isHoldFor(plane(25))).toBe(true);
        });

        it('does not hold when not sequenced', () => {
            const rig = makeRig();
            const p = pauseAt(rig, 12);
            rig.sequenced.value = false;
            expect(rig.f.isHoldFor(p)).toBe(false);
        });

        it('a batch closed before the plane forms releases it on arrival', () => {
            const rig = makeRig({ tick: 5 });
            const theirs = row(OTHER, 12, 'u_other');
            rig.f.handleMessage(HOST, closed(12, [theirs], 'fp_ok'));
            // Rows are queued for their future tick; the fingerprint check waits for tick 11.
            expect(rig.applyRows).toHaveBeenCalledWith([theirs]);
            expect(rig.f.getDiag().pendingFingerprintChecks).toBe(1);
            const p = pauseAt(rig, 12, 'fp_ok');
            expect(rig.f.isHoldFor(p)).toBe(false);
            expect(rig.f.getDiag().pendingFingerprintChecks).toBe(0);
            expect(rig.requestResync).not.toHaveBeenCalled();
        });

        it('ignores batch-closed from a non-host peer', () => {
            const rig = makeRig();
            const p = pauseAt(rig, 12);
            rig.f.handleMessage(OTHER, closed(12, [row(OTHER, 12, 'u_other')], 'fp_ok'));
            expect(rig.applyRows).not.toHaveBeenCalled();
            expect(rig.f.isHoldFor(p)).toBe(true);
        });

        it('a row the local engine refuses resyncs', () => {
            const rig = makeRig();
            pauseAt(rig, 12);
            const theirs = row(OTHER, 12, 'u_other');
            rig.refuse.add(theirs.idHash);
            rig.f.handleMessage(HOST, closed(12, [theirs], 'fp_ok'));
            expect(rig.requestResync).toHaveBeenCalledWith('mesh-batch-played-past');
        });
    });

    describe('played-past batch', () => {
        it('passes when every row was applied and the fingerprint matches', () => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.applied.add(mine.idHash);
            rig.s.ring.set(11, 'fp_ok');
            rig.s.tick = 14; // played past tick 12
            rig.f.handleMessage(HOST, closed(12, [mine], 'fp_ok'));
            expect(rig.requestResync).not.toHaveBeenCalled();
            expect(rig.applyRows).not.toHaveBeenCalled();
            expect(rig.f.getDiag().pendingFingerprintChecks).toBe(0);
        });

        it('resyncs when it holds a row this client never applied', () => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.applied.add(mine.idHash);
            rig.s.ring.set(11, 'fp_ok');
            rig.s.tick = 14;
            rig.f.handleMessage(HOST, closed(12, [mine, row(OTHER, 12, 'u_other')], 'fp_ok'));
            expect(rig.requestResync).toHaveBeenCalledWith('mesh-batch-played-past');
            expect(rig.applyRows).not.toHaveBeenCalled();
        });

        it('resyncs when the fingerprint does not match', () => {
            const rig = makeRig();
            rig.s.ring.set(11, 'fp_local');
            rig.s.tick = 14;
            rig.f.handleMessage(HOST, closed(12, [], 'fp_host'));
            expect(rig.requestResync).toHaveBeenCalledWith('mesh-batch-played-past');
        });
    });

    describe('fingerprint check', () => {
        it('a mismatch at atTick - 1 resyncs', () => {
            const rig = makeRig();
            pauseAt(rig, 12, 'fp_local');
            rig.f.handleMessage(HOST, closed(12, [row(OTHER, 12, 'u_other')], 'fp_host'));
            expect(rig.requestResync).toHaveBeenCalledWith('mesh-batch-hash-mismatch');
        });

        it('is deferred until the local ring has the tick, then checked from the heartbeat', () => {
            const rig = makeRig({ tick: 5 });
            rig.f.handleMessage(HOST, closed(12, [], 'fp_host'));
            expect(rig.f.getDiag().pendingFingerprintChecks).toBe(1);
            rig.s.tick = 11;
            rig.s.ring.set(11, 'fp_local');
            rig.f.noteHeartbeatHostTick(4);
            expect(rig.requestResync).toHaveBeenCalledWith('mesh-batch-hash-mismatch');
        });

        it('a null host fingerprint or a tick gone from the ring skips the check', () => {
            const rig = makeRig();
            pauseAt(rig, 12);
            rig.f.handleMessage(HOST, closed(12, [], null));
            rig.s.tick = 20; // ring has no tick 19
            rig.f.handleMessage(HOST, closed(20, [], 'fp_host'));
            expect(rig.requestResync).not.toHaveBeenCalled();
            expect(rig.f.getDiag().pendingFingerprintChecks).toBe(0);
        });

        it('is not checked during a preview', () => {
            const rig = makeRig({ tick: 5 });
            rig.f.handleMessage(HOST, closed(12, [], 'fp_host'));
            rig.s.tick = 11;
            rig.s.ring.set(11, 'fp_local');
            rig.s.preview = true;
            rig.f.noteHeartbeatHostTick(4);
            expect(rig.requestResync).not.toHaveBeenCalled();
            rig.s.preview = false;
            rig.f.handlePreviewEnded();
            expect(rig.requestResync).toHaveBeenCalledWith('mesh-batch-hash-mismatch');
        });
    });

    describe('ITS preview', () => {
        it('queues batch-closed during a preview and processes it when the preview ends', () => {
            const rig = makeRig();
            pauseAt(rig, 12);
            rig.s.preview = true;
            const theirs = row(OTHER, 12, 'u_other');
            rig.f.handleMessage(HOST, closed(12, [theirs], 'fp_ok'));
            expect(rig.applyRows).not.toHaveBeenCalled();
            expect(rig.f.getDiag().queuedBatchClosed).toBe(1);
            rig.s.preview = false;
            rig.f.handlePreviewEnded();
            expect(rig.applyRows).toHaveBeenCalledWith([theirs]);
            expect(rig.s.retry).toHaveBeenCalled();
            expect(rig.f.getDiag().queuedBatchClosed).toBe(0);
        });

        it('a queued batch the in-place commit played past is verified as played past', () => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.applied.add(mine.idHash);
            pauseAt(rig, 12, 'fp_ok');
            rig.s.preview = true;
            rig.f.handleMessage(HOST, closed(12, [mine, row(OTHER, 12, 'u_other')], 'fp_ok'));
            rig.s.preview = false;
            rig.s.tick = 16; // promoted in place past tick 12
            rig.f.handlePreviewEnded();
            expect(rig.requestResync).toHaveBeenCalledWith('mesh-batch-played-past');
        });
    });

    describe('results', () => {
        it('accepted stops the timer but keeps the row until confirmed', () => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            rig.f.handleMessage(HOST, result(mine, true));
            rig.clock.advance(MESH_ORDER_RESULT_TIMEOUT_MS * 2);
            expect(rig.postViaHttp).not.toHaveBeenCalled();
            expect(rig.f.getDiag().unconfirmedCount).toBe(1);
        });

        it('not_open_yet hands the row to HTTP', () => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            rig.f.handleMessage(HOST, result(mine, false, 'not_open_yet'));
            expect(rig.postViaHttp).toHaveBeenCalledWith(mine, { resend: false });
            expect(rig.f.getDiag().unconfirmedCount).toBe(0);
            rig.clock.advance(MESH_ORDER_RESULT_TIMEOUT_MS * 2);
            expect(rig.postViaHttp).toHaveBeenCalledTimes(1);
        });

        it('a timeout hands the row to HTTP as a resend', () => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            rig.clock.advance(MESH_ORDER_RESULT_TIMEOUT_MS - 1);
            expect(rig.postViaHttp).not.toHaveBeenCalled();
            rig.clock.advance(1);
            expect(rig.postViaHttp).toHaveBeenCalledWith(mine, { resend: true });
        });

        it('tick_in_past for a tick already closed is ignored', () => {
            const rig = makeRig();
            pauseAt(rig, 12);
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            rig.f.handleMessage(HOST, closed(12, [row(OTHER, 12, 'u_other')], 'fp_ok'));
            rig.f.handleMessage(HOST, result(mine, false, 'tick_in_past'));
            expect(rig.requestResync).not.toHaveBeenCalled();
            expect(rig.postViaHttp).not.toHaveBeenCalled();
        });

        it.each(['not_unit_owner', 'not_waiter', 'bad_id_hash'] as const)('%s resyncs', (reason) => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            rig.f.handleMessage(HOST, result(mine, false, reason));
            expect(rig.requestResync).toHaveBeenCalledWith('mesh-order-rejected');
            expect(rig.postViaHttp).not.toHaveBeenCalled();
        });

        it('ignores results for rows it did not send and results from non-host peers', () => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            rig.f.handleMessage(OTHER, result(mine, false, 'not_unit_owner'));
            rig.f.handleMessage(HOST, result(row(OTHER, 12, 'u_other'), false, 'not_unit_owner'));
            expect(rig.requestResync).not.toHaveBeenCalled();
        });
    });

    describe('heartbeat', () => {
        it('confirms rows the host passed; server rows confirm by idHash', () => {
            const rig = makeRig();
            const a = row(ME, 12, 'u_me');
            const b = row(ME, 20, 'u_me');
            const c = row(ME, 30, 'u_me');
            for (const r of [a, b, c]) rig.f.submit(r, { skipLocalApply: false });
            rig.f.noteHeartbeatHostTick(12);
            expect(rig.f.getDiag().unconfirmedTicks).toEqual([20, 30]);
            rig.f.noteServerRowIdHashes([c.idHash]);
            expect(rig.f.getDiag().unconfirmedTicks).toEqual([20]);
            rig.clock.advance(MESH_ORDER_RESULT_TIMEOUT_MS);
            // Confirmed rows' timers were cleared; only b times out.
            expect(rig.postViaHttp).toHaveBeenCalledTimes(1);
            expect(rig.postViaHttp).toHaveBeenCalledWith(b, { resend: true });
        });

        it('safety release: a heartbeat past a held plane releases it and logs the missed batch-closed', () => {
            const rig = makeRig();
            const p = pauseAt(rig, 12);
            expect(rig.f.isHoldFor(p)).toBe(true);
            rig.f.noteHeartbeatHostTick(11);
            expect(rig.s.retry).not.toHaveBeenCalled();
            rig.f.noteHeartbeatHostTick(12);
            expect(rig.s.retry).toHaveBeenCalledTimes(1);
            expect(rig.f.isHoldFor(p)).toBe(false);
            expect(rig.log).toHaveBeenCalledWith('diag: mesh batch-closed missed', expect.objectContaining({ atTick: 12 }));
            expect(rig.log.mock.calls.filter((c) => c[0] === 'diag: mesh batch-closed missed')).toHaveLength(1);
        });
    });

    describe('link drop', () => {
        it('releases holds, force-polls, then POSTs only unconfirmed rows above the host tick', async () => {
            const rig = makeRig({
                onForcePoll: (r) => r.f.noteHeartbeatHostTick(12),
            });
            const p = pauseAt(rig, 14);
            const past = row(ME, 12, 'u_me');
            const accepted = row(ME, 14, 'u_me', 'strike');
            const pending = row(ME, 14, 'u_me', 'move');
            const serverHas = row(ME, 16, 'u_me');
            for (const r of [past, accepted, pending, serverHas]) rig.f.submit(r, { skipLocalApply: false });
            rig.f.handleMessage(HOST, result(accepted, true));
            expect(rig.f.isHoldFor(p)).toBe(true);

            rig.sequenced.value = false;
            rig.f.handleHostLinkChanged(false);
            expect(rig.f.isHoldFor(p)).toBe(false);
            expect(rig.s.retry).toHaveBeenCalledTimes(1);
            expect(rig.forcePoll).toHaveBeenCalledTimes(1);
            expect(rig.postViaHttp).not.toHaveBeenCalled();
            // The poll's order fetch shows one row before the resend.
            rig.f.noteServerRowIdHashes([serverHas.idHash]);
            await flush();
            expect(rig.postViaHttp.mock.calls).toEqual([
                [accepted, { resend: true }],
                [pending, { resend: true }],
            ]);
            expect(rig.f.getDiag().unconfirmedCount).toBe(0);
            // Result timers were cleared on the drop.
            rig.clock.advance(MESH_ORDER_RESULT_TIMEOUT_MS * 2);
            expect(rig.postViaHttp).toHaveBeenCalledTimes(2);
        });

        it('a repeated "down" with nothing outstanding does nothing', () => {
            const rig = makeRig();
            rig.sequenced.value = false;
            rig.f.handleHostLinkChanged(false);
            rig.f.handleHostLinkChanged(false);
            expect(rig.forcePoll).toHaveBeenCalledTimes(1);
        });

        it('a repeated "up" does not move the link mark', () => {
            const rig = makeRig({ tick: 9 });
            const p = pauseAt(rig, 12);
            rig.f.handleHostLinkChanged(true); // e.g. another peer's link changed
            expect(rig.f.getDiag().linkedFromTick).toBe(9);
            expect(rig.f.isHoldFor(p)).toBe(true);
        });

        it('after the link comes back up, only planes formed afterwards are held', () => {
            const rig = makeRig();
            rig.sequenced.value = false;
            rig.f.handleHostLinkChanged(false);
            const p = pauseAt(rig, 14);
            rig.sequenced.value = true;
            rig.f.handleHostLinkChanged(true);
            expect(rig.f.isHoldFor(p)).toBe(false);
            pauseAt(rig, 18);
            expect(rig.f.isHoldFor(plane(18))).toBe(true);
        });
    });

    describe('lobby setting off', () => {
        /** What BattleNet does on a change: the setting first, then the host link as "down" or "up". */
        function setEnabled(rig: Rig, enabled: boolean): void {
            rig.sequenced.value = enabled;
            rig.f.setOrdersEnabled(enabled);
            rig.f.handleHostLinkChanged(enabled);
        }

        it('a batch-closed only marks the tick closed: no rows, no fingerprint check, no resync', () => {
            const rig = makeRig();
            setEnabled(rig, false);
            pauseAt(rig, 12, 'fp_local');
            rig.s.retry.mockClear();
            rig.f.handleMessage(HOST, closed(12, [row(OTHER, 12, 'u_other')], 'fp_host'));
            rig.s.tick = 30; // played past tick 20, with a row never applied here
            rig.f.handleMessage(HOST, closed(20, [row(OTHER, 20, 'u_other')], 'fp_host'));
            expect(rig.applyRows).not.toHaveBeenCalled();
            expect(rig.s.retry).not.toHaveBeenCalled();
            expect(rig.requestResync).not.toHaveBeenCalled();
            expect(rig.f.getDiag()).toMatchObject({ closedTicks: [12, 20], pendingFingerprintChecks: 0 });
        });

        it('on again: a plane closed while off is not held, a later one is', () => {
            const rig = makeRig();
            setEnabled(rig, false);
            rig.f.handleMessage(HOST, closed(16, [], 'fp_host'));
            setEnabled(rig, true); // still at tick 9, before plane 16 forms
            expect(rig.f.isHoldFor(pauseAt(rig, 16))).toBe(false);
            expect(rig.f.isHoldFor(pauseAt(rig, 20))).toBe(true);
            expect(rig.requestResync).not.toHaveBeenCalled();
        });

        it('forgets a pending fingerprint check, also after turning on again', () => {
            const rig = makeRig({ tick: 5 });
            rig.f.handleMessage(HOST, closed(12, [], 'fp_host'));
            expect(rig.f.getDiag().pendingFingerprintChecks).toBe(1);
            setEnabled(rig, false);
            setEnabled(rig, true);
            pauseAt(rig, 12, 'fp_local');
            rig.f.noteHeartbeatHostTick(4);
            expect(rig.requestResync).not.toHaveBeenCalled();
        });

        it('a batch queued during a preview is only remembered as closed', () => {
            const rig = makeRig();
            pauseAt(rig, 12);
            rig.s.preview = true;
            rig.f.handleMessage(HOST, closed(12, [row(OTHER, 12, 'u_other')], 'fp_host'));
            setEnabled(rig, false);
            rig.f.handleMessage(HOST, closed(16, [], 'fp_host'));
            expect(rig.f.getDiag()).toMatchObject({ queuedBatchClosed: 0, closedTicks: [12, 16] });
            rig.s.preview = false;
            rig.s.tick = 20; // committed in place past both
            rig.f.handlePreviewEnded();
            expect(rig.applyRows).not.toHaveBeenCalled();
            expect(rig.requestResync).not.toHaveBeenCalled();
        });

        it('a result that arrives before the resend is honoured: not_open_yet posts the row once', async () => {
            const rig = makeRig();
            const mine = row(ME, 12, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            setEnabled(rig, false);
            rig.f.handleMessage(HOST, result(mine, false, 'not_open_yet'));
            await flush();
            rig.clock.advance(MESH_ORDER_RESULT_TIMEOUT_MS * 2);
            expect(rig.postViaHttp).toHaveBeenCalledTimes(1);
        });

        it('off, on, off before the forced poll returns still posts an unconfirmed row exactly once', async () => {
            const rig = makeRig();
            rig.f.submit(row(ME, 12, 'u_me'), { skipLocalApply: false });
            setEnabled(rig, false);
            setEnabled(rig, true);
            setEnabled(rig, false);
            await flush();
            expect(rig.postViaHttp).toHaveBeenCalledTimes(1);
            expect(rig.f.getDiag().unconfirmedCount).toBe(0);
        });
    });

    describe('recovery', () => {
        it('reset clears unconfirmed rows, closed ticks, holds and a pending link-drop resend', async () => {
            const rig = makeRig();
            const p = pauseAt(rig, 12);
            const mine = row(ME, 14, 'u_me');
            rig.f.submit(mine, { skipLocalApply: false });
            rig.f.handleMessage(HOST, closed(10, [], null));
            expect(rig.f.isHoldFor(p)).toBe(true);
            rig.sequenced.value = false;
            rig.f.handleHostLinkChanged(false);
            rig.f.resetForRecovery();
            await flush();
            expect(rig.postViaHttp).not.toHaveBeenCalled();
            const diag = rig.f.getDiag();
            expect(diag.unconfirmedCount).toBe(0);
            expect(diag.closedTicks).toEqual([]);
            expect(diag.heldPlaneAtTick).toBeNull();
            rig.clock.advance(MESH_ORDER_RESULT_TIMEOUT_MS * 2);
            expect(rig.postViaHttp).not.toHaveBeenCalled();
            // Back to sequenced after recovery: the plane the engine reloaded at is not held.
            rig.sequenced.value = true;
            expect(rig.f.isHoldFor(p)).toBe(false);
            pauseAt(rig, 16);
            expect(rig.f.isHoldFor(plane(16))).toBe(true);
        });
    });
});
