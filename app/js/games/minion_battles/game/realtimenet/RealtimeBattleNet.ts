/**
 * Real time mode: joins the battle session, the engine and the server to the message logic. The rules of who may play
 * when live in `RealtimeHostSequencer` (host) and `RealtimeClientFollower` (everyone else); this class owns the one
 * that fits the local player and does everything that takes time: loading engines, saving snapshots, the timer.
 *
 * - **Engine.** Every load builds a new engine, so the engine is always read from the session, and each new one gets
 *   the pacer ({@link RealtimeBattleNet.attachPacer}). The session's own `netAdapter` stays null.
 * - **Rebase.** Host: save a snapshot, announce it, load the server's copy, report ready. Joiner: load the announced
 *   one, report ready. A joiner never builds the battle from the seed.
 * - **Jobs.** Each load or rebase is a job, and only the newest one counts. A job checks {@link isCurrent} after every
 *   wait, so one that was overtaken, or whose page is gone, never touches the session. No job replaces the engine
 *   before its first wait: a rebase can be asked for from inside the engine's frame loop.
 */
import type { AdminCommand } from '../admin/adminCommandTypes';
import type { BattleSession } from '../BattleSession';
import type { PeerLinkTracker } from '../battlenet/PeerLinkTracker';
import type { BattleApi } from '../battlenet/types';
import { startLoopClock, type StopLoopClock } from '../loopClock';
import { REALTIME_SNAPSHOT_INTERVAL_TICKS } from '../realtime/realtimeConstants';
import type { RealTimeController } from '../realtime/RealTimeController';
import type { RealtimeInput, StampedRealtimeInput } from '../realtime/realtimeTypes';
import type { TickPacer } from '../tickPacer';
import type { SerializedGameState } from '../types';
import { RealtimeClientFollower, type RealtimeFingerprintMismatch } from './RealtimeClientFollower';
import { RealtimeHostSequencer } from './RealtimeHostSequencer';
import type { RealtimeMessage, RealtimeNet, RealtimeRebaseReason, RealtimeStatus } from './realtimeNetTypes';

/** Beat of the timer that sends leftovers, reports and notices silence. */
export const REALTIME_TIMER_MS = 50;
/** Quick tries of a server request before the player is told (host) or the host is asked again (joiner). */
export const REALTIME_SERVER_QUICK_TRIES = 3;
export const REALTIME_SERVER_RETRY_MS = 300;
export const REALTIME_SERVER_SLOW_RETRY_MS = 3000;
/** A rebase that waits this long for a player shows as `waiting`, so the others can go on without them. */
export const REALTIME_STALLED_REBASE_MS = 4000;
/** This many desync rebases within the window stop the battle until someone resumes it. */
export const REALTIME_DESYNC_LIMIT = 3;
export const REALTIME_DESYNC_WINDOW_MS = 60_000;

/** A problem {@link RealtimeStatus} has no word for. */
export type RealtimeNetNotice = 'server-unreachable' | 'repeated-desync';

interface OwnedUnit {
    readonly id: string;
    readonly ownerId: string;
}

/** The parts of a `GameEngine` this class uses. */
export interface RealtimeNetEngine {
    tickPacer: TickPacer | null;
    isPaused: boolean;
    readonly realTime: Pick<RealTimeController, 'queueInputs'> | null;
    readonly units: readonly OwnedUnit[];
    getUnit(id: string): OwnedUnit | undefined;
    getExiledUnit(id: string): OwnedUnit | undefined;
    getCorpse(id: string): OwnedUnit | undefined;
    getExiledUnits(): readonly { readonly unit: OwnedUnit }[];
    getCorpses(): readonly { readonly unit: OwnedUnit }[];
    readonly state: { readonly levelEventManager: { readonly isTerminal: boolean } };
}

/** The parts of a `BattleSession` this class uses. */
export type RealtimeNetSession = Pick<
    BattleSession,
    | 'getEngineTick'
    | 'getSerializedSnapshot'
    | 'getRuntimeFingerprintHex'
    | 'getFingerprintTailPaused'
    | 'getFingerprintRange'
    | 'loadFromSnapshot'
    | 'startEngine'
    | 'postBattleSyncLobbyLog'
    | 'postDesyncLobbyLogForced'
> & { getEngine(): RealtimeNetEngine | null };

export interface RealtimeBattleNetDeps {
    session: RealtimeNetSession;
    api: Pick<BattleApi, 'saveBattleSnapshot' | 'getBattleSnapshot'>;
    lobbyId: string;
    gameId: string;
    playerId: string;
    /** The local player is the host when this is their own id. */
    hostPlayerId: string;
    /** Broadcast over the mesh. */
    send(message: RealtimeMessage): void;
    peerLinks: Pick<PeerLinkTracker, 'isLinked' | 'subscribe'>;
    /** Players with a character in this battle. Read live. */
    getExpectedPlayerIds(): readonly string[];
    /** Host only: load the battle into the session from the mission and its seed. */
    loadFreshMission(): Promise<void>;
    /** The session has a new engine (and camera), and inputs can be sent. */
    onEngineReplaced?(): void;
    /** Wall clock in ms. */
    now?(): number;
}

type ServerSnapshot = { tick: number; state: SerializedGameState; synchash: string | null };

export class RealtimeBattleNet implements RealtimeNet {
    /** Set on a joiner. Its unconfirmed and buffered inputs are what drawing the own unit ahead needs. */
    readonly follower: RealtimeClientFollower | null;
    /** Set on the host. */
    private readonly sequencer: RealtimeHostSequencer | null;
    private readonly role: RealtimeHostSequencer | RealtimeClientFollower;
    private readonly now: () => number;

    private started = false;
    private stopped = false;
    /** Number of the newest job. */
    private job = 0;
    private stopTimer: StopLoopClock | null = null;
    private unsubscribeLinks: (() => void) | null = null;
    private readonly retryTimers = new Set<ReturnType<typeof setTimeout>>();

    private uploading = false;
    private lastSavedTick = -1;
    private nextUploadAtMs = 0;

    private readonly listeners = new Set<() => void>();
    private status: RealtimeStatus;
    private notice: RealtimeNetNotice | null = null;
    private published = '';
    private rebaseStalledSinceMs: number | null = null;
    private serverUnreachable = false;
    private desyncTimesMs: number[] = [];
    /** The battle was paused for repeated desyncs, and nobody has resumed it yet. */
    private desyncStop = false;

    constructor(private readonly deps: RealtimeBattleNetDeps) {
        this.now = deps.now ?? (() => Date.now());
        if (deps.playerId === deps.hostPlayerId) {
            this.sequencer = this.createSequencer();
            this.follower = null;
            this.role = this.sequencer;
        } else {
            this.follower = this.createFollower();
            this.sequencer = null;
            this.role = this.follower;
        }
        this.status = this.role.getStatus();
    }

    // ---------------------------------------------------------------- lifetime

    /**
     * Host: load the battle (the newest server snapshot after a page reload, else the mission), then wait for the
     * players. Joiner: ask the host for the battle. Rejects when the mission cannot be loaded.
     */
    async start(): Promise<void> {
        if (this.started || this.stopped) return;
        this.started = true;
        this.unsubscribeLinks = this.deps.peerLinks.subscribe(() => {
            this.role.refreshLinks();
            this.refreshStatus();
        });
        this.stopTimer = startLoopClock(REALTIME_TIMER_MS, () => this.onTimer());
        if (this.sequencer && !(await this.loadHostBattle())) return;
        this.role.start();
        this.refreshStatus();
    }

    /** Send what is still waiting, then let go of everything. The battle stands still from here on. */
    stop(): void {
        if (this.stopped) return;
        // The last ticks before a victory may still wait for a fuller bundle.
        if (this.started) this.role.pump();
        this.stopped = true;
        this.job++;
        this.stopTimer?.();
        this.stopTimer = null;
        this.unsubscribeLinks?.();
        this.unsubscribeLinks = null;
        for (const timer of this.retryTimers) clearTimeout(timer);
        this.retryTimers.clear();
        this.listeners.clear();
        const engine = this.deps.session.getEngine();
        if (engine) {
            engine.isPaused = true;
            engine.tickPacer = null;
        }
    }

    // ---------------------------------------------------------------- RealtimeNet

    sendInput(input: RealtimeInput): void {
        if (!this.started || this.stopped) return;
        if (this.sequencer) this.sequencer.submitLocalInput(input);
        else this.follower?.submitInput(input);
    }

    markBriefed(): void {
        if (this.stopped) return;
        if (this.sequencer) this.sequencer.markBriefed(this.deps.playerId);
        else this.follower?.markBriefed();
        this.refreshStatus();
    }

    /** Pause or resume. Does nothing while the battle stands still for another reason. */
    togglePause(): void {
        if (this.stopped) return;
        const { phase } = this.status;
        if (phase !== 'running' && phase !== 'paused') return;
        const paused = phase === 'running';
        if (this.sequencer) this.sequencer.setPaused(this.deps.playerId, paused);
        else this.follower?.setPaused(paused);
        this.refreshStatus();
    }

    continueWithout(playerId: string): void {
        if (this.stopped) return;
        this.role.continueWithout(playerId);
        this.refreshStatus();
    }

    /** Admin commands are not part of real-time battles yet: null means it was not sent. */
    issueAdminCommand(_command: AdminCommand): string | null {
        return null;
    }

    /** The same object until something changes (safe for `useSyncExternalStore`). */
    getStatus(): RealtimeStatus {
        return this.status;
    }

    getNotice(): RealtimeNetNotice | null {
        return this.notice;
    }

    /** Called when the status or the notice changed. */
    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    handleMessage(fromPlayerId: string, message: RealtimeMessage): void {
        if (this.stopped) return;
        // A joiner that is not ready to load yet asks again when it is. The host can take a hello at any time.
        if (this.follower && !this.started) return;
        this.role.handleMessage(fromPlayerId, message);
        this.refreshStatus();
    }

    // ---------------------------------------------------------------- wiring

    private createSequencer(): RealtimeHostSequencer {
        const { session, peerLinks, hostPlayerId } = this.deps;
        return new RealtimeHostSequencer({
            hostPlayerId,
            now: this.now,
            send: (message) => this.deps.send(message),
            applyInputs: (inputs) => this.applyInputs(inputs),
            getExpectedPlayerIds: () => this.deps.getExpectedPlayerIds(),
            isLinked: (playerId) => peerLinks.isLinked(playerId),
            isUnitOwner: (playerId, unitId) => {
                const engine = session.getEngine();
                // The dead and exiled too: a key released meanwhile must still reach them.
                const unit = engine?.getUnit(unitId) ?? engine?.getExiledUnit(unitId) ?? engine?.getCorpse(unitId);
                return unit?.ownerId === playerId;
            },
            getUnitIdsOf: (playerId) => {
                const engine = session.getEngine();
                if (!engine) return [];
                const away = [...engine.getExiledUnits(), ...engine.getCorpses()].map(({ unit }) => unit);
                return [...engine.units, ...away].filter((unit) => unit.ownerId === playerId).map((unit) => unit.id);
            },
            fingerprintAt: (tick) => this.fingerprintAt(tick),
            requestRebase: (reason, playerId) => this.beginHostRebase(reason, playerId),
            onStatusChanged: () => this.refreshStatus(),
        });
    }

    private createFollower(): RealtimeClientFollower {
        const { session, peerLinks, playerId, hostPlayerId } = this.deps;
        return new RealtimeClientFollower({
            playerId,
            hostPlayerId,
            now: this.now,
            send: (message) => this.deps.send(message),
            applyInputs: (inputs) => this.applyInputs(inputs),
            getEngineTick: () => session.getEngineTick(),
            isLinked: (id) => peerLinks.isLinked(id),
            fingerprintAt: (tick) => this.fingerprintAt(tick),
            loadRebase: (epoch, tick) => void this.loadJoinerRebase(epoch, tick),
            onFingerprintMismatch: (mismatch) => this.handleMismatch(mismatch),
            onStatusChanged: () => this.refreshStatus(),
        });
    }

    private applyInputs(inputs: readonly StampedRealtimeInput[]): void {
        this.deps.session.getEngine()?.realTime?.queueInputs(inputs);
    }

    private fingerprintAt(tick: number): string | null {
        return this.deps.session.getFingerprintRange(tick, tick)[0]?.fp ?? null;
    }

    private onTimer(): void {
        this.role.pump();
        this.refreshStatus();
        this.saveSnapshotWhenDue();
    }

    // ---------------------------------------------------------------- loading and rebase

    private isCurrent(job: number): boolean {
        return !this.stopped && job === this.job;
    }

    /** False when the page went away meanwhile. */
    private async loadHostBattle(): Promise<boolean> {
        const { session, api, lobbyId, gameId, playerId } = this.deps;
        const job = ++this.job;
        // Never fall back to the mission because the server did not answer: that would throw a running battle away.
        const loaded = await this.tryServer(job, async () => {
            const latest = await api.getBattleSnapshot(lobbyId, gameId, { playerId });
            if (latest && this.isCurrent(job)) this.installSnapshot(latest);
        });
        if (!loaded) return false;
        if (!session.getEngine()) {
            await this.deps.loadFreshMission();
            if (!this.isCurrent(job)) return false;
            this.attachPacer();
            session.startEngine();
        }
        this.deps.onEngineReplaced?.();
        return true;
    }

    private beginHostRebase(reason: RealtimeRebaseReason, playerId: string | null): void {
        const job = ++this.job;
        if (reason === 'desync' && this.isRepeatedDesync()) this.stopForDesyncs(playerId);
        queueMicrotask(() => void this.runHostRebase(job, reason, playerId));
    }

    private async runHostRebase(job: number, reason: RealtimeRebaseReason, playerId: string | null): Promise<void> {
        const { session } = this.deps;
        if (!this.sequencer || !this.isCurrent(job)) return;
        let tick = 0;
        // Ticks are stopped, so every try saves the same state.
        const saved = await this.tryServer(job, async () => {
            tick = await this.saveSnapshot();
        });
        if (!saved) return;
        const epoch = this.sequencer.startEpoch(tick);
        const loaded = await this.tryServer(job, () => this.loadServerSnapshot(job, tick));
        if (!loaded) return;
        this.sequencer.markHostReady(epoch);
        this.deps.onEngineReplaced?.();
        session.postBattleSyncLobbyLog(`Real time: rebase (${reason})`, { reason, playerId, epoch }, tick);
    }

    private async loadJoinerRebase(epoch: number, tick: number): Promise<void> {
        const job = ++this.job;
        const loaded = await this.tryServer(job, () => this.loadServerSnapshot(job, tick), { giveUp: true });
        if (!this.follower || !this.isCurrent(job)) return;
        if (!loaded) {
            this.follower.requestRebase('gap');
            return;
        }
        this.follower.epochLoaded(epoch);
        this.deps.onEngineReplaced?.();
    }

    private async loadServerSnapshot(job: number, tick: number): Promise<void> {
        const { api, lobbyId, gameId, playerId } = this.deps;
        const snapshot = await api.getBattleSnapshot(lobbyId, gameId, { playerId, atTick: tick });
        if (!this.isCurrent(job)) return;
        // The server answers with the newest one up to that tick, which may be an older one.
        if (snapshot?.tick !== tick) throw new Error(`no snapshot of tick ${tick}, got ${snapshot?.tick ?? 'none'}`);
        this.installSnapshot(snapshot);
    }

    private installSnapshot({ tick, state, synchash }: ServerSnapshot): void {
        this.deps.session.loadFromSnapshot(state, {
            ordersBakedThroughTick: tick === 0 ? -1 : tick,
            checkpointRuntimeFingerprintHex: synchash,
        });
        this.attachPacer();
        this.lastSavedTick = tick;
    }

    /** Must follow every engine load at once, before the engine's loop gets a turn. */
    private attachPacer(): void {
        const engine = this.deps.session.getEngine();
        if (!engine) return;
        engine.tickPacer = this.role;
        // A saved pause must not outlive the load: here only the pacer stops the battle.
        engine.isPaused = false;
    }

    /**
     * Run a server request until it works. False when the job was overtaken or, with `giveUp`, when the quick tries
     * are used up. Without it the player is told, and it goes on at a slower pace.
     */
    private async tryServer(job: number, request: () => Promise<void>, { giveUp = false } = {}): Promise<boolean> {
        for (let tries = 1; this.isCurrent(job); tries++) {
            try {
                await request();
                if (!this.isCurrent(job)) return false;
                this.setServerUnreachable(false);
                return true;
            } catch (err) {
                if (!this.isCurrent(job)) return false;
                console.warn('[RealtimeBattleNet] snapshot request failed', err);
            }
            const quick = tries < REALTIME_SERVER_QUICK_TRIES;
            if (!quick && giveUp) return false;
            if (!quick) this.setServerUnreachable(true);
            await this.wait(quick ? REALTIME_SERVER_RETRY_MS : REALTIME_SERVER_SLOW_RETRY_MS);
        }
        return false;
    }

    /** Never resolves once stopped. */
    private wait(ms: number): Promise<void> {
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                this.retryTimers.delete(timer);
                resolve();
            }, ms);
            this.retryTimers.add(timer);
        });
    }

    // ---------------------------------------------------------------- snapshots

    /** Host: save the engine as it is now. Returns the tick. The server's answer also has the tick it now stands at. */
    private async saveSnapshot(): Promise<number> {
        const { session, api, lobbyId, gameId, playerId } = this.deps;
        const tick = session.getEngineTick();
        await api.saveBattleSnapshot(lobbyId, gameId, {
            playerId,
            tick,
            state: session.getSerializedSnapshot(),
            checkpointFingerprint: session.getRuntimeFingerprintHex(),
            checkpointFingerprintPaused: session.getFingerprintTailPaused(),
        });
        this.lastSavedTick = Math.max(this.lastSavedTick, tick);
        return tick;
    }

    /** Host: save every few seconds, and once when the battle stops, so a page reload loses little. */
    private saveSnapshotWhenDue(): void {
        if (!this.sequencer || this.uploading || this.now() < this.nextUploadAtMs) return;
        // Before the first start, and during a rebase (which saves by itself), there is nothing to add.
        if (this.sequencer.getRebaseStage() !== 'none' || this.status.phase === 'starting') return;
        const { session } = this.deps;
        const engine = session.getEngine();
        if (!engine || engine.state.levelEventManager.isTerminal) return;
        const newTicks = session.getEngineTick() - this.lastSavedTick;
        if (newTicks <= 0) return;
        if (newTicks < REALTIME_SNAPSHOT_INTERVAL_TICKS && !this.sequencer.isHalted()) return;
        this.uploading = true;
        this.saveSnapshot()
            .catch((err: unknown) => {
                console.warn('[RealtimeBattleNet] periodic snapshot failed', err);
                this.nextUploadAtMs = this.now() + REALTIME_SERVER_SLOW_RETRY_MS;
            })
            .finally(() => {
                this.uploading = false;
            });
    }

    // ---------------------------------------------------------------- desyncs

    private isRepeatedDesync(): boolean {
        const nowMs = this.now();
        this.desyncTimesMs = this.desyncTimesMs.filter((atMs) => nowMs - atMs < REALTIME_DESYNC_WINDOW_MS);
        this.desyncTimesMs.push(nowMs);
        return this.desyncTimesMs.length >= REALTIME_DESYNC_LIMIT;
    }

    /** Host: something keeps going wrong. The rebase still runs, but the battle then waits for a player to resume it. */
    private stopForDesyncs(playerId: string | null): void {
        this.desyncStop = true;
        this.sequencer?.setPaused(this.deps.playerId, true);
        this.deps.session.postDesyncLobbyLogForced('Real time: paused after repeated desyncs', {
            desyncedPlayerId: playerId,
            epoch: this.sequencer?.getEpoch(),
            hostFingerprint: this.deps.session.getRuntimeFingerprintHex(),
        });
    }

    /** Joiner: only this client knows both fingerprints, so it writes them down. */
    private handleMismatch({ epoch, tick, hostFingerprint, localFingerprint }: RealtimeFingerprintMismatch): void {
        this.desyncStop = this.isRepeatedDesync();
        this.deps.session.postDesyncLobbyLogForced(
            this.desyncStop ? 'Real time: repeated desync' : 'Real time: desync',
            { epoch, hostFingerprint, localFingerprint, recentDesyncs: this.desyncTimesMs.length },
            tick,
        );
    }

    // ---------------------------------------------------------------- status

    private setServerUnreachable(unreachable: boolean): void {
        this.serverUnreachable = unreachable;
        this.refreshStatus();
    }

    /** Read the status again and tell the listeners when it changed. */
    private refreshStatus(): void {
        if (this.stopped) return;
        const previousPhase = this.status.phase;
        const status = this.withStalledRebase(this.role.getStatus());
        if (this.desyncStop && previousPhase !== 'running' && status.phase === 'running') {
            this.desyncStop = false;
            // Resumed by a player: the count starts again.
            if (previousPhase === 'paused') this.desyncTimesMs = [];
        }
        const notice = this.currentNotice(status);
        const serialized = JSON.stringify([status, notice]);
        if (serialized === this.published) return;
        this.published = serialized;
        this.status = status;
        this.notice = notice;
        for (const listener of [...this.listeners]) listener();
    }

    private currentNotice(status: RealtimeStatus): RealtimeNetNotice | null {
        if (this.serverUnreachable) return 'server-unreachable';
        return this.desyncStop && status.phase === 'paused' ? 'repeated-desync' : null;
    }

    private withStalledRebase(status: RealtimeStatus): RealtimeStatus {
        if (status.phase !== 'resyncing' || status.waitingFor.length === 0) {
            this.rebaseStalledSinceMs = null;
            return status;
        }
        this.rebaseStalledSinceMs ??= this.now();
        const isStalled = this.now() - this.rebaseStalledSinceMs >= REALTIME_STALLED_REBASE_MS;
        return isStalled ? { ...status, phase: 'waiting' } : status;
    }
}
