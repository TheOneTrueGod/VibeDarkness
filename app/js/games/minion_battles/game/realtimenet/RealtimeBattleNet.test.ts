/**
 * The async side of real time mode, with fakes for the server, the session and its engine: who loads what and when,
 * and what happens when it fails, is overtaken, or the page goes away. The message rules themselves are covered in
 * `RealtimeHostSequencer.test.ts` and `RealtimeClientFollower.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PeerLinkTracker } from '../battlenet/PeerLinkTracker';
import type { LoadFromSnapshotOpts } from '../battlenet/types';
import { REALTIME_SNAPSHOT_INTERVAL_TICKS } from '../realtime/realtimeConstants';
import type { RealtimeInput, StampedRealtimeInput } from '../realtime/realtimeTypes';
import type { TickPacer } from '../tickPacer';
import type { SerializedGameState } from '../types';
import {
    REALTIME_DESYNC_LIMIT,
    REALTIME_SERVER_QUICK_TRIES,
    REALTIME_SERVER_RETRY_MS,
    REALTIME_SERVER_SLOW_RETRY_MS,
    REALTIME_STALLED_REBASE_MS,
    REALTIME_TIMER_MS,
    RealtimeBattleNet,
    type RealtimeBattleNetDeps,
    type RealtimeNetEngine,
    type RealtimeNetSession,
} from './RealtimeBattleNet';
import type { RealtimeMessage } from './realtimeNetTypes';

const HOST = 'p1';
const JOINER = 'p2';
const QUICK_TRIES_MS = REALTIME_SERVER_QUICK_TRIES * REALTIME_SERVER_RETRY_MS;

const walkRight: RealtimeInput = { kind: 'steer', unitId: 'u1', dir: { x: 1, y: 0 } };

function last<T>(items: readonly T[]): T | undefined {
    return items[items.length - 1];
}

// ------------------------------------------------------------------ fakes

class FakeEngine implements RealtimeNetEngine {
    tickPacer: TickPacer | null = null;
    /** As after a load that restored a pause. */
    isPaused = true;
    readonly queued: StampedRealtimeInput[] = [];
    readonly realTime = {
        queueInputs: (inputs: readonly StampedRealtimeInput[]): void => {
            this.queued.push(...inputs);
        },
    };
    readonly units = [
        { id: 'u1', ownerId: HOST },
        { id: 'u2', ownerId: JOINER },
    ];
    readonly state = { levelEventManager: { isTerminal: false } };

    constructor(public gameTick: number) {}

    getUnit(id: string): { id: string; ownerId: string } | undefined {
        return this.units.find((unit) => unit.id === id);
    }
    getExiledUnit(): undefined {
        return undefined;
    }
    getCorpse(): undefined {
        return undefined;
    }
    getExiledUnits(): [] {
        return [];
    }
    getCorpses(): [] {
        return [];
    }

    /** What the frame loop does. Returns how many ticks ran. */
    run(ticks: number): number {
        for (let i = 0; i < ticks; i++) {
            if (this.isPaused || !this.tickPacer?.beforeTick(this.gameTick + 1)) return i;
            this.gameTick++;
        }
        return ticks;
    }
}

class FakeSession implements RealtimeNetSession {
    engine: FakeEngine | null = null;
    /** Ticks of the snapshots that were loaded, in order. */
    readonly loadedTicks: number[] = [];
    readonly desyncLogs: { message: string; context?: Record<string, unknown> }[] = [];

    constructor(private readonly fingerprintPrefix = 'fp') {}

    loadFresh(): void {
        this.engine = new FakeEngine(0);
    }
    getEngine(): FakeEngine | null {
        return this.engine;
    }
    getEngineTick(): number {
        return this.engine?.gameTick ?? 0;
    }
    getSerializedSnapshot(): SerializedGameState {
        return { gameTick: this.getEngineTick() } as unknown as SerializedGameState;
    }
    getRuntimeFingerprintHex(): string {
        return `${this.fingerprintPrefix}${this.getEngineTick()}`;
    }
    getFingerprintTailPaused(): boolean {
        return false;
    }
    getFingerprintRange(from: number): { tick: number; fp: string; paused: boolean }[] {
        return [{ tick: from, fp: `${this.fingerprintPrefix}${from}`, paused: false }];
    }
    loadFromSnapshot(state: SerializedGameState, _opts: LoadFromSnapshotOpts): void {
        this.engine = new FakeEngine(state.gameTick);
        this.loadedTicks.push(state.gameTick);
    }
    startEngine(): void {}
    postBattleSyncLobbyLog(): void {}
    postDesyncLobbyLogForced(message: string, context?: Record<string, unknown>): void {
        this.desyncLogs.push({ message, context });
    }
}

type ServerApi = RealtimeBattleNetDeps['api'];

/** Keeps snapshots by tick and answers like the real one. Requests can be made to fail or to hang. */
class FakeServer implements ServerApi {
    readonly snapshots = new Map<number, SerializedGameState>();
    readonly savedTicks: number[] = [];
    failSaves = 0;
    failLoads = 0;
    holdSaves = false;
    holdLoads = false;
    private readonly held: (() => void)[] = [];

    put(tick: number): void {
        this.snapshots.set(tick, { gameTick: tick } as unknown as SerializedGameState);
    }

    async saveBattleSnapshot(...[, , body]: Parameters<ServerApi['saveBattleSnapshot']>): Promise<void> {
        if (this.holdSaves) await this.hang();
        if (this.failSaves > 0) {
            this.failSaves--;
            throw new Error('save failed');
        }
        this.snapshots.set(body.tick, body.state);
        this.savedTicks.push(body.tick);
    }

    async getBattleSnapshot(
        ...[, , { atTick = Infinity }]: Parameters<ServerApi['getBattleSnapshot']>
    ): ReturnType<ServerApi['getBattleSnapshot']> {
        if (this.holdLoads) await this.hang();
        if (this.failLoads > 0) {
            this.failLoads--;
            throw new Error('load failed');
        }
        const tick = Math.max(-1, ...[...this.snapshots.keys()].filter((t) => t <= atTick));
        const state = this.snapshots.get(tick);
        return state ? { tick, state, synchash: `fp${tick}` } : null;
    }

    /** Let every hanging request finish, in order. */
    release(): void {
        this.holdSaves = false;
        this.holdLoads = false;
        for (const resolve of this.held.splice(0)) resolve();
    }

    private hang(): Promise<void> {
        return new Promise((resolve) => this.held.push(resolve));
    }
}

class Harness {
    readonly session: FakeSession;
    readonly links = new PeerLinkTracker();
    readonly sent: RealtimeMessage[] = [];
    freshLoads = 0;
    engineReplacements = 0;
    readonly net: RealtimeBattleNet;

    constructor(
        playerId: string,
        expected: string[],
        readonly server = new FakeServer(),
        fingerprintPrefix = 'fp',
    ) {
        this.session = new FakeSession(fingerprintPrefix);
        this.net = new RealtimeBattleNet({
            session: this.session,
            api: server,
            lobbyId: 'lobby',
            gameId: 'game',
            playerId,
            hostPlayerId: HOST,
            send: (message) => this.sent.push(JSON.parse(JSON.stringify(message)) as RealtimeMessage),
            peerLinks: this.links,
            getExpectedPlayerIds: () => expected,
            loadFreshMission: async () => {
                this.freshLoads++;
                this.session.loadFresh();
            },
            onEngineReplaced: () => {
                this.engineReplacements++;
            },
        });
    }

    get engine(): FakeEngine {
        if (!this.session.engine) throw new Error('no engine loaded');
        return this.session.engine;
    }

    setLink(playerId: string, up: boolean): void {
        this.links.update([playerId], { [playerId]: up });
    }

    async start(): Promise<void> {
        void this.net.start();
        await settle();
    }

    ofKind<K extends RealtimeMessage['kind']>(kind: K): Extract<RealtimeMessage, { kind: K }>[] {
        return this.sent.filter((m): m is Extract<RealtimeMessage, { kind: K }> => m.kind === kind);
    }

    /** The epoch the host announced last. */
    get epoch(): number {
        return last(this.ofKind('rt-rebase'))?.epoch ?? 0;
    }

    /** On the host: the joiner asks for a rebase, and by default loads it. */
    async joinerRebase(reason: 'desync' | 'gap', { ready = true } = {}): Promise<void> {
        this.net.handleMessage(JOINER, { kind: 'rt-rebase-request', epoch: this.epoch, reason });
        await settle();
        if (ready) this.net.handleMessage(JOINER, { kind: 'rt-ready', epoch: this.epoch });
    }
}

/** Let promises run without moving the clock. */
const settle = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(0);
};
const advance = async (ms: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(ms);
};

const harnesses: Harness[] = [];
function harness(...args: ConstructorParameters<typeof Harness>): Harness {
    const h = new Harness(...args);
    harnesses.push(h);
    return h;
}

/** Playing alone, with the briefing closed. */
async function soloHost(server?: FakeServer): Promise<Harness> {
    const h = harness(HOST, [HOST], server);
    h.net.markBriefed();
    await h.start();
    return h;
}

/** A running battle of two, seen from the host. */
async function hostWithJoiner(): Promise<Harness> {
    const h = harness(HOST, [HOST, JOINER]);
    h.net.markBriefed();
    h.setLink(JOINER, true);
    await h.start();
    h.net.handleMessage(JOINER, { kind: 'rt-hello' });
    await settle();
    h.net.handleMessage(JOINER, { kind: 'rt-ready', epoch: h.epoch });
    h.net.handleMessage(JOINER, { kind: 'rt-status', epoch: h.epoch, simulatedTick: 0, briefed: true });
    return h;
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(1_000_000);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    for (const h of harnesses.splice(0)) h.net.stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

// ------------------------------------------------------------------ host

describe('host: starting', () => {
    it('alone, saves the fresh mission, loads the server copy and plays at once', async () => {
        const h = await soloHost();

        expect(h.freshLoads).toBe(1);
        expect(h.server.savedTicks).toEqual([0]);
        expect(h.session.loadedTicks).toEqual([0]);
        expect(h.net.getStatus().phase).toBe('running');
        expect(h.engine.run(5)).toBe(5);
    });

    it('holds a new battle until the local player closed the briefing; pausing is not possible before', async () => {
        const h = harness(HOST, [HOST]);
        await h.start();
        h.net.togglePause();
        expect(h.net.getStatus()).toMatchObject({ phase: 'briefing', pausedBy: null, waitingFor: [HOST] });
        expect(h.engine.run(1)).toBe(0);

        h.net.markBriefed();
        expect(h.net.getStatus().phase).toBe('running');
        expect(h.engine.run(1)).toBe(1);
    });

    it('puts inputs into the engine that is loaded now, not the first one', async () => {
        const h = await soloHost();
        h.engine.run(1);

        h.net.sendInput(walkRight);
        h.engine.run(1);

        expect(last(h.engine.queued)).toMatchObject({ tick: 2, playerId: HOST, input: walkRight });
    });

    it('after a page reload, goes on from the newest server snapshot and waits for the others', async () => {
        const server = new FakeServer();
        server.put(300);
        server.put(450);
        const h = harness(HOST, [HOST, JOINER], server);
        h.setLink(JOINER, true);
        await h.start();

        expect(h.freshLoads).toBe(0);
        expect(h.engine.gameTick).toBe(450);
        expect(h.net.getStatus()).toMatchObject({ phase: 'starting', waitingFor: [JOINER] });
        expect(h.engine.run(1)).toBe(0);

        h.net.handleMessage(JOINER, { kind: 'rt-hello' });
        await settle();
        expect(last(h.ofKind('rt-rebase'))?.tick).toBe(450);
        h.net.handleMessage(JOINER, { kind: 'rt-ready', epoch: h.epoch });

        expect(h.net.getStatus().phase).toBe('running');
        expect(h.engine.run(1)).toBe(1);
    });

    it('does not start the mission over when the server does not answer', async () => {
        const server = new FakeServer();
        server.put(450);
        server.failLoads = REALTIME_SERVER_QUICK_TRIES;
        const h = await soloHost(server);

        await advance(QUICK_TRIES_MS);
        expect(h.net.getNotice()).toBe('server-unreachable');
        expect(h.freshLoads).toBe(0);

        await advance(REALTIME_SERVER_SLOW_RETRY_MS);
        expect(h.net.getNotice()).toBeNull();
        expect(h.engine.gameTick).toBe(450);
        expect(h.net.getStatus().phase).toBe('running');
    });
});

describe('host: rebase', () => {
    it('never replaces the engine inside its own frame loop', async () => {
        const h = await soloHost();
        const before = h.engine;
        before.run(3);
        before.gameTick += 5; // Moved without the net: the next tick asks for a rebase.

        expect(before.run(1)).toBe(0);
        expect(h.engine).toBe(before);

        await settle();
        expect(h.engine).not.toBe(before);
        expect(h.engine.gameTick).toBe(8);
        expect(h.engine.run(1)).toBe(1);
    });

    it('tries a failed save again', async () => {
        const server = new FakeServer();
        server.failSaves = REALTIME_SERVER_QUICK_TRIES - 1;
        const h = await soloHost(server);
        expect(h.net.getStatus().phase).toBe('starting');

        await advance(QUICK_TRIES_MS);

        expect(h.net.getStatus().phase).toBe('running');
        expect(h.net.getNotice()).toBeNull();
        expect(server.savedTicks).toEqual([0]);
    });

    it('says so when the server stays away, and goes on once it is back', async () => {
        const server = new FakeServer();
        server.failSaves = REALTIME_SERVER_QUICK_TRIES;
        const h = await soloHost(server);
        const listener = vi.fn();
        h.net.subscribe(listener);

        await advance(QUICK_TRIES_MS);
        expect(h.net.getNotice()).toBe('server-unreachable');
        expect(listener).toHaveBeenCalled();
        expect(h.ofKind('rt-rebase')).toHaveLength(0);

        await advance(REALTIME_SERVER_SLOW_RETRY_MS);
        expect(h.net.getNotice()).toBeNull();
        expect(h.net.getStatus().phase).toBe('running');
    });

    it('drops an announced rebase that is overtaken by a new one', async () => {
        const h = await hostWithJoiner();
        const loadsBefore = h.session.loadedTicks.length;
        h.server.holdLoads = true;
        await h.joinerRebase('gap', { ready: false });
        const overtaken = h.epoch;
        await h.joinerRebase('gap', { ready: false });
        expect(h.epoch).toBeGreaterThan(overtaken);

        h.server.release();
        await settle();
        expect(h.session.loadedTicks).toHaveLength(loadsBefore + 1);

        h.net.handleMessage(JOINER, { kind: 'rt-ready', epoch: h.epoch });
        expect(h.net.getStatus().phase).toBe('running');
    });

    it('offers to go on without a player who never gets ready', async () => {
        const h = await hostWithJoiner();
        await h.joinerRebase('gap', { ready: false });
        expect(h.net.getStatus()).toMatchObject({ phase: 'resyncing', waitingFor: [JOINER] });

        await advance(REALTIME_STALLED_REBASE_MS + REALTIME_TIMER_MS);
        expect(h.net.getStatus()).toMatchObject({ phase: 'waiting', waitingFor: [JOINER] });

        h.net.continueWithout(JOINER);
        expect(h.net.getStatus()).toMatchObject({ phase: 'running', absent: [JOINER] });
    });

    it('pauses after repeated desyncs until someone resumes, then counts from zero', async () => {
        const h = await hostWithJoiner();
        for (let i = 1; i < REALTIME_DESYNC_LIMIT; i++) {
            await h.joinerRebase('desync');
            expect(h.net.getStatus().phase).toBe('running');
        }

        await h.joinerRebase('desync');
        expect(h.net.getStatus().phase).toBe('paused');
        expect(h.net.getNotice()).toBe('repeated-desync');
        expect(h.engine.run(1)).toBe(0);
        expect(h.session.desyncLogs).toHaveLength(1);

        h.net.togglePause();
        expect(h.net.getStatus().phase).toBe('running');
        expect(h.net.getNotice()).toBeNull();
        await h.joinerRebase('desync');
        expect(h.net.getStatus().phase).toBe('running');
    });
});

describe('host: pause and snapshots', () => {
    it('stops and goes on with the pause key', async () => {
        const h = await soloHost();
        h.engine.run(3);

        h.net.togglePause();
        expect(h.net.getStatus()).toMatchObject({ phase: 'paused', pausedBy: HOST });
        expect(h.engine.run(5)).toBe(0);

        h.net.togglePause();
        expect(h.net.getStatus().phase).toBe('running');
        expect(h.engine.run(5)).toBe(5);
    });

    it('saves once when the battle is paused', async () => {
        const h = await soloHost();
        h.engine.run(7);
        h.net.togglePause();
        await advance(REALTIME_TIMER_MS * 5);

        expect(h.server.savedTicks).toEqual([0, 7]);
    });

    it('saves regularly, one upload at a time', async () => {
        const h = await soloHost();
        h.engine.run(REALTIME_SNAPSHOT_INTERVAL_TICKS - 1);
        await advance(REALTIME_TIMER_MS);
        expect(h.server.savedTicks).toEqual([0]);

        h.server.holdSaves = true;
        h.engine.run(1);
        await advance(REALTIME_TIMER_MS);
        h.engine.run(REALTIME_SNAPSHOT_INTERVAL_TICKS);
        await advance(REALTIME_TIMER_MS);
        h.server.release();
        await settle();
        expect(h.server.savedTicks).toEqual([0, REALTIME_SNAPSHOT_INTERVAL_TICKS]);

        await advance(REALTIME_TIMER_MS);
        expect(h.server.savedTicks).toEqual([0, REALTIME_SNAPSHOT_INTERVAL_TICKS, REALTIME_SNAPSHOT_INTERVAL_TICKS * 2]);
    });

    it('does not save a battle that is over', async () => {
        const h = await soloHost();
        h.engine.run(REALTIME_SNAPSHOT_INTERVAL_TICKS);
        h.engine.state.levelEventManager.isTerminal = true;
        await advance(REALTIME_TIMER_MS);

        expect(h.server.savedTicks).toEqual([0]);
    });
});

// ------------------------------------------------------------------ joiner

describe('joiner', () => {
    /** A joiner that loaded the battle at tick 100. */
    async function joined(fingerprintPrefix?: string): Promise<Harness> {
        const server = new FakeServer();
        server.put(100);
        const h = harness(JOINER, [HOST, JOINER], server, fingerprintPrefix);
        h.setLink(HOST, true);
        await h.start();
        h.net.handleMessage(HOST, { kind: 'rt-rebase', epoch: 1, tick: 100 });
        await settle();
        return h;
    }

    it('asks for the battle, loads the announced snapshot, reports ready and plays the closed ticks', async () => {
        const server = new FakeServer();
        server.put(100);
        const h = harness(JOINER, [HOST, JOINER], server);
        h.setLink(HOST, true);
        await h.start();
        expect(h.ofKind('rt-hello')).toHaveLength(1);
        expect(h.session.engine).toBeNull();

        h.net.handleMessage(HOST, { kind: 'rt-rebase', epoch: 1, tick: 100 });
        await settle();
        expect(h.freshLoads).toBe(0);
        expect(h.session.loadedTicks).toEqual([100]);
        expect(h.ofKind('rt-ready')).toEqual([{ kind: 'rt-ready', epoch: 1 }]);
        expect(h.engineReplacements).toBe(1);

        h.net.handleMessage(HOST, { kind: 'rt-ticks', epoch: 1, from: 101, through: 102, inputs: [] });
        expect(h.engine.run(5)).toBe(2);
    });

    it('says hello when the host link comes up', async () => {
        const h = harness(JOINER, [HOST, JOINER]);
        await h.start();
        expect(h.ofKind('rt-hello')).toHaveLength(0);
        expect(h.net.getStatus().waitingFor).toEqual([HOST]);

        h.setLink(HOST, true);
        expect(h.ofKind('rt-hello')).toHaveLength(1);
    });

    it('loads only the newest announced snapshot', async () => {
        const h = await joined();
        h.server.put(200);
        h.server.put(300);
        h.server.holdLoads = true;
        h.net.handleMessage(HOST, { kind: 'rt-rebase', epoch: 2, tick: 200 });
        h.net.handleMessage(HOST, { kind: 'rt-rebase', epoch: 3, tick: 300 });
        h.server.release();
        await settle();

        expect(h.session.loadedTicks).toEqual([100, 300]);
        expect(h.ofKind('rt-ready').map((m) => m.epoch)).toEqual([1, 3]);
    });

    it('does not accept an older snapshot, and asks the host again', async () => {
        const h = await joined();
        h.net.handleMessage(HOST, { kind: 'rt-rebase', epoch: 2, tick: 200 }); // The server only has tick 100.
        await advance(QUICK_TRIES_MS);

        expect(h.session.loadedTicks).toEqual([100]);
        expect(h.ofKind('rt-ready').map((m) => m.epoch)).toEqual([1]);
        expect(h.ofKind('rt-rebase-request')).toEqual([{ kind: 'rt-rebase-request', epoch: 2, reason: 'gap' }]);
    });

    it('asks the host to pause and to resume', async () => {
        const h = await joined();
        const state = (phase: 'running' | 'paused', pausedBy: string | null): RealtimeMessage => ({
            kind: 'rt-state',
            epoch: 1,
            status: { phase, pausedBy, waitingFor: [], absent: [] },
        });

        h.net.handleMessage(HOST, state('running', null));
        h.net.togglePause();
        h.net.handleMessage(HOST, state('paused', JOINER));
        h.net.togglePause();

        expect(h.ofKind('rt-set-paused').map((m) => m.paused)).toEqual([true, false]);
    });

    it('writes down both fingerprints of a desync', async () => {
        const h = await joined('other');
        h.net.handleMessage(HOST, {
            kind: 'rt-ticks',
            epoch: 1,
            from: 101,
            through: 102,
            inputs: [],
            fingerprint: { tick: 101, fp: 'fp101' },
        });
        h.engine.run(2);
        await advance(REALTIME_TIMER_MS);

        expect(h.session.desyncLogs).toHaveLength(1);
        expect(h.session.desyncLogs[0].context).toMatchObject({ hostFingerprint: 'fp101', localFingerprint: 'other101' });
        expect(h.ofKind('rt-rebase-request').map((m) => m.reason)).toEqual(['desync']);
    });
});

// ------------------------------------------------------------------ stopping

describe('stop', () => {
    it('sends the last ticks, holds the battle and lets go of timers and links', async () => {
        const h = await hostWithJoiner();
        const { engine } = h;
        engine.run(1);
        engine.run(1); // Without inputs, this tick waits for the next one before it is sent.

        h.net.stop();

        expect(last(h.ofKind('rt-ticks'))?.through).toBe(engine.gameTick);
        expect(engine.run(1)).toBe(0);
        expect(vi.getTimerCount()).toBe(0);

        const sentBefore = h.sent.length;
        h.setLink(JOINER, false);
        h.net.sendInput(walkRight);
        h.net.handleMessage(JOINER, { kind: 'rt-hello' });
        expect(h.sent).toHaveLength(sentBefore);
    });

    it('during a load leaves the session alone', async () => {
        const server = new FakeServer();
        server.put(450);
        server.holdLoads = true;
        const h = await soloHost(server);

        h.net.stop();
        server.release();
        await settle();

        expect(h.session.engine).toBeNull();
        expect(h.freshLoads).toBe(0);
        expect(h.engineReplacements).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('while waiting to try again leaves no timer behind', async () => {
        const server = new FakeServer();
        server.failSaves = REALTIME_SERVER_QUICK_TRIES;
        const h = await soloHost(server);

        h.net.stop();

        expect(vi.getTimerCount()).toBe(0);
        await advance(QUICK_TRIES_MS);
        expect(server.savedTicks).toEqual([]);
    });
});
