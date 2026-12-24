/**
 * Real time mode, joiner side: runs exactly the ticks the host closed, with the inputs the host put in them. The host
 * side is `RealtimeHostSequencer`; `RealtimeBattleNet` owns both and does the async work (engine, snapshots, timers).
 *
 * - **Ticks** arrive in bundles that must be contiguous. They wait in a short buffer, so uneven arrival does not show;
 *   {@link RealtimeClientFollower.timeScale} keeps about `REALTIME_JITTER_TARGET_TICKS` in it. When the host stops,
 *   everything it closed is played, then the battle halts.
 * - **Joining and recovering** is one path. `rt-hello` (at the start and whenever the host link comes back) or
 *   `rt-rebase-request` (a gap, a desync, a snapshot that would not load) is answered with `rt-rebase`; the owner
 *   loads that snapshot (`deps.loadRebase`) and calls {@link RealtimeClientFollower.epochLoaded}. Ticks of the new
 *   epoch that arrive meanwhile are kept. Both requests are repeated until they are answered.
 * - **Own inputs** are sent at once and remembered until a bundle shows the host has dealt with them. After a rebase
 *   the open ones are sent again (the host drops the ones it already has), and so are the keys still held.
 *
 * - **Briefing.** That the local player closed the objectives card goes out with every status report, so neither a lost
 *   message nor a reloaded host can lose it.
 *
 * Only the host is listened to: every message is a broadcast, so other joiners' messages arrive here too.
 */
import {
    REALTIME_BUNDLE_TICKS,
    REALTIME_JITTER_TARGET_TICKS,
    REALTIME_STATUS_INTERVAL_MS,
} from '../realtime/realtimeConstants';
import type { RealtimeInput, StampedRealtimeInput, SteerDirection } from '../realtime/realtimeTypes';
import type { TickPacer } from '../tickPacer';
import { realtimeInputSlot } from './realtimeMessages';
import type { RealtimeMessage, RealtimeRebaseReason, RealtimeStatus } from './realtimeNetTypes';

export const REALTIME_MAX_CATCH_UP_SCALE = 3;
/** How much faster (or slower) the battle runs per tick too many (or too few) in the buffer. */
export const REALTIME_CATCH_UP_PER_TICK = 0.1;
export const REALTIME_HELLO_RETRY_MS = 1000;
export const REALTIME_REBASE_REQUEST_RETRY_MS = 3000;
/** No word from the host for this long: it is gone, even if the link still looks up. The host speaks every second. */
export const REALTIME_HOST_SILENCE_MS = 3000;
/** An own input the host never used (refused, or lost with a link) is forgotten after this many further ticks. */
export const REALTIME_UNCONFIRMED_EXPIRY_TICKS = 180;
const MAX_UNCONFIRMED_INPUTS = 128;

export interface RealtimeClientFollowerDeps {
    playerId: string;
    hostPlayerId: string;
    /** Wall clock in ms (`Date.now`). Sequence numbers come from it, so it must not restart with the page. */
    now(): number;
    /** Broadcast over the mesh. Lost while the link is down, which is fine. */
    send(message: RealtimeMessage): void;
    /** Hand inputs for the tick that is about to run to the local engine. */
    applyInputs(inputs: readonly StampedRealtimeInput[]): void;
    /** The local engine's last simulated tick. Asked only while an epoch is loaded. */
    getEngineTick(): number;
    /** Whether the mesh link to this player (always the host) is up. */
    isLinked(playerId: string): boolean;
    /** The local fingerprint of a simulated tick; null when the engine no longer has it. */
    fingerprintAt(tick: number): string | null;
    /**
     * Load the server snapshot of `tick`, put this follower on the new engine, then call `epochLoaded(epoch)`. If it
     * cannot be loaded, call `requestRebase('gap')`. A newer call makes a running one void. The old engine is already
     * stopped.
     */
    loadRebase(epoch: number, tick: number): void;
    /** For the log. The rebase is requested already. */
    onFingerprintMismatch?(mismatch: RealtimeFingerprintMismatch): void;
    onStatusChanged?(): void;
}

export interface RealtimeFingerprintMismatch {
    epoch: number;
    tick: number;
    hostFingerprint: string;
    localFingerprint: string;
}

/** An input of the local player that no bundle has settled yet. */
export interface UnconfirmedRealtimeInput {
    readonly seq: number;
    readonly input: RealtimeInput;
    readonly sentAtMs: number;
    /** The last tick known to be closed when it was sent. */
    readonly sentAtTick: number;
}

export class RealtimeClientFollower implements TickPacer {
    /** The epoch being played or loaded; 0 before the first. */
    private epoch = 0;
    private epochTick = 0;
    private loaded = false;
    /** Last tick the engine was allowed to run. */
    private releasedThrough = 0;
    /** Last tick the host closed, as far as we know. */
    private receivedThrough = 0;
    /** Inputs of received ticks that did not run yet, by tick. */
    private readonly buffered = new Map<number, StampedRealtimeInput[]>();
    private pendingChecks: { tick: number; fp: string }[] = [];

    private started = false;
    private hostLinked = false;
    private hostStatus: RealtimeStatus | null = null;
    private lastHostMessageAtMs = 0;
    private lastStatusSentAtMs = Number.NEGATIVE_INFINITY;
    private briefed = false;
    /** Said hello, and no `rt-rebase` came since. */
    private awaitingBattle = false;
    private lastHelloAtMs = Number.NEGATIVE_INFINITY;
    private rebaseRequest: { reason: RealtimeRebaseReason; sentAtMs: number } | null = null;

    private seq = 0;
    private confirmedSeq = 0;
    private unconfirmed: UnconfirmedRealtimeInput[] = [];
    /** Last direction sent per unit, null when released. */
    private readonly heldSteering = new Map<string, SteerDirection | null>();
    private publishedStatus = '';

    constructor(private readonly deps: RealtimeClientFollowerDeps) {}

    // ---------------------------------------------------------------- TickPacer

    beforeTick(nextTick: number): boolean {
        if (!this.loaded) return false;
        // Released before, but the engine did not get to run it.
        if (nextTick === this.releasedThrough && nextTick > this.epochTick) return true;
        if (nextTick !== this.releasedThrough + 1) {
            // The engine moved without us, past inputs it should have had.
            this.requestRebase('gap');
            return false;
        }
        this.checkFingerprints();
        if (nextTick > this.receivedThrough) return false;
        this.releasedThrough = nextTick;
        const inputs = this.buffered.get(nextTick);
        if (inputs) {
            this.buffered.delete(nextTick);
            this.deps.applyInputs(inputs);
        }
        return true;
    }

    timeScale(): number {
        const lag = this.getBufferedTickCount();
        if (lag < REALTIME_JITTER_TARGET_TICKS) {
            // No more ticks are coming while the host is stopped: play what is left at normal speed.
            if (this.hostStatus?.phase !== 'running') return 1;
            return 1 - (REALTIME_JITTER_TARGET_TICKS - lag) * REALTIME_CATCH_UP_PER_TICK;
        }
        // Ticks arrive a bundle at a time, so one bundle above the target is normal.
        const excess = Math.max(0, lag - REALTIME_JITTER_TARGET_TICKS - REALTIME_BUNDLE_TICKS);
        return Math.min(REALTIME_MAX_CATCH_UP_SCALE, 1 + excess * REALTIME_CATCH_UP_PER_TICK);
    }

    /** False while ticks are merely late, so effects do not flicker. */
    isHalted(): boolean {
        if (!this.loaded) return true;
        return this.getBufferedTickCount() === 0 && this.getStatus().phase !== 'running';
    }

    // ---------------------------------------------------------------- start and rebase

    /** Ask the host for the battle. */
    start(): void {
        this.started = true;
        this.hostLinked = this.deps.isLinked(this.deps.hostPlayerId);
        this.lastHostMessageAtMs = this.deps.now();
        this.askForBattle();
        this.publishStatus();
    }

    /**
     * The snapshot of `epoch` is loaded and this follower is its engine's pacer: report ready and start playing. False
     * when a newer epoch was announced meanwhile (its own `loadRebase` is running).
     */
    epochLoaded(epoch: number): boolean {
        if (epoch !== this.epoch) return false;
        if (!this.loaded) {
            this.loaded = true;
            this.deps.send({ kind: 'rt-ready', epoch });
            this.publishStatus();
        }
        return true;
    }

    /** Ask the host to put everyone on one snapshot again. Repeated by `pump` until it does. */
    requestRebase(reason: RealtimeRebaseReason): void {
        if (this.epoch === 0) {
            this.askForBattle();
            return;
        }
        if (this.rebaseRequest) return;
        this.sendRebaseRequest(reason);
    }

    // ---------------------------------------------------------------- local player

    /** Send an input of the local player. Returns its sequence number. */
    submitInput(input: RealtimeInput): number {
        const nowMs = this.deps.now();
        // Seeded by the clock, so a reloaded page never uses the numbers of the one before it.
        this.seq = Math.max(this.seq + 1, Math.floor(nowMs));
        this.unconfirmed.push({ seq: this.seq, input, sentAtMs: nowMs, sentAtTick: this.receivedThrough });
        if (this.unconfirmed.length > MAX_UNCONFIRMED_INPUTS) this.unconfirmed.shift();
        if (input.kind === 'steer') this.heldSteering.set(input.unitId, input.dir);
        this.deps.send({ kind: 'rt-input', seq: this.seq, input });
        return this.seq;
    }

    /** The local player has nothing left to read before the first tick. */
    markBriefed(): void {
        if (this.briefed) return;
        this.briefed = true;
        if (this.loaded) this.sendStatus();
    }

    setPaused(paused: boolean): void {
        this.deps.send({ kind: 'rt-set-paused', paused });
    }

    continueWithout(playerId: string): void {
        this.deps.send({ kind: 'rt-continue-without', playerId });
    }

    /** Own inputs the host has not put in a tick yet (as far as we know), oldest first. For drawing ahead. */
    getUnconfirmedInputs(): readonly UnconfirmedRealtimeInput[] {
        return this.unconfirmed;
    }

    /** Everyone's inputs in ticks that are closed but did not run here yet, in tick order. For drawing ahead. */
    getBufferedInputs(): StampedRealtimeInput[] {
        return [...this.buffered.values()].flat();
    }

    // ---------------------------------------------------------------- network

    /** Read the host link again. Call it whenever a link may have changed, so that a short drop is not missed. */
    refreshLinks(): void {
        const linked = this.deps.isLinked(this.deps.hostPlayerId);
        if (linked !== this.hostLinked) {
            this.hostLinked = linked;
            if (linked && this.started) {
                // Whatever was sent while the link was down is lost.
                this.lastHostMessageAtMs = this.deps.now();
                this.lastHelloAtMs = Number.NEGATIVE_INFINITY;
                this.askForBattle();
            }
        }
        this.publishStatus();
    }

    handleMessage(fromPlayerId: string, message: RealtimeMessage): void {
        if (fromPlayerId !== this.deps.hostPlayerId) return;
        this.lastHostMessageAtMs = this.deps.now();
        switch (message.kind) {
            case 'rt-rebase':
                this.handleRebase(message.epoch, message.tick);
                break;
            case 'rt-ticks':
                this.handleTicks(message);
                break;
            case 'rt-state':
                if (message.epoch >= this.epoch) this.hostStatus = message.status;
                break;
            default:
                return;
        }
        this.publishStatus();
    }

    /** Call from a timer: status reports, fingerprint checks, repeated requests, and noticing a silent host. */
    pump(): void {
        this.refreshLinks();
        const nowMs = this.deps.now();
        if (this.awaitingBattle) this.sendHello();
        if (this.loaded) {
            this.checkFingerprints();
            if (nowMs - this.lastStatusSentAtMs >= REALTIME_STATUS_INTERVAL_MS) this.sendStatus();
        }
        if (this.rebaseRequest && nowMs - this.rebaseRequest.sentAtMs >= REALTIME_REBASE_REQUEST_RETRY_MS) {
            this.sendRebaseRequest(this.rebaseRequest.reason);
        }
    }

    // ---------------------------------------------------------------- status

    /**
     * The host's status, except where this client knows better: without the host nothing goes on (`waitingFor` is then
     * just the host), and while our own snapshot loads we are resyncing even if the others already play.
     */
    getStatus(): RealtimeStatus {
        const status: RealtimeStatus = this.hostStatus ?? { phase: 'starting', pausedBy: null, waitingFor: [], absent: [] };
        if (this.started && (!this.hostLinked || this.isHostSilent())) {
            return { ...status, phase: this.epoch === 0 ? 'starting' : 'waiting', waitingFor: [this.deps.hostPlayerId] };
        }
        if (!this.loaded && (status.phase === 'running' || status.phase === 'paused' || status.phase === 'briefing')) {
            return { ...status, phase: 'resyncing' };
        }
        return status;
    }

    /** The epoch being played or loaded; 0 before the first. */
    getEpoch(): number {
        return this.epoch;
    }

    isEpochLoaded(): boolean {
        return this.loaded;
    }

    /** Closed ticks that did not run here yet. */
    getBufferedTickCount(): number {
        return this.receivedThrough - this.releasedThrough;
    }

    // ---------------------------------------------------------------- internals

    private handleRebase(epoch: number, tick: number): void {
        if (epoch < this.epoch) return;
        this.awaitingBattle = false;
        if (epoch === this.epoch) {
            // The host repeats itself when someone said hello again. It may have forgotten that we are ready.
            if (this.loaded) this.deps.send({ kind: 'rt-ready', epoch });
            this.resendInputs();
            return;
        }
        this.epoch = epoch;
        this.epochTick = tick;
        this.loaded = false;
        this.releasedThrough = tick;
        this.receivedThrough = tick;
        this.buffered.clear();
        this.pendingChecks = [];
        this.rebaseRequest = null;
        this.resendInputs();
        this.deps.loadRebase(epoch, tick);
    }

    private handleTicks(message: Extract<RealtimeMessage, { kind: 'rt-ticks' }>): void {
        if (message.epoch < this.epoch) return;
        if (message.epoch > this.epoch) {
            // We missed the announcement of this epoch.
            this.askForBattle();
            return;
        }
        if (message.through <= this.receivedThrough) return;
        if (message.from > this.receivedThrough + 1) {
            this.requestRebase('gap');
            return;
        }
        for (const stamped of message.inputs) {
            if (stamped.tick <= this.receivedThrough) continue;
            const sameTick = this.buffered.get(stamped.tick);
            if (sameTick) sameTick.push(stamped);
            else this.buffered.set(stamped.tick, [stamped]);
            if (stamped.playerId === this.deps.playerId) this.confirmedSeq = Math.max(this.confirmedSeq, stamped.seq);
        }
        this.receivedThrough = message.through;
        if (message.fingerprint) this.pendingChecks.push(message.fingerprint);
        this.dropSettledInputs();
    }

    /**
     * The host stamps every input it has at once, so one of ours in a tick settles all earlier ones: they are in that
     * tick or an earlier one, or were replaced or refused.
     */
    private dropSettledInputs(): void {
        if (this.unconfirmed.length === 0) return;
        this.unconfirmed = this.unconfirmed.filter(
            ({ seq, sentAtTick }) =>
                seq > this.confirmedSeq && this.receivedThrough - sentAtTick <= REALTIME_UNCONFIRMED_EXPIRY_TICKS,
        );
    }

    /**
     * After a rebase: send what may have been lost with a link or a host reload. The host drops numbers it already has.
     * Held keys get a new number, because the host stops the unit of a player who comes back.
     */
    private resendInputs(): void {
        const latest = new Map<string, UnconfirmedRealtimeInput>();
        for (const entry of this.unconfirmed) {
            if (entry.input.kind === 'steer') continue;
            const key = realtimeInputSlot(entry.input) ?? `unslotted:${entry.seq}`;
            latest.delete(key);
            latest.set(key, { ...entry, sentAtTick: this.receivedThrough });
        }
        this.unconfirmed = [...latest.values()];
        for (const { seq, input } of this.unconfirmed) this.deps.send({ kind: 'rt-input', seq, input });
        for (const [unitId, dir] of [...this.heldSteering]) this.submitInput({ kind: 'steer', unitId, dir });
    }

    /** Compare with the host as soon as the tick is simulated here. Once per epoch: a mismatch does not go away. */
    private checkFingerprints(): void {
        if (this.rebaseRequest || this.pendingChecks.length === 0) return;
        const simulatedTick = this.deps.getEngineTick();
        while (this.pendingChecks.length > 0 && this.pendingChecks[0].tick <= simulatedTick) {
            const { tick, fp: hostFingerprint } = this.pendingChecks[0];
            this.pendingChecks.shift();
            const localFingerprint = this.deps.fingerprintAt(tick);
            if (localFingerprint === null || localFingerprint === hostFingerprint) continue;
            this.pendingChecks = [];
            this.requestRebase('desync');
            this.deps.onFingerprintMismatch?.({ epoch: this.epoch, tick, hostFingerprint, localFingerprint });
        }
    }

    private sendStatus(): void {
        this.lastStatusSentAtMs = this.deps.now();
        const simulatedTick = this.deps.getEngineTick();
        this.deps.send({ kind: 'rt-status', epoch: this.epoch, simulatedTick, briefed: this.briefed });
    }

    private sendRebaseRequest(reason: RealtimeRebaseReason): void {
        this.rebaseRequest = { reason, sentAtMs: this.deps.now() };
        this.deps.send({ kind: 'rt-rebase-request', epoch: this.epoch, reason });
    }

    private askForBattle(): void {
        this.awaitingBattle = true;
        this.sendHello();
    }

    private sendHello(): void {
        const nowMs = this.deps.now();
        if (!this.hostLinked || nowMs - this.lastHelloAtMs < REALTIME_HELLO_RETRY_MS) return;
        this.lastHelloAtMs = nowMs;
        this.deps.send({ kind: 'rt-hello' });
    }

    private isHostSilent(): boolean {
        return this.deps.now() - this.lastHostMessageAtMs >= REALTIME_HOST_SILENCE_MS;
    }

    private publishStatus(): void {
        const serialized = JSON.stringify(this.getStatus());
        if (serialized === this.publishedStatus) return;
        this.publishedStatus = serialized;
        this.deps.onStatusChanged?.();
    }
}
