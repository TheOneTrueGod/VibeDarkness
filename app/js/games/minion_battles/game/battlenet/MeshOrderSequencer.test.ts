/**
 * Mesh orders, host side: `MeshOrderSequencer` (validate, apply, persist, ack, batch-closed broadcast) and its
 * `MeshBatchLedger` (one row per player/unit/tick, finalized beats draft, close + cap). Fake session in the style of
 * `AdminCommandController.test.ts`.
 */
import { describe, expect, it, vi } from 'vitest';
import type { BattleOrder, WaitingForOrders } from '../types';
import { hashOrderId } from './helpers/orderHashing';
import { MeshBatchLedger } from './meshBatchLedger';
import { MeshOrderSequencer, type MeshOrderSequencerDeps } from './MeshOrderSequencer';
import type { BattleOrderMeshMessage, BattleSessionHandle, MeshOrderRow } from './types';

const HOST = 'host_p';
const JOINER = 'joiner_p';
const OTHER = 'other_p';

// ------------------------------------------------------------------ fakes

interface FakeState {
    /** The engine's plane (the preview's own plane while previewing). */
    enginePlane: WaitingForOrders | null;
    /** The canonical plane (the ITS mark's plane while previewing); null = same as `enginePlane`. */
    canonicalPlane: WaitingForOrders | null;
    previewActive: boolean;
    fingerprints: Map<number, string>;
}

function plane(atTick: number, waiters: Array<[unitId: string, ownerId: string]>): WaitingForOrders {
    return { atTick, planeId: `${atTick}:1`, waiters: waiters.map(([unitId, ownerId]) => ({ unitId, ownerId })) };
}

const PLANE_11 = plane(11, [
    ['h1', HOST],
    ['j1', JOINER],
    ['o1', OTHER],
]);

function fakeSession(s: FakeState): BattleSessionHandle {
    const handle: Partial<BattleSessionHandle> = {
        getEngineTick: () => (s.enginePlane ? s.enginePlane.atTick - 1 : 0),
        getWaitingForOrdersBatch: () => s.enginePlane,
        getCanonicalOpenPlane: () => (s.previewActive ? s.canonicalPlane : s.enginePlane),
        isInteractiveTargetingPreviewActive: () => s.previewActive,
        getFingerprintRange: (from: number, to: number) => {
            const out: Array<{ tick: number; fp: string; paused: boolean }> = [];
            for (let t = from; t <= to; t++) {
                const fp = s.fingerprints.get(t);
                if (fp !== undefined) out.push({ tick: t, fp, paused: true });
            }
            return out;
        },
    };
    return handle as BattleSessionHandle;
}

interface Rig {
    seq: MeshOrderSequencer;
    state: FakeState;
    sent: BattleOrderMeshMessage[];
    applied: MeshOrderRow[];
    persisted: MeshOrderRow[];
    appliedHashes: Set<string>;
    deps: MeshOrderSequencerDeps;
}

function makeRig(opts: { plane?: WaitingForOrders | null; noSend?: boolean; onApply?: (row: MeshOrderRow) => void } = {}): Rig {
    const state: FakeState = {
        enginePlane: opts.plane === undefined ? PLANE_11 : opts.plane,
        canonicalPlane: null,
        previewActive: false,
        fingerprints: new Map([
            [9, 'fp9'],
            [10, 'fp10'],
            [11, 'fp11'],
        ]),
    };
    const sent: BattleOrderMeshMessage[] = [];
    const applied: MeshOrderRow[] = [];
    const persisted: MeshOrderRow[] = [];
    const appliedHashes = new Set<string>();
    const rig = { state, sent, applied, persisted, appliedHashes } as Rig;
    const deps: MeshOrderSequencerDeps = {
        playerId: HOST,
        session: fakeSession(state),
        send: opts.noSend ? null : (m) => sent.push(m),
        isAlreadyApplied: (idHash) => appliedHashes.has(idHash),
        applyRow: (row) => {
            // Mirrors the BattleNet funnel: apply, mark applied, note in the ledger.
            applied.push(row);
            appliedHashes.add(row.idHash);
            rig.seq.noteRow(row);
            opts.onApply?.(row);
        },
        persistRelayedRow: (row) => persisted.push(row),
    };
    rig.deps = deps;
    rig.seq = new MeshOrderSequencer(deps);
    return rig;
}

function order(unitId: string, abilityId = 'move', extra: Partial<BattleOrder> = {}): BattleOrder {
    return { unitId, abilityId, targets: [], ...extra };
}

function orderMsg(
    from: string,
    atTick: number,
    o: BattleOrder,
    finalized = true,
): Extract<BattleOrderMeshMessage, { kind: 'battle-order' }> {
    return { kind: 'battle-order', atTick, idHash: hashOrderId(from, atTick, o), order: o, finalized };
}

function row(playerId: string, atTick: number, o: BattleOrder, finalized = true): MeshOrderRow {
    return { atTick, playerId, idHash: hashOrderId(playerId, atTick, o), order: o, finalized };
}

const results = (sent: BattleOrderMeshMessage[]) =>
    sent.filter((m): m is Extract<BattleOrderMeshMessage, { kind: 'battle-order-result' }> => m.kind === 'battle-order-result');
const closes = (sent: BattleOrderMeshMessage[]) =>
    sent.filter((m): m is Extract<BattleOrderMeshMessage, { kind: 'battle-batch-closed' }> => m.kind === 'battle-batch-closed');

// ------------------------------------------------------------------ sequencer

describe('MeshOrderSequencer: battle-order', () => {
    it('applies, persists with the sender id and acks an accepted order', () => {
        const rig = makeRig();
        const msg = orderMsg(JOINER, 11, order('j1', 'attack', { endTurn: true }));
        rig.seq.handleMessage(JOINER, msg);

        expect(rig.applied).toHaveLength(1);
        expect(rig.applied[0]).toEqual({ atTick: 11, playerId: JOINER, idHash: msg.idHash, order: msg.order, finalized: true });
        expect(rig.persisted).toEqual([rig.applied[0]]);
        expect(results(rig.sent)).toEqual([{ kind: 'battle-order-result', idHash: msg.idHash, atTick: 11, accepted: true }]);
    });

    it('persists before applying and acks before applying', () => {
        const calls: string[] = [];
        const rig = makeRig();
        rig.deps.persistRelayedRow = () => calls.push('persist');
        rig.deps.send = (m) => calls.push(m.kind);
        rig.deps.applyRow = () => calls.push('apply');
        rig.seq.handleMessage(JOINER, orderMsg(JOINER, 11, order('j1')));
        expect(calls).toEqual(['persist', 'battle-order-result', 'apply']);
    });

    it('acks a duplicate again without a second apply or persist', () => {
        const rig = makeRig();
        const msg = orderMsg(JOINER, 11, order('j1'));
        rig.seq.handleMessage(JOINER, msg);
        rig.seq.handleMessage(JOINER, msg);

        expect(rig.applied).toHaveLength(1);
        expect(rig.persisted).toHaveLength(1);
        const r = results(rig.sent);
        expect(r).toHaveLength(2);
        expect(r.every((m) => m.accepted && m.idHash === msg.idHash)).toBe(true);
    });

    it('acks a row the host already applied by another path (HTTP) without applying it', () => {
        const rig = makeRig();
        const msg = orderMsg(JOINER, 11, order('j1'));
        rig.appliedHashes.add(msg.idHash);
        rig.seq.handleMessage(JOINER, msg);
        expect(rig.applied).toHaveLength(0);
        expect(rig.persisted).toHaveLength(0);
        expect(results(rig.sent)).toEqual([{ kind: 'battle-order-result', idHash: msg.idHash, atTick: 11, accepted: true }]);
    });

    it('acks a duplicate after its batch closed (already applied)', () => {
        const rig = makeRig();
        const msg = orderMsg(JOINER, 11, order('j1'));
        rig.seq.handleMessage(JOINER, msg);
        rig.seq.handleBatchResolved(11);
        rig.state.enginePlane = plane(20, [['j1', JOINER]]);
        rig.seq.handleMessage(JOINER, msg);
        expect(rig.applied).toHaveLength(1);
        expect(results(rig.sent).map((m) => m.accepted)).toEqual([true, true]);
    });

    it('ignores its own messages and non-order kinds', () => {
        const rig = makeRig();
        rig.seq.handleMessage(HOST, orderMsg(HOST, 11, order('h1')));
        rig.seq.handleMessage(JOINER, { kind: 'battle-order-result', idHash: 'x', atTick: 11, accepted: true });
        rig.seq.handleMessage(JOINER, { kind: 'battle-batch-closed', atTick: 11, rows: [], fingerprintTick: 10, fingerprint: null });
        expect(rig.sent).toHaveLength(0);
        expect(rig.applied).toHaveLength(0);
    });

    describe('rejections (nothing applied or persisted)', () => {
        const expectReject = (rig: Rig, msg: Extract<BattleOrderMeshMessage, { kind: 'battle-order' }>, reason: string) => {
            expect(results(rig.sent)).toEqual([
                { kind: 'battle-order-result', idHash: msg.idHash, atTick: msg.atTick, accepted: false, reason },
            ]);
            expect(rig.applied).toHaveLength(0);
            expect(rig.persisted).toHaveLength(0);
        };

        it('bad_id_hash: the idHash does not match the sending peer', () => {
            const rig = makeRig();
            const msg = orderMsg(OTHER, 11, order('j1')); // hashed as OTHER, sent by JOINER
            rig.seq.handleMessage(JOINER, msg);
            expectReject(rig, msg, 'bad_id_hash');
        });

        it('bad_id_hash: tampered tick', () => {
            const rig = makeRig();
            const msg = { ...orderMsg(JOINER, 11, order('j1')), atTick: 12 };
            rig.seq.handleMessage(JOINER, msg);
            expectReject(rig, msg, 'bad_id_hash');
        });

        it('not_open_yet: no plane open', () => {
            const rig = makeRig({ plane: null });
            const msg = orderMsg(JOINER, 11, order('j1'));
            rig.seq.handleMessage(JOINER, msg);
            expectReject(rig, msg, 'not_open_yet');
        });

        it('not_open_yet: the order is for a later plane', () => {
            const rig = makeRig();
            const msg = orderMsg(JOINER, 15, order('j1'));
            rig.seq.handleMessage(JOINER, msg);
            expectReject(rig, msg, 'not_open_yet');
        });

        it('tick_in_past: the order is for an earlier plane', () => {
            const rig = makeRig();
            const msg = orderMsg(JOINER, 8, order('j1'));
            rig.seq.handleMessage(JOINER, msg);
            expectReject(rig, msg, 'tick_in_past');
        });

        it('not_waiter: the unit is not waiting at this plane', () => {
            const rig = makeRig();
            const msg = orderMsg(JOINER, 11, order('nobody'));
            rig.seq.handleMessage(JOINER, msg);
            expectReject(rig, msg, 'not_waiter');
        });

        it('not_unit_owner: the unit is a waiter owned by someone else', () => {
            const rig = makeRig();
            const msg = orderMsg(JOINER, 11, order('o1'));
            rig.seq.handleMessage(JOINER, msg);
            expectReject(rig, msg, 'not_unit_owner');
        });
    });

    it('judges against the canonical (mark) plane while the host previews ahead', () => {
        const rig = makeRig();
        rig.state.previewActive = true;
        rig.state.canonicalPlane = PLANE_11;
        rig.state.enginePlane = plane(20, [['j1', JOINER]]); // the preview's own plane

        const now = orderMsg(JOINER, 11, order('j1'));
        rig.seq.handleMessage(JOINER, now);
        const ahead = orderMsg(JOINER, 20, order('j1', 'dash'));
        rig.seq.handleMessage(JOINER, ahead);

        expect(results(rig.sent)).toEqual([
            { kind: 'battle-order-result', idHash: now.idHash, atTick: 11, accepted: true },
            { kind: 'battle-order-result', idHash: ahead.idHash, atTick: 20, accepted: false, reason: 'not_open_yet' },
        ]);
        expect(rig.applied.map((r) => r.idHash)).toEqual([now.idHash]);
    });
});

describe('MeshOrderSequencer: batch closed', () => {
    it("carries the host's own row, a relayed row, a claim row and the fingerprint at atTick - 1, exactly once", () => {
        const rig = makeRig();
        const own = row(HOST, 11, order('h1', 'attack', { endTurn: true }));
        rig.seq.noteRow(own);
        const relayed = orderMsg(JOINER, 11, order('j1', 'move', { endTurn: true }));
        rig.seq.handleMessage(JOINER, relayed);
        const claim = row(OTHER, 11, order('o1', 'reaction-claim'));
        rig.seq.noteRow(claim);
        const later = row(HOST, 12, order('h1', 'move'));
        rig.seq.noteRow(later);

        rig.seq.handleBatchResolved(11);
        rig.seq.handleBatchResolved(11); // merge retries after append acks: no second broadcast

        const c = closes(rig.sent);
        expect(c).toHaveLength(1);
        expect(c[0]!.atTick).toBe(11);
        expect(c[0]!.fingerprintTick).toBe(10);
        expect(c[0]!.fingerprint).toBe('fp10');
        // Ordered by playerId, then unitId.
        expect(c[0]!.rows.map((r) => [r.playerId, r.order.unitId])).toEqual([
            [HOST, 'h1'],
            [JOINER, 'j1'],
            [OTHER, 'o1'],
        ]);
        expect(c[0]!.rows.find((r) => r.playerId === JOINER)!.idHash).toBe(relayed.idHash);

        // The next tick's rows survive the close; older/equal ticks are gone.
        rig.seq.handleBatchResolved(12);
        expect(closes(rig.sent)[1]!.rows.map((r) => r.idHash)).toEqual([later.idHash]);
    });

    it('includes the accepted row when applying it resolves the batch synchronously', () => {
        let rig: Rig | null = null;
        rig = makeRig({ onApply: (r) => rig!.seq.handleBatchResolved(r.atTick) });
        const msg = orderMsg(JOINER, 11, order('j1'));
        rig.seq.handleMessage(JOINER, msg);
        const c = closes(rig.sent);
        expect(c).toHaveLength(1);
        expect(c[0]!.rows.map((r) => r.idHash)).toEqual([msg.idHash]);
        // The ack goes out before the close.
        expect(rig.sent.map((m) => m.kind)).toEqual(['battle-order-result', 'battle-batch-closed']);
    });

    it('a null fingerprint when the ring has no row at atTick - 1', () => {
        const rig = makeRig();
        rig.state.fingerprints.clear();
        rig.seq.handleBatchResolved(11);
        expect(closes(rig.sent)[0]!.fingerprint).toBeNull();
    });

    it('ignores rows noted after their batch closed, and older closes', () => {
        const log = vi.fn();
        const rig = makeRig();
        rig.deps.log = log;
        rig.seq.handleBatchResolved(11);
        rig.seq.noteRow(row(HOST, 11, order('h1')));
        expect(log).toHaveBeenCalledWith('diag: mesh ledger row after its batch closed', expect.objectContaining({ atTick: 11 }));
        rig.seq.handleBatchResolved(10);
        expect(closes(rig.sent).map((m) => m.atTick)).toEqual([11]);
    });

    it('draft then final keeps the final', () => {
        const rig = makeRig();
        const draft = orderMsg(JOINER, 11, order('j1', 'move'), false);
        const final = orderMsg(JOINER, 11, order('j1', 'attack', { endTurn: true }), true);
        rig.seq.handleMessage(JOINER, draft);
        rig.seq.handleMessage(JOINER, final);
        rig.seq.handleBatchResolved(11);
        expect(closes(rig.sent)[0]!.rows.map((r) => r.idHash)).toEqual([final.idHash]);
    });

    it('final then draft keeps the final', () => {
        const rig = makeRig();
        const final = orderMsg(JOINER, 11, order('j1', 'attack', { endTurn: true }), true);
        const draft = orderMsg(JOINER, 11, order('j1', 'move'), false);
        rig.seq.handleMessage(JOINER, final);
        rig.seq.handleMessage(JOINER, draft);
        rig.seq.handleBatchResolved(11);
        const rows = closes(rig.sent)[0]!.rows;
        expect(rows).toHaveLength(1);
        expect(rows[0]!.idHash).toBe(final.idHash);
        expect(rows[0]!.finalized).toBe(true);
    });

    it('with no mesh sender nothing is broadcast but the ledger still works', () => {
        const rig = makeRig({ noSend: true });
        rig.seq.noteRow(row(HOST, 11, order('h1')));
        expect(() => rig.seq.handleBatchResolved(11)).not.toThrow();
        expect(rig.seq.getDiag()).toEqual({ openTicks: [], closedThroughTick: 11 });
    });

    it('resetForRecovery forgets the ledger and the closed watermark', () => {
        const rig = makeRig();
        rig.seq.noteRow(row(HOST, 11, order('h1')));
        rig.seq.handleBatchResolved(11);
        rig.seq.noteRow(row(HOST, 12, order('h1')));
        rig.seq.resetForRecovery();
        expect(rig.seq.getDiag()).toEqual({ openTicks: [], closedThroughTick: null });
        const again = row(HOST, 11, order('h1', 'dash'));
        rig.seq.noteRow(again);
        rig.seq.handleBatchResolved(11);
        expect(closes(rig.sent).map((m) => m.rows.map((r) => r.idHash))).toEqual([
            [hashOrderId(HOST, 11, order('h1'))],
            [again.idHash],
        ]);
    });
});

// ------------------------------------------------------------------ ledger

describe('MeshBatchLedger', () => {
    it('one row per (playerId, unitId, atTick); a later row replaces an earlier one', () => {
        const ledger = new MeshBatchLedger();
        const a = row(HOST, 11, order('h1', 'move'));
        const b = row(HOST, 11, order('h1', 'dash'));
        const otherPlayerSameUnit = row(JOINER, 11, order('h1', 'move'));
        expect(ledger.record(a)).toBe('recorded');
        expect(ledger.record(b)).toBe('recorded');
        expect(ledger.record(otherPlayerSameUnit)).toBe('recorded');
        expect(ledger.record(b)).toBe('duplicate');
        expect(ledger.rowsFor(11).map((r) => r.idHash)).toEqual([b.idHash, otherPlayerSameUnit.idHash]);
        // A superseded row is still known (late duplicate of a replaced draft).
        expect(ledger.has(a.idHash)).toBe(true);
    });

    it('a finalized row is never replaced by a draft', () => {
        const ledger = new MeshBatchLedger();
        const final = row(HOST, 11, order('h1', 'attack'), true);
        const draft = row(HOST, 11, order('h1', 'move'), false);
        ledger.record(final);
        expect(ledger.record(draft)).toBe('kept-finalized');
        expect(ledger.rowsFor(11)).toEqual([final]);
        expect(ledger.has(draft.idHash)).toBe(true);
    });

    it('admin rows are ordinary rows', () => {
        const ledger = new MeshBatchLedger();
        const admin = row(HOST, 11, order('admin:cmd1', 'admin'));
        ledger.record(admin);
        expect(ledger.rowsFor(11)).toEqual([admin]);
    });

    it('close drops the tick and everything older; later rows for those ticks are ignored', () => {
        const ledger = new MeshBatchLedger();
        const r9 = row(HOST, 9, order('h1'));
        const r11 = row(HOST, 11, order('h1'));
        const r12 = row(HOST, 12, order('h1'));
        [r9, r11, r12].forEach((r) => ledger.record(r));
        ledger.close(11);
        expect(ledger.has(r9.idHash)).toBe(false);
        expect(ledger.has(r11.idHash)).toBe(false);
        expect(ledger.has(r12.idHash)).toBe(true);
        expect(ledger.record(row(JOINER, 10, order('j1')))).toBe('tick-closed');
        expect(ledger.getOpenTicks()).toEqual([{ atTick: 12, rows: 1 }]);
        expect(ledger.getClosedThroughTick()).toBe(11);
    });

    it('caps open ticks, dropping the oldest', () => {
        const evicted: number[] = [];
        const ledger = new MeshBatchLedger({ maxTicks: 3, onEvictTick: (t) => evicted.push(t) });
        for (const t of [5, 6, 7, 8]) ledger.record(row(HOST, t, order('h1')));
        expect(ledger.getOpenTicks().map((e) => e.atTick)).toEqual([6, 7, 8]);
        expect(evicted).toEqual([5]);
        expect(ledger.has(hashOrderId(HOST, 5, order('h1')))).toBe(false);
        // A new tick older than every open tick while full is dropped at once.
        expect(ledger.record(row(HOST, 4, order('h1')))).toBe('evicted');
        expect(ledger.getOpenTicks().map((e) => e.atTick)).toEqual([6, 7, 8]);
    });
});
