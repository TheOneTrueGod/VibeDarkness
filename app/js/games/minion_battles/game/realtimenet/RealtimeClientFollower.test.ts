import { describe, expect, it } from 'vitest';
import {
    REALTIME_BUNDLE_TICKS,
    REALTIME_JITTER_TARGET_TICKS,
    REALTIME_STATUS_INTERVAL_MS,
} from '../realtime/realtimeConstants';
import type { RealtimeInput, StampedRealtimeInput } from '../realtime/realtimeTypes';
import {
    REALTIME_HELLO_RETRY_MS,
    REALTIME_HOST_SILENCE_MS,
    REALTIME_MAX_CATCH_UP_SCALE,
    REALTIME_REBASE_REQUEST_RETRY_MS,
    REALTIME_UNCONFIRMED_EXPIRY_TICKS,
    RealtimeClientFollower,
    type RealtimeFingerprintMismatch,
} from './RealtimeClientFollower';
import { RealtimeHostSequencer } from './RealtimeHostSequencer';
import type { RealtimeMessage, RealtimeStatus } from './realtimeNetTypes';

const HOST = 'p1';
const ME = 'p2';
const OTHER = 'p3';
const EPOCH = 50;
const START_TICK = 100;

const right: RealtimeInput = { kind: 'steer', unitId: 'u2', dir: { x: 1, y: 0 } };
const release: RealtimeInput = { kind: 'steer', unitId: 'u2', dir: null };
const moveTo = (x: number): RealtimeInput => ({ kind: 'moveTo', unitId: 'u2', at: { x, y: 0 } });
const stamp = (tick: number, seq: number, input: RealtimeInput = right, playerId = ME): StampedRealtimeInput => ({
    tick,
    playerId,
    seq,
    input,
});

class Harness {
    nowMs = 1_000_000;
    engineTick = 0;
    hostLinked = true;
    readonly localFingerprints = new Map<number, string>();
    readonly sent: RealtimeMessage[] = [];
    readonly applied: StampedRealtimeInput[] = [];
    readonly loads: { epoch: number; tick: number }[] = [];
    readonly mismatches: RealtimeFingerprintMismatch[] = [];
    readonly follower = new RealtimeClientFollower({
        playerId: ME,
        hostPlayerId: HOST,
        now: () => this.nowMs,
        send: (message) => this.sent.push(JSON.parse(JSON.stringify(message)) as RealtimeMessage),
        applyInputs: (inputs) => this.applied.push(...inputs),
        getEngineTick: () => this.engineTick,
        isLinked: (id) => id === HOST && this.hostLinked,
        fingerprintAt: (tick) => this.localFingerprints.get(tick) ?? null,
        loadRebase: (epoch, tick) => this.loads.push({ epoch, tick }),
        onFingerprintMismatch: (mismatch) => this.mismatches.push(mismatch),
    });

    /** A follower that loaded epoch {@link EPOCH} at {@link START_TICK}, with the start-up traffic cleared. */
    static playing(): Harness {
        const h = new Harness();
        h.follower.start();
        h.rebase(EPOCH, START_TICK);
        h.state('running', EPOCH);
        h.sent.length = 0;
        h.loads.length = 0;
        return h;
    }

    fromHost(message: RealtimeMessage): void {
        this.follower.handleMessage(HOST, message);
    }

    /** Announce and load. */
    rebase(epoch: number, tick: number): void {
        this.fromHost({ kind: 'rt-rebase', epoch, tick });
        this.engineTick = tick;
        this.follower.epochLoaded(epoch);
    }

    state(phase: RealtimeStatus['phase'], epoch = this.follower.getEpoch()): void {
        this.fromHost({ kind: 'rt-state', epoch, status: { phase, pausedBy: null, waitingFor: [], absent: [] } });
    }

    ticks(from: number, through: number, inputs: StampedRealtimeInput[] = [], fingerprint?: { tick: number; fp: string }): void {
        this.fromHost({ kind: 'rt-ticks', epoch: this.follower.getEpoch(), from, through, inputs, fingerprint });
    }

    /** What the engine's loop does. Returns how many ticks ran. */
    run(ticks: number): number {
        for (let i = 0; i < ticks; i++) {
            if (!this.follower.beforeTick(this.engineTick + 1)) return i;
            this.engineTick++;
        }
        return ticks;
    }

    ofKind<K extends RealtimeMessage['kind']>(kind: K): Extract<RealtimeMessage, { kind: K }>[] {
        return this.sent.filter((m): m is Extract<RealtimeMessage, { kind: K }> => m.kind === kind);
    }
}

describe('RealtimeClientFollower: joining', () => {
    it('says hello until the host announces the battle, then loads it and reports ready', () => {
        const h = new Harness();
        h.follower.start();
        h.follower.pump();
        expect(h.ofKind('rt-hello')).toHaveLength(1);
        h.nowMs += REALTIME_HELLO_RETRY_MS;
        h.follower.pump();
        expect(h.ofKind('rt-hello')).toHaveLength(2);

        h.fromHost({ kind: 'rt-rebase', epoch: EPOCH, tick: START_TICK });
        expect(h.loads).toEqual([{ epoch: EPOCH, tick: START_TICK }]);
        h.engineTick = START_TICK;
        h.ticks(START_TICK + 1, START_TICK + 2);
        expect(h.run(1)).toBe(0);
        expect(h.ofKind('rt-ready')).toEqual([]);
        expect(h.follower.epochLoaded(EPOCH)).toBe(true);
        expect(h.ofKind('rt-ready')).toEqual([{ kind: 'rt-ready', epoch: EPOCH }]);
        // Ticks that arrived while loading were kept.
        expect(h.run(5)).toBe(2);
        h.nowMs += REALTIME_HELLO_RETRY_MS;
        h.follower.pump();
        expect(h.ofKind('rt-hello')).toHaveLength(2);
    });

    it('drops a load that a newer epoch overtook', () => {
        const h = Harness.playing();
        h.fromHost({ kind: 'rt-rebase', epoch: EPOCH + 1, tick: 200 });
        h.fromHost({ kind: 'rt-rebase', epoch: EPOCH + 2, tick: 300 });
        expect(h.follower.epochLoaded(EPOCH + 1)).toBe(false);
        expect(h.follower.isEpochLoaded()).toBe(false);
        h.engineTick = 300;
        expect(h.follower.epochLoaded(EPOCH + 2)).toBe(true);
        expect(h.ofKind('rt-ready')).toEqual([{ kind: 'rt-ready', epoch: EPOCH + 2 }]);
    });

    it('reports ready again when the host repeats the announcement', () => {
        const h = Harness.playing();
        h.fromHost({ kind: 'rt-rebase', epoch: EPOCH, tick: START_TICK });
        expect(h.loads).toEqual([]);
        expect(h.ofKind('rt-ready')).toEqual([{ kind: 'rt-ready', epoch: EPOCH }]);
    });

    it('says hello again when the host link comes back, or when it missed an announcement', () => {
        const h = Harness.playing();
        h.hostLinked = false;
        h.follower.refreshLinks();
        h.hostLinked = true;
        h.follower.refreshLinks();
        expect(h.ofKind('rt-hello')).toHaveLength(1);

        const other = Harness.playing();
        other.nowMs += REALTIME_HELLO_RETRY_MS;
        other.fromHost({ kind: 'rt-ticks', epoch: EPOCH + 1, from: 300, through: 301, inputs: [] });
        expect(other.ofKind('rt-hello')).toHaveLength(1);
        expect(other.follower.getBufferedTickCount()).toBe(0);
    });
});

describe('RealtimeClientFollower: ticks', () => {
    it('runs only closed ticks, and hands over the inputs of each once', () => {
        const h = Harness.playing();
        expect(h.run(1)).toBe(0);
        const [a, b, c] = [stamp(101, 1), stamp(102, 1, moveTo(1), OTHER), stamp(102, 2, moveTo(2))];
        h.ticks(101, 102, [a, b, c]);
        expect(h.follower.getBufferedInputs()).toEqual([a, b, c]);
        expect(h.run(1)).toBe(1);
        expect(h.applied).toEqual([a]);
        expect(h.follower.beforeTick(101)).toBe(true); // Asked again: the engine did not run it.
        expect(h.applied).toEqual([a]);
        expect(h.run(5)).toBe(1);
        expect(h.applied).toEqual([a, b, c]);
        expect(h.follower.getBufferedInputs()).toEqual([]);
    });

    it('listens only to the host, and only to the current epoch', () => {
        const h = Harness.playing();
        h.follower.handleMessage(OTHER, { kind: 'rt-ticks', epoch: EPOCH, from: 101, through: 102, inputs: [] });
        h.follower.handleMessage(OTHER, { kind: 'rt-rebase', epoch: EPOCH + 5, tick: 1 });
        h.fromHost({ kind: 'rt-ticks', epoch: EPOCH - 1, from: 101, through: 102, inputs: [] });
        h.fromHost({ kind: 'rt-rebase', epoch: EPOCH - 1, tick: 1 });
        h.state('paused', EPOCH - 1);
        expect(h.run(1)).toBe(0);
        expect(h.loads).toEqual([]);
        expect(h.follower.getStatus().phase).toBe('running');
    });

    it('asks for a rebase at a gap, plays what it has, and repeats the request until it is answered', () => {
        const h = Harness.playing();
        h.ticks(101, 102);
        h.ticks(105, 106);
        h.ticks(107, 108);
        expect(h.ofKind('rt-rebase-request')).toEqual([{ kind: 'rt-rebase-request', epoch: EPOCH, reason: 'gap' }]);
        expect(h.run(10)).toBe(2);
        h.nowMs += REALTIME_REBASE_REQUEST_RETRY_MS;
        h.follower.pump();
        expect(h.ofKind('rt-rebase-request')).toHaveLength(2);
        h.rebase(EPOCH + 1, 110);
        h.nowMs += REALTIME_REBASE_REQUEST_RETRY_MS;
        h.follower.pump();
        expect(h.ofKind('rt-rebase-request')).toHaveLength(2);
        h.ticks(111, 112);
        expect(h.run(10)).toBe(2);
    });

    it('takes only the new part of a bundle that overlaps', () => {
        const h = Harness.playing();
        h.ticks(101, 102, [stamp(102, 1)]);
        h.ticks(101, 102, [stamp(102, 1)]);
        h.ticks(102, 103, [stamp(102, 1), stamp(103, 2)]);
        expect(h.run(10)).toBe(3);
        expect(h.applied.map(({ seq }) => seq)).toEqual([1, 2]);
        expect(h.ofKind('rt-rebase-request')).toEqual([]);
    });

    it('asks for a rebase when the engine moved without it', () => {
        const h = Harness.playing();
        h.ticks(101, 110);
        expect(h.follower.beforeTick(105)).toBe(false);
        expect(h.ofKind('rt-rebase-request')).toHaveLength(1);
    });
});

describe('RealtimeClientFollower: desync check', () => {
    it('compares once the tick is simulated, and asks for one rebase on a mismatch', () => {
        const h = Harness.playing();
        h.localFingerprints.set(102, 'same').set(104, 'mine').set(106, 'mine');
        h.ticks(101, 103, [], { tick: 102, fp: 'same' });
        h.ticks(104, 105, [], { tick: 104, fp: 'theirs' });
        h.ticks(106, 107, [], { tick: 106, fp: 'theirs' });
        h.run(3);
        h.follower.pump();
        expect(h.mismatches).toEqual([]);
        h.run(4);
        h.follower.pump();
        expect(h.mismatches).toEqual([{ epoch: EPOCH, tick: 104, hostFingerprint: 'theirs', localFingerprint: 'mine' }]);
        expect(h.ofKind('rt-rebase-request')).toEqual([{ kind: 'rt-rebase-request', epoch: EPOCH, reason: 'desync' }]);
    });

    it('skips a tick the engine no longer knows', () => {
        const h = Harness.playing();
        h.ticks(101, 102, [], { tick: 101, fp: 'theirs' });
        h.run(2);
        h.follower.pump();
        expect(h.mismatches).toEqual([]);
    });
});

describe('RealtimeClientFollower: pace', () => {
    it('speeds up with the number of waiting ticks, up to the limit, and slows down when short', () => {
        const h = Harness.playing();
        const scales: number[] = [h.follower.timeScale()];
        for (let tick = 101; tick <= 160; tick++) {
            h.ticks(tick, tick);
            scales.push(h.follower.timeScale());
        }
        expect(scales[0]).toBeLessThan(1);
        expect(scales[0]).toBeGreaterThan(0.5);
        expect(scales[REALTIME_JITTER_TARGET_TICKS]).toBe(1);
        expect(scales[REALTIME_JITTER_TARGET_TICKS + REALTIME_BUNDLE_TICKS]).toBe(1);
        for (let i = 1; i < scales.length; i++) expect(scales[i]).toBeGreaterThanOrEqual(scales[i - 1]);
        expect(scales[scales.length - 1]).toBe(REALTIME_MAX_CATCH_UP_SCALE);
    });

    it('plays everything at normal speed when the host stops, then halts', () => {
        const h = Harness.playing();
        expect(h.follower.isHalted()).toBe(false); // Merely late.
        h.ticks(101, 102);
        h.state('paused');
        expect(h.follower.timeScale()).toBe(1);
        expect(h.follower.isHalted()).toBe(false);
        expect(h.run(10)).toBe(2);
        expect(h.follower.isHalted()).toBe(true);
    });

    it('reports its tick at a steady rate', () => {
        const h = Harness.playing();
        h.ticks(101, 104);
        h.run(3);
        h.follower.pump();
        h.follower.pump();
        expect(h.ofKind('rt-status')).toEqual([{ kind: 'rt-status', epoch: EPOCH, simulatedTick: 103, briefed: false }]);
        h.nowMs += REALTIME_STATUS_INTERVAL_MS;
        h.follower.pump();
        expect(h.ofKind('rt-status')).toHaveLength(2);
    });

    it('says at once that the briefing is closed, and repeats it', () => {
        const h = Harness.playing();
        h.follower.pump();
        h.follower.markBriefed();
        h.follower.markBriefed();
        expect(h.ofKind('rt-status').map((m) => m.briefed)).toEqual([false, true]);
        h.nowMs += REALTIME_STATUS_INTERVAL_MS;
        h.follower.pump();
        expect(h.ofKind('rt-status').map((m) => m.briefed)).toEqual([false, true, true]);
    });

    it('keeps a briefing closed before the battle was loaded for the first report', () => {
        const h = new Harness();
        h.follower.start();
        h.follower.markBriefed();
        expect(h.ofKind('rt-status')).toEqual([]);
        h.rebase(EPOCH, 0);
        h.follower.pump();
        expect(h.ofKind('rt-status').map((m) => m.briefed)).toEqual([true]);
    });
});

describe('RealtimeClientFollower: own inputs', () => {
    it('remembers inputs until a tick with one of them, or a later one, arrives', () => {
        const h = Harness.playing();
        const first = h.follower.submitInput(moveTo(1));
        const second = h.follower.submitInput(moveTo(2));
        const third = h.follower.submitInput(right);
        expect(first < second && second < third).toBe(true);
        expect(h.ofKind('rt-input').map(({ seq }) => seq)).toEqual([first, second, third]);
        h.ticks(101, 101, [stamp(101, third + 100, right, OTHER)]);
        expect(h.follower.getUnconfirmedInputs()).toHaveLength(3);
        h.ticks(102, 102, [stamp(102, second, moveTo(2))]);
        expect(h.follower.getUnconfirmedInputs().map(({ seq }) => seq)).toEqual([third]);
    });

    it('sends open inputs again after a rebase, and held keys under a new number', () => {
        const h = Harness.playing();
        const steer = h.follower.submitInput(right);
        h.ticks(101, 101, [stamp(101, steer)]);
        h.follower.submitInput(moveTo(1));
        const latest = h.follower.submitInput(moveTo(2));
        h.sent.length = 0;
        h.rebase(EPOCH + 1, 200);
        const resent = h.ofKind('rt-input');
        expect(resent.map(({ input }) => input)).toEqual([moveTo(2), right]);
        expect(resent[0].seq).toBe(latest);
        expect(resent[1].seq).toBeGreaterThan(latest);

        h.follower.submitInput(release);
        h.sent.length = 0;
        h.rebase(EPOCH + 2, 300);
        expect(h.ofKind('rt-input').map(({ input }) => input)).toEqual([moveTo(2), release]);
    });

    it('forgets an input the host never used', () => {
        const h = Harness.playing();
        h.follower.submitInput(moveTo(1));
        h.ticks(START_TICK + 1, START_TICK + REALTIME_UNCONFIRMED_EXPIRY_TICKS);
        expect(h.follower.getUnconfirmedInputs()).toHaveLength(1);
        h.ticks(START_TICK + REALTIME_UNCONFIRMED_EXPIRY_TICKS + 1, START_TICK + REALTIME_UNCONFIRMED_EXPIRY_TICKS + 1);
        expect(h.follower.getUnconfirmedInputs()).toHaveLength(0);
    });
});

describe('RealtimeClientFollower: status', () => {
    it('waits for the host when the link is down or the host is silent', () => {
        const h = Harness.playing();
        h.hostLinked = false;
        h.follower.refreshLinks();
        expect(h.follower.getStatus()).toMatchObject({ phase: 'waiting', waitingFor: [HOST] });
        h.hostLinked = true;
        h.follower.refreshLinks();
        expect(h.follower.getStatus().phase).toBe('running');
        h.nowMs += REALTIME_HOST_SILENCE_MS;
        expect(h.follower.getStatus()).toMatchObject({ phase: 'waiting', waitingFor: [HOST] });
        expect(h.follower.isHalted()).toBe(true);
        h.state('running');
        expect(h.follower.getStatus().phase).toBe('running');
    });

    it('is resyncing while its own snapshot loads, even if the others play', () => {
        const h = Harness.playing();
        h.fromHost({ kind: 'rt-rebase', epoch: EPOCH + 1, tick: 200 });
        h.state('running');
        expect(h.follower.getStatus().phase).toBe('resyncing');
        expect(h.follower.isHalted()).toBe(true);
    });
});

// ------------------------------------------------------------------ host and follower together

/** Stands in for the engine: its whole state is the tick and a digest of every input applied so far. */
class ToyEngine {
    readonly fingerprints = new Map<number, string>();
    private queued: StampedRealtimeInput[] = [];

    constructor(
        public tick: number,
        public digest: string,
    ) {}

    queue = (inputs: readonly StampedRealtimeInput[]): void => {
        this.queued.push(...inputs);
    };

    step(): void {
        this.tick++;
        for (const stamped of this.queued) {
            expect(stamped.tick).toBe(this.tick);
            const text = `${this.digest}|${JSON.stringify(stamped)}`;
            let hash = 5381;
            for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 33) ^ text.charCodeAt(i)) >>> 0;
            this.digest = hash.toString(16);
        }
        this.queued = [];
        this.fingerprints.set(this.tick, this.digest);
    }
}

/** One host and one joiner in 60 Hz frames over a link with delay and jitter (in order, as the data channel is). */
class TwoClients {
    nowMs = 1_000_000;
    linked = true;
    hostEngine: ToyEngine;
    joinerEngine = new ToyEngine(0, '');
    /** Simulated time each engine still has to run, in ticks. */
    private hostBudget = 0;
    private joinerBudget = 0;
    private frame = 0;
    private randomState = 7;
    private inFlight: { to: 'host' | 'joiner'; atMs: number; message: RealtimeMessage }[] = [];
    private server = { tick: 0, digest: '' };
    readonly host: RealtimeHostSequencer;
    readonly joiner: RealtimeClientFollower;

    constructor(startTick = START_TICK) {
        this.hostEngine = new ToyEngine(startTick, 'start');
        const owns = (playerId: string, unitId: string): boolean => unitId === (playerId === HOST ? 'u1' : 'u2');
        this.host = new RealtimeHostSequencer({
            hostPlayerId: HOST,
            now: () => this.nowMs,
            send: (message) => this.post('joiner', message),
            applyInputs: (inputs) => this.hostEngine.queue(inputs),
            getExpectedPlayerIds: () => [HOST, ME],
            isLinked: () => this.linked,
            isUnitOwner: owns,
            getUnitIdsOf: (playerId) => [playerId === HOST ? 'u1' : 'u2'],
            fingerprintAt: (tick) => this.hostEngine.fingerprints.get(tick) ?? null,
            requestRebase: () => {
                this.server = { tick: this.hostEngine.tick, digest: this.hostEngine.digest };
                const epoch = this.host.startEpoch(this.server.tick);
                this.hostEngine = new ToyEngine(this.server.tick, this.server.digest);
                this.host.markHostReady(epoch);
            },
        });
        this.joiner = new RealtimeClientFollower({
            playerId: ME,
            hostPlayerId: HOST,
            now: () => this.nowMs,
            send: (message) => this.post('host', message),
            applyInputs: (inputs) => this.joinerEngine.queue(inputs),
            getEngineTick: () => this.joinerEngine.tick,
            isLinked: () => this.linked,
            fingerprintAt: (tick) => this.joinerEngine.fingerprints.get(tick) ?? null,
            loadRebase: (epoch, tick) => {
                expect(tick).toBe(this.server.tick);
                this.joinerEngine = new ToyEngine(tick, this.server.digest);
                this.joiner.epochLoaded(epoch);
            },
        });
        this.host.start();
        this.joiner.start();
    }

    random(): number {
        this.randomState = (Math.imul(this.randomState, 1103515245) + 12345) & 0x7fffffff;
        return this.randomState / 0x7fffffff;
    }

    cutLink(): void {
        this.linked = false;
        this.inFlight = [];
        this.host.refreshLinks();
        this.joiner.refreshLinks();
    }

    restoreLink(): void {
        this.linked = true;
        this.host.refreshLinks();
        this.joiner.refreshLinks();
    }

    runFrames(frames: number, onFrame?: (frame: number) => void): void {
        for (let i = 0; i < frames; i++) {
            this.frame++;
            this.nowMs += 1000 / 60;
            onFrame?.(this.frame);
            const due = this.inFlight.filter(({ atMs }) => atMs <= this.nowMs);
            this.inFlight = this.inFlight.filter(({ atMs }) => atMs > this.nowMs);
            for (const { to, message } of due) {
                if (to === 'host') this.host.handleMessage(ME, message);
                else this.joiner.handleMessage(HOST, message);
            }
            if (this.frame % 3 === 0) {
                this.host.pump();
                this.joiner.pump();
            }
            this.hostBudget += this.host.timeScale();
            while (this.hostBudget >= 1) {
                if (!this.host.beforeTick(this.hostEngine.tick + 1)) {
                    this.hostBudget = 0;
                    break;
                }
                this.hostEngine.step();
                this.hostBudget--;
            }
            this.joinerBudget += this.joiner.timeScale();
            while (this.joinerBudget >= 1) {
                if (!this.joiner.beforeTick(this.joinerEngine.tick + 1)) {
                    this.joinerBudget = 0;
                    break;
                }
                this.joinerEngine.step();
                this.joinerBudget--;
            }
        }
    }

    /** Every tick both engines still know has the same state. Returns how many were compared. */
    compare(): number {
        let compared = 0;
        for (const [tick, fingerprint] of this.joinerEngine.fingerprints) {
            const onHost = this.hostEngine.fingerprints.get(tick);
            if (onHost === undefined) continue;
            expect(fingerprint, `tick ${tick}`).toBe(onHost);
            compared++;
        }
        return compared;
    }

    /** Both players press things now and then. */
    play = (): void => {
        if (this.random() < 0.1) {
            const x = Math.floor(this.random() * 3) - 1;
            this.joiner.submitInput({ kind: 'steer', unitId: 'u2', dir: x === 0 ? null : { x: x as -1 | 1, y: 0 } });
        }
        if (this.random() < 0.05) this.joiner.submitInput({ kind: 'cast', unitId: 'u2', abilityId: 'a', targets: [] });
        if (this.random() < 0.1) this.host.submitLocalInput({ kind: 'moveTo', unitId: 'u1', at: { x: this.random(), y: 1 } });
    };

    private post(to: 'host' | 'joiner', message: RealtimeMessage): void {
        if (!this.linked) return;
        const copy = JSON.parse(JSON.stringify(message)) as RealtimeMessage;
        const lastAtMs = this.inFlight.filter((packet) => packet.to === to).reduce((max, { atMs }) => Math.max(max, atMs), 0);
        this.inFlight.push({ to, atMs: Math.max(lastAtMs, this.nowMs + 40 + this.random() * 30), message: copy });
    }
}

describe('RealtimeHostSequencer with RealtimeClientFollower', () => {
    it('starts a new battle once both closed the briefing, also when that word was lost with the link', () => {
        const t = new TwoClients(0);
        t.runFrames(60, t.play);
        expect(t.joiner.getStatus()).toMatchObject({ phase: 'briefing', waitingFor: [HOST, ME] });
        expect(t.joiner.isHalted()).toBe(true);
        t.host.markBriefed(HOST);
        t.cutLink();
        t.joiner.markBriefed();
        t.runFrames(30);
        expect(t.hostEngine.tick).toBe(0);

        t.restoreLink();
        t.runFrames(120, t.play);
        expect(t.joiner.getStatus().phase).toBe('running');
        expect(t.joinerEngine.tick).toBeGreaterThan(30);
        t.compare();
    });

    it('keeps both engines on the same inputs through delay and jitter, a short buffer behind', () => {
        const t = new TwoClients();
        t.runFrames(120, t.play);
        const lags: number[] = [];
        t.runFrames(600, () => {
            t.play();
            lags.push(t.hostEngine.tick - t.joinerEngine.tick);
        });
        expect(t.compare()).toBeGreaterThan(600);
        expect(t.host.getStatus().phase).toBe('running');
        // Worst one-way delay is 70 ms (4.2 ticks), plus the buffer and one bundle.
        expect(Math.max(...lags)).toBeLessThan(18);
        expect(t.hostEngine.tick).toBeGreaterThan(START_TICK + 650);
    });

    it('stops both on the same tick, and uses orders given while paused', () => {
        const t = new TwoClients();
        t.runFrames(120, t.play);
        t.joiner.setPaused(true);
        t.runFrames(60);
        expect(t.joinerEngine.tick).toBe(t.hostEngine.tick);
        expect(t.joiner.isHalted()).toBe(true);
        const pausedAt = t.hostEngine.tick;
        const seq = t.joiner.submitInput(moveTo(9));
        t.runFrames(60);
        expect(t.hostEngine.tick).toBe(pausedAt);
        expect(t.joiner.getUnconfirmedInputs().map((entry) => entry.seq)).toContain(seq);
        t.joiner.setPaused(false);
        t.runFrames(60);
        expect(t.joiner.getUnconfirmedInputs()).toEqual([]);
        expect(t.joinerEngine.tick).toBeGreaterThan(pausedAt + 20);
        t.compare();
    });

    it('recovers from a lost link and from a desync', () => {
        const t = new TwoClients();
        t.runFrames(120, t.play);
        t.cutLink();
        t.runFrames(60, t.play);
        expect(t.host.getStatus()).toMatchObject({ phase: 'waiting', waitingFor: [ME] });
        t.restoreLink();
        t.runFrames(240, t.play);
        expect(t.host.getStatus().phase).toBe('running');
        expect(t.compare()).toBeGreaterThan(100);

        const epoch = t.host.getEpoch();
        t.joinerEngine.digest = 'broken';
        t.runFrames(240, t.play);
        expect(t.host.getEpoch()).toBeGreaterThan(epoch);
        expect(t.host.getStatus().phase).toBe('running');
        expect(t.compare()).toBeGreaterThan(100);
    });
});
