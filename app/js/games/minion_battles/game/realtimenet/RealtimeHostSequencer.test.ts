import { describe, expect, it } from 'vitest';
import type { AdminCommandPayload } from '../admin/adminCommandTypes';
import {
    REALTIME_BUNDLE_TICKS,
    REALTIME_MAX_INPUTS_PER_SECOND,
    REALTIME_MAX_LEAD_TICKS,
    REALTIME_STATE_HASH_INTERVAL_TICKS,
} from '../realtime/realtimeConstants';
import type { RealtimeInput, StampedRealtimeInput } from '../realtime/realtimeTypes';
import { REALTIME_RETURN_LAG_TICKS, REALTIME_STATE_HEARTBEAT_MS, RealtimeHostSequencer } from './RealtimeHostSequencer';
import type { RealtimeMessage, RealtimeRebaseReason } from './realtimeNetTypes';

const HOST = 'p1';
const JOINER = 'p2';
const THIRD = 'p3';
const START_TICK = 100;
/** Each player owns one unit: p1 -> u1, and so on. */
const unitOf = (playerId: string): string => playerId.replace('p', 'u');

const right = (unitId: string): RealtimeInput => ({ kind: 'steer', unitId, dir: { x: 1, y: 0 } });
const release = (unitId: string): RealtimeInput => ({ kind: 'steer', unitId, dir: null });
const moveTo = (unitId: string, x: number): RealtimeInput => ({ kind: 'moveTo', unitId, at: { x, y: 0 } });
const cast = (unitId: string, abilityId: string): RealtimeInput => ({ kind: 'cast', unitId, abilityId, targets: [] });
const heal: AdminCommandPayload = {
    commandId: 'adm_1',
    issuerPlayerId: JOINER,
    command: { kind: 'healUnit', unitId: 'u1' },
};

class Harness {
    nowMs = 1_000_000;
    engineTick = START_TICK;
    expected: string[];
    readonly linked = new Set<string>();
    readonly sent: RealtimeMessage[] = [];
    readonly applied: StampedRealtimeInput[] = [];
    readonly rebases: { reason: RealtimeRebaseReason; playerId: string | null }[] = [];
    readonly recorded: { playerId: string; seq: number; payload: AdminCommandPayload }[] = [];
    readonly host: RealtimeHostSequencer;

    constructor(expected: string[]) {
        this.expected = expected;
        for (const id of expected) if (id !== HOST) this.linked.add(id);
        this.host = new RealtimeHostSequencer({
            hostPlayerId: HOST,
            now: () => this.nowMs,
            send: (message) => this.sent.push(JSON.parse(JSON.stringify(message)) as RealtimeMessage),
            applyInputs: (inputs) => this.applied.push(...inputs),
            getExpectedPlayerIds: () => this.expected,
            isLinked: (id) => this.linked.has(id),
            isUnitOwner: (playerId, unitId) => unitOf(playerId) === unitId,
            getUnitIdsOf: (playerId) => [unitOf(playerId)],
            fingerprintAt: (tick) => `fp${tick}`,
            requestRebase: (reason, playerId) => this.rebases.push({ reason, playerId }),
            recordAdminInput: (playerId, seq, payload) => this.recorded.push({ playerId, seq, payload }),
        });
    }

    /** Save, announce, and everyone in `readyPlayers` (and the host) loads. */
    completeRebase(readyPlayers: string[] = this.expected): number {
        const epoch = this.host.startEpoch(this.engineTick);
        this.host.markHostReady(epoch);
        for (const id of readyPlayers) this.host.handleMessage(id, { kind: 'rt-ready', epoch });
        return epoch;
    }

    /** A running battle, with the start-up traffic cleared. */
    static running(expected: string[]): Harness {
        const h = new Harness(expected);
        h.host.start();
        for (const id of expected) h.host.handleMessage(id, { kind: 'rt-hello' });
        h.completeRebase();
        // The first tick carries the "everyone stops" inputs of the first epoch.
        h.run(REALTIME_BUNDLE_TICKS);
        h.host.pump();
        h.clear();
        h.rebases.length = 0;
        return h;
    }

    clear(): void {
        this.sent.length = 0;
        this.applied.length = 0;
    }

    /** What the engine's loop does. Returns how many ticks ran. */
    run(ticks: number): number {
        for (let i = 0; i < ticks; i++) {
            if (!this.host.beforeTick(this.engineTick + 1)) return i;
            this.engineTick++;
        }
        return ticks;
    }

    input(playerId: string, seq: number, input: RealtimeInput): void {
        this.host.handleMessage(playerId, { kind: 'rt-input', seq, input });
    }

    report(playerId: string, simulatedTick: number, epoch = this.host.getEpoch(), briefed = false): void {
        this.host.handleMessage(playerId, { kind: 'rt-status', epoch, simulatedTick, briefed });
    }

    /** What a joiner sends once they closed the objectives card. */
    reportBriefed(playerId: string): void {
        this.report(playerId, this.engineTick, this.host.getEpoch(), true);
    }

    /** A new battle that everyone in `expected` loaded, before its first tick. */
    static atBriefing(expected: string[]): Harness {
        const h = new Harness(expected);
        h.engineTick = 0;
        h.host.start();
        for (const id of expected) h.host.handleMessage(id, { kind: 'rt-hello' });
        h.completeRebase();
        return h;
    }

    ofKind<K extends RealtimeMessage['kind']>(kind: K): Extract<RealtimeMessage, { kind: K }>[] {
        return this.sent.filter((m): m is Extract<RealtimeMessage, { kind: K }> => m.kind === kind);
    }

    dropLink(playerId: string): void {
        this.linked.delete(playerId);
        this.host.refreshLinks();
    }

    restoreLink(playerId: string): void {
        this.linked.add(playerId);
        this.host.refreshLinks();
    }
}

describe('RealtimeHostSequencer: start', () => {
    it('starts a solo battle at once', () => {
        const h = new Harness([HOST]);
        expect(h.run(1)).toBe(0);
        h.host.start();
        expect(h.rebases).toEqual([{ reason: 'start', playerId: null }]);
        const epoch = h.host.startEpoch(START_TICK);
        expect(h.run(1)).toBe(0);
        h.host.markHostReady(epoch);
        expect(h.host.getStatus()).toEqual({ phase: 'running', pausedBy: null, waitingFor: [], absent: [] });
        expect(h.run(3)).toBe(3);
    });

    it('waits for the hello of every expected player, then for everyone to load', () => {
        const h = new Harness([HOST, JOINER, THIRD]);
        h.host.start();
        h.host.handleMessage(JOINER, { kind: 'rt-hello' });
        expect(h.rebases).toEqual([]);
        expect(h.host.getStatus()).toMatchObject({ phase: 'starting', waitingFor: [THIRD] });
        h.host.handleMessage(THIRD, { kind: 'rt-hello' });
        expect(h.rebases).toEqual([{ reason: 'start', playerId: null }]);

        const epoch = h.host.startEpoch(START_TICK);
        expect(h.ofKind('rt-rebase')).toEqual([{ kind: 'rt-rebase', epoch, tick: START_TICK }]);
        h.host.handleMessage(JOINER, { kind: 'rt-ready', epoch });
        h.host.markHostReady(epoch);
        expect(h.host.getStatus()).toMatchObject({ phase: 'starting', waitingFor: [THIRD] });
        expect(h.run(1)).toBe(0);
        h.host.handleMessage(THIRD, { kind: 'rt-ready', epoch });
        expect(h.run(1)).toBe(1);
    });

    it('can start without a player who never came', () => {
        const h = new Harness([HOST, JOINER]);
        h.host.start();
        expect(h.host.continueWithout(JOINER)).toBe(true);
        expect(h.rebases).toEqual([{ reason: 'start', playerId: null }]);
        h.completeRebase([]);
        expect(h.host.getStatus()).toMatchObject({ phase: 'running', absent: [JOINER] });
    });

    it('stops every unit in the first tick, unless its player already steers', () => {
        const h = new Harness([HOST, JOINER]);
        h.host.start();
        h.host.handleMessage(JOINER, { kind: 'rt-hello' });
        h.host.submitLocalInput(right('u1'));
        h.completeRebase();
        h.run(1);
        const first = h.applied.map(({ input }) => input);
        expect(first).toHaveLength(2);
        expect(first).toEqual(expect.arrayContaining([right('u1'), release('u2')]));
    });
});

describe('RealtimeHostSequencer: briefing', () => {
    it('runs no tick of a new battle until every player, the host too, is done reading', () => {
        const h = Harness.atBriefing([HOST, JOINER, THIRD]);
        expect(h.host.getStatus()).toMatchObject({ phase: 'briefing', waitingFor: [HOST, JOINER, THIRD] });
        h.host.markBriefed(HOST);
        h.reportBriefed(THIRD);
        expect(h.host.getStatus()).toMatchObject({ phase: 'briefing', waitingFor: [JOINER] });
        h.report(JOINER, 0);
        expect(h.run(1)).toBe(0);

        h.reportBriefed(JOINER);
        expect(h.host.getStatus()).toMatchObject({ phase: 'running', waitingFor: [] });
        expect(h.run(1)).toBe(1);
    });

    it('can go on without a player who left, not without one who still reads', () => {
        const h = Harness.atBriefing([HOST, JOINER]);
        h.host.markBriefed(HOST);
        expect(h.host.continueWithout(JOINER)).toBe(false);
        expect(h.run(1)).toBe(0);

        h.dropLink(JOINER);
        expect(h.host.getStatus()).toMatchObject({ phase: 'waiting', waitingFor: [JOINER] });
        expect(h.host.continueWithout(JOINER)).toBe(true);
        expect(h.run(1)).toBe(1);
    });

    it('remembers who is done when they reconnect before the start', () => {
        const h = Harness.atBriefing([HOST, JOINER]);
        h.reportBriefed(JOINER);
        h.dropLink(JOINER);
        h.restoreLink(JOINER);
        h.host.handleMessage(JOINER, { kind: 'rt-hello' });
        h.completeRebase();
        expect(h.host.getStatus()).toMatchObject({ phase: 'briefing', waitingFor: [HOST] });
        h.host.markBriefed(HOST);
        expect(h.run(1)).toBe(1);
    });

    it('never holds up a battle that has begun', () => {
        const h = Harness.atBriefing([HOST, JOINER]);
        h.host.markBriefed(HOST);
        h.dropLink(JOINER);
        h.host.continueWithout(JOINER);
        h.run(1);
        // They come back, and nobody told the host they read anything.
        h.restoreLink(JOINER);
        h.host.handleMessage(JOINER, { kind: 'rt-hello' });
        h.completeRebase();
        expect(h.host.getStatus()).toMatchObject({ phase: 'running', absent: [] });
        expect(h.run(1)).toBe(1);
    });
});

describe('RealtimeHostSequencer: closing ticks', () => {
    it('bundles quiet ticks and sends inputs at once', () => {
        const h = Harness.running([HOST, JOINER]);
        const base = h.engineTick;
        h.run(REALTIME_BUNDLE_TICKS - 1);
        expect(h.ofKind('rt-ticks')).toEqual([]);
        h.run(1);
        expect(h.ofKind('rt-ticks')).toMatchObject([{ from: base + 1, through: base + REALTIME_BUNDLE_TICKS, inputs: [] }]);

        h.clear();
        h.input(JOINER, 7, right('u2'));
        expect(h.applied).toEqual([]);
        h.run(1);
        const tick = base + REALTIME_BUNDLE_TICKS + 1;
        const stamped = { tick, playerId: JOINER, seq: 7, input: right('u2') };
        expect(h.applied).toEqual([stamped]);
        expect(h.ofKind('rt-ticks')).toMatchObject([{ from: tick, through: tick, inputs: [stamped] }]);
    });

    it('sends leftover ticks from the timer, so the last ticks of a battle go out', () => {
        const h = Harness.running([HOST, JOINER]);
        h.run(1);
        expect(h.ofKind('rt-ticks')).toEqual([]);
        h.host.pump();
        expect(h.ofKind('rt-ticks')).toMatchObject([{ from: h.engineTick, through: h.engineTick }]);
        h.host.pump();
        expect(h.ofKind('rt-ticks')).toHaveLength(1);
    });

    it('never adds an input to a closed tick, even when the engine asks for it again', () => {
        const h = Harness.running([HOST, JOINER]);
        const next = h.engineTick + 1;
        h.input(JOINER, 1, moveTo('u2', 1));
        expect(h.host.beforeTick(next)).toBe(true);
        h.input(JOINER, 2, moveTo('u2', 2));
        expect(h.host.beforeTick(next)).toBe(true);
        expect(h.applied.map(({ tick, seq }) => [tick, seq])).toEqual([[next, 1]]);
        expect(h.host.beforeTick(next + 1)).toBe(true);
        expect(h.applied.map(({ tick, seq }) => [tick, seq])).toEqual([[next, 1], [next + 1, 2]]);
    });

    it('asks for a rebase when the engine moved without it', () => {
        const h = Harness.running([HOST, JOINER]);
        expect(h.host.beforeTick(h.engineTick + 5)).toBe(false);
        expect(h.rebases).toEqual([{ reason: 'gap', playerId: null }]);
    });

    it('attaches its fingerprint once per interval', () => {
        const h = Harness.running([HOST, JOINER]);
        for (let i = 0; i < REALTIME_STATE_HASH_INTERVAL_TICKS * 2; i++) {
            h.run(1);
            h.report(JOINER, h.engineTick);
        }
        h.host.pump();
        const fingerprints = h.ofKind('rt-ticks').flatMap((m) => (m.fingerprint ? [m.fingerprint] : []));
        expect(fingerprints).toHaveLength(2);
        for (const { tick, fp } of fingerprints) {
            expect(tick % REALTIME_STATE_HASH_INTERVAL_TICKS).toBe(0);
            expect(fp).toBe(`fp${tick}`);
        }
    });
});

describe('RealtimeHostSequencer: inputs', () => {
    it('collects inputs while paused: the latest per unit and kind, in arrival order, in the next tick', () => {
        const h = Harness.running([HOST, JOINER]);
        h.host.setPaused(HOST, true);
        expect(h.run(1)).toBe(0);
        h.input(JOINER, 1, moveTo('u2', 1));
        h.input(JOINER, 2, cast('u2', 'a'));
        h.host.submitLocalInput(cast('u1', 'mine'));
        h.input(JOINER, 3, moveTo('u2', 2));
        h.input(JOINER, 4, cast('u2', 'b'));
        h.host.setPaused(JOINER, false);
        h.run(1);
        expect(h.applied.map(({ input }) => input)).toEqual([cast('u1', 'mine'), moveTo('u2', 2), cast('u2', 'b')]);
        expect(new Set(h.applied.map(({ tick }) => tick))).toEqual(new Set([h.engineTick]));
    });

    it('lets a cancel replace a cast that was not stamped yet', () => {
        const h = Harness.running([HOST, JOINER]);
        h.input(JOINER, 1, cast('u2', 'a'));
        h.input(JOINER, 2, { kind: 'cancelCast', unitId: 'u2' });
        h.run(1);
        expect(h.applied.map(({ input }) => input)).toEqual([{ kind: 'cancelCast', unitId: 'u2' }]);
    });

    it('refuses units the sender does not own, and inputs it already has', () => {
        const h = Harness.running([HOST, JOINER]);
        h.input(JOINER, 1, right('u1'));
        h.input(JOINER, 2, right('u2'));
        h.run(1);
        h.input(JOINER, 2, right('u2'));
        h.run(1);
        expect(h.applied.map(({ playerId, seq }) => [playerId, seq])).toEqual([[JOINER, 2]]);
    });

    it('drops inputs above the rate limit, but never a key release', () => {
        const h = Harness.running([HOST, JOINER]);
        for (let i = 1; i <= REALTIME_MAX_INPUTS_PER_SECOND + 5; i++) h.input(JOINER, i, moveTo('u2', i));
        h.input(JOINER, 900, release('u2'));
        h.run(1);
        expect(h.applied.map(({ input }) => input)).toEqual([moveTo('u2', REALTIME_MAX_INPUTS_PER_SECOND), release('u2')]);

        h.clear();
        h.nowMs += 1000;
        h.input(JOINER, 901, moveTo('u2', 901));
        h.run(1);
        expect(h.applied.map(({ seq }) => seq)).toEqual([901]);
    });

    it('stamps an admin input only after it was recorded, and only from its issuer', () => {
        const h = Harness.running([HOST, JOINER, THIRD]);
        h.input(THIRD, 1, { kind: 'admin', payload: heal });
        expect(h.recorded).toEqual([]);
        h.input(JOINER, 5, { kind: 'admin', payload: heal });
        expect(h.recorded).toEqual([{ playerId: JOINER, seq: 5, payload: heal }]);
        h.run(1);
        expect(h.applied).toEqual([]);
        h.host.queueAdminInput(JOINER, 5, heal);
        h.run(1);
        expect(h.applied).toEqual([{ tick: h.engineTick, playerId: JOINER, seq: 5, input: { kind: 'admin', payload: heal } }]);
    });

    it('applies exactly what the joiners receive, for its own inputs too', () => {
        const h = Harness.running([HOST, JOINER]);
        h.host.submitLocalInput({ kind: 'moveTo', unitId: 'u1', at: { x: -0, y: 1 }, targetUnitId: undefined });
        h.run(1);
        expect(h.ofKind('rt-ticks')[0].inputs).toStrictEqual(h.applied);
    });
});

describe('RealtimeHostSequencer: pause and waiting', () => {
    it('lets anyone pause and unpause, and sends the last ticks before the news', () => {
        const h = Harness.running([HOST, JOINER, THIRD]);
        h.run(1);
        h.host.handleMessage(JOINER, { kind: 'rt-set-paused', paused: true });
        expect(h.sent.map((m) => m.kind)).toEqual(['rt-ticks', 'rt-state']);
        h.host.handleMessage(THIRD, { kind: 'rt-set-paused', paused: true });
        expect(h.host.getStatus()).toMatchObject({ phase: 'paused', pausedBy: JOINER });
        expect(h.host.isHalted()).toBe(true);
        expect(h.run(1)).toBe(0);
        h.host.handleMessage(THIRD, { kind: 'rt-set-paused', paused: false });
        expect(h.host.isHalted()).toBe(false);
        expect(h.run(1)).toBe(1);
    });

    it('waits when a link drops, and brings the player back with a rebase', () => {
        const h = Harness.running([HOST, JOINER]);
        h.dropLink(JOINER);
        expect(h.host.getStatus()).toMatchObject({ phase: 'waiting', waitingFor: [JOINER] });
        expect(h.run(1)).toBe(0);
        h.restoreLink(JOINER);
        // Linked again, but messages were lost: not back before the hello and a rebase.
        expect(h.run(1)).toBe(0);
        h.host.handleMessage(JOINER, { kind: 'rt-hello' });
        expect(h.rebases).toEqual([{ reason: 'join', playerId: JOINER }]);
        expect(h.run(1)).toBe(0);
        h.completeRebase();
        expect(h.run(1)).toBe(1);
    });

    it('takes any message as a hello when the drop was reported after the player was back', () => {
        const h = Harness.running([HOST, JOINER]);
        h.host.handleMessage(JOINER, { kind: 'rt-hello' });
        const epoch = h.completeRebase();
        h.dropLink(JOINER);
        h.restoreLink(JOINER);
        h.report(JOINER, START_TICK, epoch);
        expect(h.rebases.map(({ reason }) => reason)).toEqual(['join', 'join']);
        h.completeRebase();
        expect(h.run(1)).toBe(1);
    });

    it('continues without a player: their unit stops, and they can come back', () => {
        const h = Harness.running([HOST, JOINER]);
        expect(h.host.continueWithout(JOINER)).toBe(false);
        h.input(JOINER, 1, right('u2'));
        h.run(1);
        h.dropLink(JOINER);
        h.clear();
        expect(h.host.continueWithout(JOINER)).toBe(true);
        expect(h.host.getStatus()).toEqual({ phase: 'running', pausedBy: null, waitingFor: [], absent: [JOINER] });
        expect(h.run(REALTIME_MAX_LEAD_TICKS * 2)).toBe(REALTIME_MAX_LEAD_TICKS * 2);
        expect(h.applied.map(({ playerId, input }) => [playerId, input])).toEqual([[JOINER, release('u2')]]);

        h.restoreLink(JOINER);
        expect(h.run(1)).toBe(1);
        h.host.handleMessage(JOINER, { kind: 'rt-hello' });
        expect(h.rebases).toEqual([{ reason: 'join', playerId: JOINER }]);
        expect(h.host.getStatus().absent).toEqual([]);
        const epoch = h.host.startEpoch(h.engineTick);
        h.host.markHostReady(epoch);
        expect(h.run(1)).toBe(0);
        h.host.handleMessage(JOINER, { kind: 'rt-ready', epoch });
        expect(h.run(1)).toBe(1);
    });

    it('does not run away from a slow player', () => {
        const h = Harness.running([HOST, JOINER]);
        h.report(JOINER, h.engineTick);
        const seen = h.engineTick;
        expect(h.run(REALTIME_MAX_LEAD_TICKS + 10)).toBe(REALTIME_MAX_LEAD_TICKS);
        expect(h.host.getStatus()).toMatchObject({ phase: 'waiting', waitingFor: [JOINER] });
        h.report(JOINER, seen + 10, h.host.getEpoch() - 1);
        expect(h.run(1)).toBe(0);
        h.report(JOINER, seen + 10);
        expect(h.run(REALTIME_MAX_LEAD_TICKS)).toBe(10);
    });

    it('counts a slow player who was left behind as back once they caught up', () => {
        const h = Harness.running([HOST, JOINER]);
        h.input(JOINER, 1, right('u2'));
        h.report(JOINER, h.engineTick);
        h.run(REALTIME_MAX_LEAD_TICKS + 1);
        h.host.continueWithout(JOINER);
        h.run(REALTIME_MAX_LEAD_TICKS);
        h.report(JOINER, h.engineTick - REALTIME_RETURN_LAG_TICKS - 1);
        expect(h.host.getStatus().absent).toEqual([JOINER]);
        h.report(JOINER, h.engineTick - REALTIME_RETURN_LAG_TICKS);
        expect(h.host.getStatus()).toMatchObject({ phase: 'running', absent: [] });
        expect(h.rebases).toEqual([]);
        // They never let go of the key, so the unit that was stopped for them walks again.
        h.run(1);
        expect(h.applied.map(({ input }) => input)).toEqual([right('u2'), release('u2'), right('u2')]);
    });

    it('stops waiting for a player who left the lobby', () => {
        const h = Harness.running([HOST, JOINER]);
        h.dropLink(JOINER);
        h.expected = [HOST];
        h.host.pump();
        expect(h.host.getStatus()).toMatchObject({ phase: 'running', waitingFor: [] });
    });

    it('repeats its state, so silence means the host is gone', () => {
        const h = Harness.running([HOST, JOINER]);
        h.host.pump();
        expect(h.ofKind('rt-state')).toHaveLength(0);
        h.nowMs += REALTIME_STATE_HEARTBEAT_MS;
        h.host.pump();
        h.host.pump();
        expect(h.ofKind('rt-state')).toHaveLength(1);
    });
});

describe('RealtimeHostSequencer: rebase', () => {
    it('merges requests while one is being saved, and ignores requests from an older epoch', () => {
        const h = Harness.running([HOST, JOINER, THIRD]);
        const old = h.host.getEpoch();
        h.host.handleMessage(JOINER, { kind: 'rt-rebase-request', epoch: old, reason: 'desync' });
        h.host.handleMessage(THIRD, { kind: 'rt-rebase-request', epoch: old, reason: 'gap' });
        h.host.beginRebase('admin');
        expect(h.rebases).toEqual([{ reason: 'desync', playerId: JOINER }]);
        expect(h.host.getStatus().phase).toBe('resyncing');
        const epoch = h.completeRebase();
        expect(epoch).toBeGreaterThan(old);
        h.host.handleMessage(THIRD, { kind: 'rt-rebase-request', epoch: old, reason: 'gap' });
        expect(h.rebases).toHaveLength(1);
        expect(h.run(1)).toBe(1);
    });

    it('starts over when a player could not load the announced snapshot', () => {
        const h = Harness.running([HOST, JOINER]);
        h.host.beginRebase('admin');
        const failed = h.host.startEpoch(h.engineTick);
        h.host.handleMessage(JOINER, { kind: 'rt-rebase-request', epoch: failed, reason: 'gap' });
        expect(h.rebases.map(({ reason }) => reason)).toEqual(['admin', 'gap']);
        expect(h.host.markHostReady(failed)).toBe(false);
        h.completeRebase();
        expect(h.run(1)).toBe(1);
    });

    it('repeats the announcement for a player who says hello while others load', () => {
        const h = Harness.running([HOST, JOINER, THIRD]);
        h.host.beginRebase('admin');
        const epoch = h.host.startEpoch(h.engineTick);
        h.host.markHostReady(epoch);
        h.host.handleMessage(JOINER, { kind: 'rt-ready', epoch });
        h.dropLink(JOINER);
        h.restoreLink(JOINER);
        h.host.handleMessage(JOINER, { kind: 'rt-hello' });
        expect(h.ofKind('rt-rebase')).toEqual([
            { kind: 'rt-rebase', epoch, tick: h.engineTick },
            { kind: 'rt-rebase', epoch, tick: h.engineTick },
        ]);
        h.host.handleMessage(THIRD, { kind: 'rt-ready', epoch });
        expect(h.host.getStatus().waitingFor).toEqual([JOINER]);
        h.host.handleMessage(JOINER, { kind: 'rt-ready', epoch });
        expect(h.rebases).toHaveLength(1);
        expect(h.run(1)).toBe(1);
    });

    it('keeps waiting inputs, and those of a closed tick the snapshot does not contain', () => {
        const h = Harness.running([HOST, JOINER]);
        h.input(JOINER, 1, cast('u2', 'a'));
        h.input(JOINER, 2, moveTo('u2', 1));
        expect(h.host.beforeTick(h.engineTick + 1)).toBe(true); // Closed, but never simulated.
        h.host.beginRebase('admin');
        h.input(JOINER, 3, moveTo('u2', 2));
        h.clear();
        h.completeRebase();
        h.run(1);
        expect(h.applied.map(({ tick, seq }) => [tick, seq])).toEqual([[h.engineTick, 1], [h.engineTick, 3]]);
        expect(h.ofKind('rt-ticks')).toMatchObject([{ from: h.engineTick, through: h.engineTick }]);
    });

    it('gives a spectator the battle without waiting for them', () => {
        const h = Harness.running([HOST, JOINER]);
        h.linked.add('viewer');
        h.host.handleMessage('viewer', { kind: 'rt-hello' });
        expect(h.rebases).toEqual([{ reason: 'join', playerId: 'viewer' }]);
        h.completeRebase([JOINER]);
        expect(h.run(REALTIME_MAX_LEAD_TICKS)).toBe(REALTIME_MAX_LEAD_TICKS);
    });
});
