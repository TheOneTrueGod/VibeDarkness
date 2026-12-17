/**
 * Admin commands over the mesh (Design D3 of `docs/plans/admin-join-in-progress.md`): `AdminCommandController` in
 * every role (host, non-host issuer, peer; admin-is-host), wired to each other directly. One case runs the host on a
 * real engine plane; the others use a fake session so planes, ticks and "row landed" can be set by hand. The last
 * block checks the `BattleSession` side: a non-host that skips a past-tick admin row reports it.
 */
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { buildTinyBattleEngine, placeTargetDummy, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import type { WaitingForOrders } from '../types';
import type { MinionBattlesApi } from '../../api/minionBattlesApi';
import type { PlayerState } from '../../../../types';
import { BattleSession } from '../BattleSession';
import { stubNetAdapter } from '../testNetAdapter';
import { buildAdminCommandOrder, type AdminCommand, type AdminCommandVerdict } from '../admin/adminCommandTypes';
import { validateAdminCommand } from '../admin/applyAdminCommand';
import { AdminCommandController, type AdminCommandControllerDeps, type AdminCommandRecordOutcome } from './AdminCommandController';
import {
    ADMIN_COMMAND_ISSUER_TIMEOUT_MS,
    ADMIN_COMMAND_NONHOST_HOLD_MS,
    ADMIN_COMMAND_RESEND_MS,
} from './constants';
import type { AdminCommandMessage, BattleSessionHandle } from './types';

const HOST = TINY_BATTLE_PLAYER_ID;
const ADMIN = 'admin_p';
const PEER = 'peer_p';

// ------------------------------------------------------------------ fake clock + timers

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

// ------------------------------------------------------------------ fake session

interface FakeState {
    tick: number;
    plane: WaitingForOrders | null;
    landed: Set<string>;
    verdict: AdminCommandVerdict;
    retry: ReturnType<typeof vi.fn>;
}

function fakeState(plane: WaitingForOrders | null = { waiters: [], atTick: 11, planeId: '11:1' }): FakeState {
    return { tick: plane ? plane.atTick - 1 : 5, plane, landed: new Set(), verdict: { ok: true }, retry: vi.fn() };
}

function fakeSession(s: FakeState): BattleSessionHandle {
    const handle: Partial<BattleSessionHandle> = {
        getEngineTick: () => s.tick,
        getWaitingForOrdersBatch: () => s.plane,
        getCanonicalOpenPlane: () => s.plane,
        isInteractiveTargetingPreviewActive: () => false,
        evaluateAdminCommand: () => s.verdict,
        hasAdminCommand: (id) => s.landed.has(id),
        retryParallelResume: () => s.retry(),
    };
    return handle as BattleSessionHandle;
}

const KILL: AdminCommand = { kind: 'killUnit', unitId: 'u1' };

interface Node {
    ctl: AdminCommandController;
    state: FakeState;
    sent: AdminCommandMessage[];
    resync: ReturnType<typeof vi.fn>;
}

interface Mesh {
    clock: FakeClock;
    host: Node;
    admin: Node;
    peer: Node;
    record: ReturnType<typeof vi.fn>;
    /** Drop messages to these player ids (simulates a lost hint). */
    deaf: Set<string>;
}

function makeMesh(opts: { record?: (req: { commandId: string; atTick: number }) => Promise<AdminCommandRecordOutcome> } = {}): Mesh {
    const clock = new FakeClock();
    const deaf = new Set<string>();
    const nodes: Record<string, Node> = {};
    const record = vi.fn(
        opts.record ??
            (async (req: { commandId: string; atTick: number }) => {
                nodes[HOST]!.state.landed.add(req.commandId); // the host applies its own row
                return { accepted: true, atTick: req.atTick };
            }),
    );
    const mk = (playerId: string, isHost: boolean): Node => {
        const state = fakeState();
        const sent: AdminCommandMessage[] = [];
        const resync = vi.fn();
        const deps: AdminCommandControllerDeps = {
            isHost,
            playerId,
            hostPlayerId: HOST,
            session: fakeSession(state),
            send: (m) => {
                sent.push(m);
                for (const [id, n] of Object.entries(nodes)) {
                    if (id !== playerId && !deaf.has(id)) n.ctl.handleMessage(playerId, m);
                }
            },
            isHostLinkUp: () => true,
            recordCommand: (req) => record(req),
            requestResync: resync,
            onChanged: () => {},
            now: clock.now,
            setTimer: clock.setTimer,
            clearTimer: clock.clearTimer,
        };
        return { ctl: new AdminCommandController(deps), state, sent, resync };
    };
    nodes[HOST] = mk(HOST, true);
    nodes[ADMIN] = mk(ADMIN, false);
    nodes[PEER] = mk(PEER, false);
    return { clock, host: nodes[HOST]!, admin: nodes[ADMIN]!, peer: nodes[PEER]!, record, deaf };
}

const results = (n: Node): AdminCommandMessage[] => n.sent.filter((m) => m.kind === 'admin-command-result');
const statusOf = (n: Node, id: string): string | undefined => n.ctl.getEntries().find((e) => e.commandId === id)?.status;

let warnSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    warnSpy.mockRestore();
});

// ------------------------------------------------------------------ host on a real engine plane

describe('AdminCommandController: host on a real engine plane', () => {
    it('request -> hold -> record -> row applied -> result -> hold released -> resume', async () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 12, cellSize: 40, localPlayerId: HOST });
        const p1 = spawnTinyPlayerUnit(engine, { playerId: HOST, ...engine.terrainManager!.grid.gridToWorld(1, 1), abilities: [] });
        const dummy = placeTargetDummy(engine, engine.terrainManager!.grid.gridToWorld(5, 5), 'dummy_a');
        dummy.hp = 5;
        engine.stepSimulationFixedTicks(1);
        const plane = engine.waitingForOrders!;
        expect(plane.waiters.map((w) => w.unitId)).toEqual([p1.id]);

        const sent: AdminCommandMessage[] = [];
        const retry = vi.fn(() => engine.tryResumeParallel());
        const session = {
            getEngineTick: () => engine.gameTick,
            getWaitingForOrdersBatch: () => engine.waitingForOrders,
            getCanonicalOpenPlane: () => engine.waitingForOrders,
            isInteractiveTargetingPreviewActive: () => false,
            evaluateAdminCommand: (p) => validateAdminCommand(engine, p),
            hasAdminCommand: (id) => engine.state.orderMgr.hasAdminCommand(id),
            retryParallelResume: retry,
        } as Partial<BattleSessionHandle> as BattleSessionHandle;
        const record = vi.fn(async (req: { commandId: string; issuerPlayerId: string; atTick: number; command: AdminCommand }) => {
            engine.state.orderMgr.queueOrder(req.atTick, buildAdminCommandOrder(req));
            return { accepted: true, atTick: req.atTick };
        });
        const host = new AdminCommandController({
            isHost: true,
            playerId: HOST,
            hostPlayerId: HOST,
            session,
            send: (m) => sent.push(m),
            isHostLinkUp: () => true,
            recordCommand: record,
            requestResync: vi.fn(),
            onChanged: () => {},
        });
        engine.setParallelResumeHold((p) => host.isHoldFor(p));

        host.handleMessage(ADMIN, { kind: 'admin-command-request', commandId: 'c_heal', command: { kind: 'healUnit', unitId: dummy.id } });
        expect(host.isHoldFor(plane)).toBe(true); // held synchronously
        engine.state.orderMgr.applyOrder({ unitId: p1.id, abilityId: 'wait', targets: [], endTurn: true });
        expect(engine.waitingForOrders).not.toBeNull(); // every waiter answered, but the command holds the plane

        await flush();
        expect(record).toHaveBeenCalledTimes(1);
        expect(record.mock.calls[0]![0]).toMatchObject({ commandId: 'c_heal', issuerPlayerId: ADMIN, atTick: plane.atTick });
        expect(sent).toContainEqual({ kind: 'admin-command-result', commandId: 'c_heal', accepted: true, atTick: plane.atTick });
        expect(retry).toHaveBeenCalled();
        expect(host.isHoldFor(plane)).toBe(false);
        expect(engine.waitingForOrders).toBeNull(); // released and resumed

        engine.stepSimulationFixedTicks(1);
        expect(dummy.hp).toBeGreaterThan(5); // healed at the plane tick, before unit orders
    });
});

// ------------------------------------------------------------------ mesh roles

describe('AdminCommandController: host', () => {
    it('with no plane open: waits, holds the next plane and records on it', async () => {
        const m = makeMesh();
        m.host.state.plane = null;
        const id = m.admin.ctl.issue(KILL)!;
        await flush();
        expect(m.record).not.toHaveBeenCalled();
        const next: WaitingForOrders = { waiters: [], atTick: 40, planeId: '40:2' };
        expect(m.host.ctl.isHoldFor(next)).toBe(true);
        m.host.state.plane = next;
        m.host.ctl.handlePlaneOpened(next);
        await flush();
        expect(m.record).toHaveBeenCalledWith(expect.objectContaining({ commandId: id, atTick: 40 }));
        expect(m.host.ctl.isHoldFor(next)).toBe(false);
        expect(statusOf(m.admin, id)).toBe('scheduled');
    });

    it('a plane that opened without onWaitingForOrders is picked up by the hold check (kick)', async () => {
        const m = makeMesh();
        m.host.state.plane = null;
        m.admin.ctl.issue(KILL);
        await flush();
        const next: WaitingForOrders = { waiters: [], atTick: 40, planeId: '40:2' };
        m.host.state.plane = next;
        expect(m.host.ctl.isHoldFor(next)).toBe(true);
        await flush();
        expect(m.record).toHaveBeenCalledTimes(1);
    });

    it('admin is the host: a local issue broadcasts the request (peers hold) and records with no mesh hop', async () => {
        const m = makeMesh();
        const id = m.host.ctl.issue(KILL)!;
        expect(m.host.sent[0]).toMatchObject({ kind: 'admin-command-request', commandId: id });
        expect(m.peer.ctl.isHoldFor(m.peer.state.plane!)).toBe(true);
        await flush();
        expect(m.record).toHaveBeenCalledWith(expect.objectContaining({ commandId: id, issuerPlayerId: HOST }));
        expect(statusOf(m.host, id)).toBe('scheduled');
        expect(statusOf(m.peer, id)).toBe('scheduled');
    });

    it('rejects an invalid command without recording', async () => {
        const m = makeMesh();
        m.host.state.verdict = { ok: false, reason: 'unit_not_alive' };
        const id = m.admin.ctl.issue(KILL)!;
        await flush();
        expect(m.record).not.toHaveBeenCalled();
        expect(results(m.host)).toEqual([
            { kind: 'admin-command-result', commandId: id, accepted: false, atTick: null, reason: 'unit_not_alive' },
        ]);
        const entry = m.admin.ctl.getEntries().find((e) => e.commandId === id)!;
        expect(entry.status).toBe('rejected');
        expect(entry.reason).toBe('unit_not_alive');
        expect(m.host.ctl.isHoldFor(m.host.state.plane!)).toBe(false);
    });

    it('a record failure (or a throw) is a rejection', async () => {
        const m = makeMesh({ record: async () => ({ accepted: false, atTick: null, reason: 'tick_in_past' }) });
        const id = m.admin.ctl.issue(KILL)!;
        await flush();
        expect(statusOf(m.admin, id)).toBe('rejected');
        expect(m.admin.ctl.getEntries()[0]!.reason).toBe('tick_in_past');

        const t = makeMesh({ record: async () => { throw new Error('net'); } });
        const id2 = t.admin.ctl.issue(KILL)!;
        await flush();
        expect(statusOf(t.admin, id2)).toBe('rejected');
        expect(t.admin.ctl.getEntries()[0]!.reason).toBe('record_failed');
        expect(t.host.ctl.isHoldFor(t.host.state.plane!)).toBe(false);
    });

    it('a duplicate request after the result re-broadcasts it and does not record again', async () => {
        const m = makeMesh();
        const id = m.admin.ctl.issue(KILL)!;
        await flush();
        expect(results(m.host)).toHaveLength(1);
        m.host.ctl.handleMessage(ADMIN, { kind: 'admin-command-request', commandId: id, command: KILL });
        await flush();
        expect(m.record).toHaveBeenCalledTimes(1);
        expect(results(m.host)).toHaveLength(2);
        expect(results(m.host)[1]).toEqual(results(m.host)[0]);
    });

    it('uses the atTick the server already recorded (host refreshed mid-flow)', async () => {
        const m = makeMesh({ record: async () => ({ accepted: true, atTick: 7 }) });
        const id = m.admin.ctl.issue(KILL)!;
        await flush();
        expect(m.admin.ctl.getEntries().find((e) => e.commandId === id)!.atTick).toBe(7);
    });
});

describe('AdminCommandController: non-host', () => {
    it('holds every plane while a request is unanswered and releases at the hold timeout', () => {
        const m = makeMesh();
        const plane = m.peer.state.plane!;
        m.peer.ctl.handleMessage(ADMIN, { kind: 'admin-command-request', commandId: 'c1', command: KILL });
        expect(m.peer.ctl.isHoldFor(plane)).toBe(true);
        expect(m.peer.ctl.isHoldFor({ ...plane, atTick: 99 })).toBe(true);
        m.clock.advance(ADMIN_COMMAND_NONHOST_HOLD_MS - 1);
        expect(m.peer.ctl.isHoldFor(plane)).toBe(true);
        expect(m.peer.state.retry).not.toHaveBeenCalled();
        m.clock.advance(1);
        expect(m.peer.ctl.isHoldFor(plane)).toBe(false);
        expect(m.peer.state.retry).toHaveBeenCalled();
    });

    it('holds the accepted plane until the row is in the engine; other planes run', () => {
        const m = makeMesh();
        const plane = m.peer.state.plane!;
        m.peer.ctl.handleMessage(ADMIN, { kind: 'admin-command-request', commandId: 'c1', command: KILL });
        m.peer.ctl.handleMessage(HOST, { kind: 'admin-command-result', commandId: 'c1', accepted: true, atTick: plane.atTick });
        expect(m.peer.ctl.isHoldFor({ ...plane, atTick: plane.atTick + 30 })).toBe(false);
        expect(m.peer.ctl.isHoldFor(plane)).toBe(true);
        m.peer.state.landed.add('c1'); // poll -> applyRemoteOrders queued the row
        expect(m.peer.ctl.isHoldFor(plane)).toBe(false);
        m.peer.ctl.handlePlaneClosed(plane.planeId!);
        expect(statusOf(m.peer, 'c1')).toBe('applied');
    });

    it('a rejected result releases the request hold at once', () => {
        const m = makeMesh();
        const plane = m.peer.state.plane!;
        m.peer.ctl.handleMessage(ADMIN, { kind: 'admin-command-request', commandId: 'c1', command: KILL });
        m.peer.ctl.handleMessage(HOST, { kind: 'admin-command-result', commandId: 'c1', accepted: false, atTick: null, reason: 'x' });
        expect(m.peer.ctl.isHoldFor(plane)).toBe(false);
        expect(m.peer.state.retry).toHaveBeenCalled();
    });

    it('ignores results that do not come from the host', () => {
        const m = makeMesh();
        m.peer.ctl.handleMessage(ADMIN, { kind: 'admin-command-request', commandId: 'c1', command: KILL });
        m.peer.ctl.handleMessage(ADMIN, { kind: 'admin-command-result', commandId: 'c1', accepted: true, atTick: 11 });
        expect(statusOf(m.peer, 'c1')).toBe('pending');
    });

    it('played ahead of an accepted plane without the row -> resync', () => {
        const m = makeMesh();
        m.peer.state.plane = null;
        m.peer.state.tick = 50;
        m.peer.ctl.handleMessage(HOST, { kind: 'admin-command-result', commandId: 'c1', accepted: true, atTick: 11 });
        expect(m.peer.resync).toHaveBeenCalledWith('admin-command-played-ahead');
    });

    it('not yet at the accepted plane, or paused on it -> no resync', () => {
        const m = makeMesh();
        m.peer.ctl.handleMessage(HOST, { kind: 'admin-command-result', commandId: 'c1', accepted: true, atTick: 11 });
        m.peer.state.plane = null;
        m.peer.state.tick = 3;
        m.peer.ctl.handleMessage(HOST, { kind: 'admin-command-result', commandId: 'c2', accepted: true, atTick: 11 });
        expect(m.peer.resync).not.toHaveBeenCalled();
    });

    it('skipped past-tick admin rows -> resync', () => {
        const m = makeMesh();
        m.peer.ctl.handleSkippedPastAdminCommands([]);
        expect(m.peer.resync).not.toHaveBeenCalled();
        m.peer.ctl.handleSkippedPastAdminCommands(['c9']);
        expect(m.peer.resync).toHaveBeenCalledWith('admin-command-played-ahead');
    });
});

describe('AdminCommandController: issuer', () => {
    it('re-sends every beat while pending and gives up (failed) after the timeout', () => {
        const m = makeMesh();
        m.deaf.add(HOST); // the host never hears it
        const id = m.admin.ctl.issue(KILL)!;
        expect(m.admin.sent).toHaveLength(1);
        m.clock.advance(ADMIN_COMMAND_RESEND_MS);
        expect(m.admin.sent).toHaveLength(2);
        m.clock.advance(ADMIN_COMMAND_RESEND_MS * 3);
        expect(m.admin.sent).toHaveLength(5);
        // Its own engine holds planes while it waits (each re-send refreshes the window).
        expect(m.admin.ctl.isHoldFor(m.admin.state.plane!)).toBe(true);
        m.clock.advance(ADMIN_COMMAND_ISSUER_TIMEOUT_MS);
        expect(statusOf(m.admin, id)).toBe('failed');
        const sentAtFail = m.admin.sent.length;
        m.clock.advance(ADMIN_COMMAND_RESEND_MS * 3);
        expect(m.admin.sent).toHaveLength(sentAtFail); // stopped
        expect(m.admin.ctl.isHoldFor(m.admin.state.plane!)).toBe(false);
    });

    it('a host that missed the first request schedules the re-sent one', async () => {
        const m = makeMesh();
        m.deaf.add(HOST);
        const id = m.admin.ctl.issue(KILL)!;
        m.deaf.delete(HOST);
        m.clock.advance(ADMIN_COMMAND_RESEND_MS);
        await flush();
        expect(m.record).toHaveBeenCalledTimes(1);
        expect(statusOf(m.admin, id)).toBe('scheduled');
        const sent = m.admin.sent.length;
        m.clock.advance(ADMIN_COMMAND_RESEND_MS * 2);
        expect(m.admin.sent).toHaveLength(sent); // no more re-sends once answered
    });

    it('becomes applied once the row lands and its plane closes', async () => {
        const m = makeMesh();
        const id = m.admin.ctl.issue(KILL)!;
        await flush();
        expect(statusOf(m.admin, id)).toBe('scheduled');
        m.admin.state.landed.add(id);
        m.admin.ctl.handlePlaneClosed(m.admin.state.plane!.planeId!);
        expect(statusOf(m.admin, id)).toBe('applied');
    });

    it('refuses to issue when the host link is down (or there is no mesh)', () => {
        const send = vi.fn();
        const base: AdminCommandControllerDeps = {
            isHost: false,
            playerId: ADMIN,
            hostPlayerId: HOST,
            session: fakeSession(fakeState()),
            send,
            isHostLinkUp: () => false,
            recordCommand: async () => ({ accepted: true, atTick: 1 }),
            requestResync: () => {},
            onChanged: () => {},
        };
        const ctl = new AdminCommandController(base);
        expect(ctl.canIssue()).toBe(false);
        expect(ctl.issue(KILL)).toBeNull();
        expect(send).not.toHaveBeenCalled();
        const noMesh = new AdminCommandController({ ...base, send: null, isHostLinkUp: () => true });
        expect(noMesh.issue(KILL)).toBeNull();
        ctl.dispose();
        noMesh.dispose();
    });

    it('refuses a malformed command', () => {
        const m = makeMesh();
        expect(m.admin.ctl.issue({ kind: 'killUnit', unitId: '' } as AdminCommand)).toBeNull();
        expect(m.admin.sent).toHaveLength(0);
    });
});

// ------------------------------------------------------------------ BattleSession side

describe('BattleSession: past-tick admin rows on a non-host', () => {
    const FIXED_DT = 1 / 60;
    beforeAll(() => {
        if (globalThis.requestAnimationFrame === undefined) {
            vi.stubGlobal(
                'requestAnimationFrame',
                (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0) as unknown as number,
            );
            vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>));
        }
    });
    afterAll(() => {
        vi.unstubAllGlobals();
    });

    async function mountNonHost(): Promise<{ session: BattleSession; engine: GameEngine }> {
        const session = new BattleSession({
            api: { setCurrentPlayerId: vi.fn(), sendMessage: vi.fn().mockResolvedValue({ messageId: 1 }) } as unknown as MinionBattlesApi,
            missionId: 'dark_awakening',
            playerId: 'p2',
            isHost: false,
        });
        const players: Record<string, PlayerState> = {
            p1: { id: 'p1', name: 'P1', color: '#fff' },
            p2: { id: 'p2', name: 'P2', color: '#000' },
        };
        await session.load({ players, characterSelections: { p1: 'warrior', p2: 'ranger' }, battleSeed: 1 });
        const engine = session.getEngine()!;
        engine.stop();
        for (let i = 0; i < 400 && !engine.waitingForOrders; i++) {
            (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        }
        expect(engine.waitingForOrders).not.toBeNull();
        return { session, engine };
    }

    it('reports a skipped past-tick admin row to the net adapter, queues a current one', async () => {
        const { session, engine } = await mountNonHost();
        const skipped = vi.fn();
        session.setNetAdapter(stubNetAdapter({ handleSkippedPastAdminCommands: skipped, isAdminCommandHoldFor: () => false }));
        const plane = engine.waitingForOrders!;
        const kill = (commandId: string) =>
            buildAdminCommandOrder({ commandId, issuerPlayerId: 'p2', command: { kind: 'killUnit', unitId: 'nope' } });

        const past = session.applyRemoteOrders([{ atTick: engine.gameTick - 1, order: kill('c_past'), idHash: 'h_past' }]);
        expect(past.skippedPastAdminCommandIds).toEqual(['c_past']);
        expect(skipped).toHaveBeenCalledWith(['c_past']);
        expect(session.hasAdminCommand('c_past')).toBe(false);

        const now = session.applyRemoteOrders([{ atTick: plane.atTick, order: kill('c_now'), idHash: 'h_now' }]);
        expect(now.skippedPastAdminCommandIds).toBeUndefined();
        expect(session.hasAdminCommand('c_now')).toBe(true);
        expect(session.getCanonicalOpenPlane()).toBe(engine.waitingForOrders);
        expect(session.evaluateAdminCommand({ commandId: 'c_x', issuerPlayerId: 'p2', command: { kind: 'killUnit', unitId: 'nope' } }).ok).toBe(false);
        session.destroy();
    });
});
