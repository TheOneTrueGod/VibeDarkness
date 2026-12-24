/**
 * Real time mode, host side: decides which tick every input belongs to, and when a tick may run at all. The joiner
 * side is `RealtimeClientFollower`; `RealtimeBattleNet` owns both and does the async work (engine, snapshots, timers).
 *
 * - **Closing a tick.** The engine asks {@link RealtimeHostSequencer.beforeTick} before each tick. If nothing stops the
 *   battle, every input waiting in the open list is stamped with that tick, applied locally and sent out. From then on
 *   the tick is closed: nothing can be added to it. While the battle is stopped, inputs stay in the open list and land
 *   in the next tick that runs.
 * - **What stops the battle** (all must be clear, see {@link RealtimeStatus}): a pause by a player, an expected player
 *   who is not here (no link, or linked but no `rt-hello` since), a rebase, or a player who is too far behind.
 * - **Briefing.** Before the very first tick of the battle, every player must also have closed the objectives card
 *   (`briefed`, see {@link RealtimeHostSequencer.markBriefed}). After that tick nobody is asked again, so someone who
 *   joins or reloads later never holds the battle up this way.
 * - **Rebase.** `none -> saving -> announced -> none`. {@link RealtimeHostSequencer.beginRebase} stops the ticks and
 *   calls `deps.requestRebase`; the owner saves a snapshot and calls {@link RealtimeHostSequencer.startEpoch} with its
 *   tick. The battle runs again once the host ({@link RealtimeHostSequencer.markHostReady}) and every present player
 *   (`rt-ready`) loaded it. Requests that arrive while one is being saved are covered by it.
 * - **Players.** *Expected* players are waited for, unless the group chose to continue without them (*absent*). An
 *   absent player is back after an `rt-hello`, or when they load the current epoch and catch up. Anyone else who says
 *   hello (a spectator) gets the battle through a rebase, but is never waited for.
 * - **Lost keys.** A steer input holds until it is released, and a release can get lost with a link or a page. So a
 *   player who says hello, or is left behind, is stopped with `steer: null`, and so is everyone at the first epoch
 *   (the loaded snapshot may hold keys from before a host reload). Followers send the keys they still hold again after
 *   every rebase; for a player who comes back without one, the host does it.
 *
 * Every message is a broadcast. The sender is always the mesh peer id, never a field of the message.
 */
import type { AdminCommandPayload } from '../admin/adminCommandTypes';
import {
    REALTIME_BUNDLE_TICKS,
    REALTIME_MAX_INPUTS_PER_SECOND,
    REALTIME_MAX_LEAD_TICKS,
    REALTIME_STATE_HASH_INTERVAL_TICKS,
} from '../realtime/realtimeConstants';
import type { RealtimeInput, StampedRealtimeInput, SteerDirection } from '../realtime/realtimeTypes';
import type { TickPacer } from '../tickPacer';
import { realtimeInputSlot, toWireInput } from './realtimeMessages';
import type { RealtimeMessage, RealtimeRebaseReason, RealtimeStatus } from './realtimeNetTypes';

/** The host repeats `rt-state` this often, so silence means the host is gone. */
export const REALTIME_STATE_HEARTBEAT_MS = 1000;
/** An absent player who is this close behind counts as back. Well under the limit, so they are not left again at once. */
export const REALTIME_RETURN_LAG_TICKS = REALTIME_MAX_LEAD_TICKS / 2;
/** Accepted sequence numbers remembered per player, to drop inputs a follower sends twice. */
const ACCEPTED_SEQ_MEMORY = 256;
/** `seq` of inputs the host adds itself; never one of a follower's own numbers. */
const HOST_MADE_SEQ = 0;

export interface RealtimeHostSequencerDeps {
    hostPlayerId: string;
    /** Wall clock in ms (`Date.now`). Epochs come from it, so it must not restart with the page. */
    now(): number;
    /** Broadcast over the mesh. */
    send(message: RealtimeMessage): void;
    /** Hand inputs for the tick that is about to run to the local engine. */
    applyInputs(inputs: readonly StampedRealtimeInput[]): void;
    /** Players with a character in this battle. May include the host; spectators are not in it. Read live. */
    getExpectedPlayerIds(): readonly string[];
    /** Whether the mesh link to this player is up. */
    isLinked(playerId: string): boolean;
    isUnitOwner(playerId: string, unitId: string): boolean;
    /** The units this player owns, to stop them when the player is gone. Empty while no engine is loaded. */
    getUnitIdsOf(playerId: string): readonly string[];
    /** The host engine's fingerprint of a simulated tick; null when it no longer has it. */
    fingerprintAt(tick: number): string | null;
    /**
     * Do a rebase now: save a snapshot, then call `startEpoch(tick)`, load the snapshot, then `markHostReady(epoch)`.
     * Ticks are already stopped. Called once per rebase, and again if a player could not load the announced one (then
     * the running attempt is void). May be called from inside `beforeTick`: never replace the engine synchronously.
     */
    requestRebase(reason: RealtimeRebaseReason, playerId: string | null): void;
    /**
     * An admin input arrived. It is not stamped until the owner checked and recorded it and calls
     * `queueAdminInput` with the same arguments. Without this dep, admin inputs are refused.
     */
    recordAdminInput?(playerId: string, seq: number, payload: AdminCommandPayload): void;
    onStatusChanged?(): void;
}

/** What happened to a submitted input. */
export type RealtimeInputVerdict =
    | 'queued'
    /** An admin input, handed to `recordAdminInput`. */
    | 'recording'
    | 'duplicate'
    | 'rate-limited'
    | 'not-owner'
    | 'refused';

export type RealtimeRebaseStage = 'none' | 'saving' | 'announced';

interface OpenInput {
    playerId: string;
    seq: number;
    input: RealtimeInput;
}

interface PeerState {
    /** Link state at the last {@link RealtimeHostSequencer.refreshLinks}, to notice drops. */
    linked: boolean;
    /** Said hello on the current link, so their page listens and nothing was lost since. */
    hello: boolean;
    /** Loaded the current epoch. */
    ready: boolean;
    simulatedTick: number;
    /** Keys this player holds, by unit, as far as they told us. */
    heldSteering: Map<string, SteerDirection>;
    acceptedSeqs: Set<number>;
    /** When this player's inputs of the last second arrived. */
    recentInputsMs: number[];
}

export class RealtimeHostSequencer implements TickPacer {
    private epoch: number;
    private epochTick = -1;
    private closedThrough = -1;
    private sentThrough = -1;
    /** Inputs of closed ticks that are not sent yet. */
    private outgoing: StampedRealtimeInput[] = [];
    private outgoingFingerprint: { tick: number; fp: string } | null = null;
    /** Inputs of the last closed tick, in case a rebase starts before the engine ran it. */
    private lastClosedInputs: StampedRealtimeInput[] = [];
    /** Inputs waiting for the next tick, in arrival order. Keyed by slot, so a newer one replaces an older one. */
    private readonly open = new Map<string, OpenInput>();
    private unslottedCount = 0;

    private startRequested = false;
    private epochStarted = false;
    /** True once the first epoch ran. */
    private hasRun = false;
    private rebase: RealtimeRebaseStage = 'none';
    private hostReady = false;
    private pausedBy: string | null = null;
    private readonly absent = new Set<string>();
    /** Players who are done with the briefing. Survives a lost link and a reloaded page. */
    private readonly briefed = new Set<string>();
    private readonly peers = new Map<string, PeerState>();

    private localSeq = 0;
    private publishedStatus = '';
    private lastStateSentAtMs = Number.NEGATIVE_INFINITY;

    constructor(private readonly deps: RealtimeHostSequencerDeps) {
        this.epoch = Math.floor(deps.now());
    }

    // ---------------------------------------------------------------- TickPacer

    beforeTick(nextTick: number): boolean {
        if (this.rebase !== 'none') return false;
        // Closed before, but the engine did not get to run it.
        if (nextTick === this.closedThrough && nextTick > this.epochTick) return true;
        this.syncLinks();
        if (this.phase() !== 'running') {
            this.publishStatus();
            return false;
        }
        if (nextTick !== this.closedThrough + 1) {
            // The engine moved without us: its state is not what the joiners have.
            this.beginRebase('gap');
            return false;
        }
        this.closeTick(nextTick);
        return true;
    }

    /** The host sets the pace. */
    timeScale(): number {
        return 1;
    }

    isHalted(): boolean {
        return this.phase() !== 'running';
    }

    // ---------------------------------------------------------------- start and rebase

    /** Begin waiting for the expected players. Once they all said hello, a `start` rebase is requested. */
    start(): void {
        this.startRequested = true;
        this.syncLinks();
        this.evaluate();
    }

    /** Stop the ticks and ask the owner for a rebase. Does nothing while one is already being saved. */
    beginRebase(reason: RealtimeRebaseReason, playerId: string | null = null): void {
        if (this.rebase === 'saving') return;
        this.rebase = 'saving';
        this.publishStatus();
        this.deps.requestRebase(reason, playerId);
    }

    /**
     * The snapshot of `tick` is on the server: start a new epoch there and announce it. Returns the epoch. Inputs that
     * wait for a tick are kept, including those of a closed tick the snapshot does not contain.
     */
    startEpoch(tick: number): number {
        this.reopenInputsAfter(tick);
        this.epoch = Math.max(this.epoch + 1, Math.floor(this.deps.now()));
        this.epochTick = tick;
        this.closedThrough = tick;
        this.sentThrough = tick;
        this.outgoing = [];
        this.outgoingFingerprint = null;
        this.lastClosedInputs = [];
        this.hostReady = false;
        for (const peer of this.peers.values()) {
            peer.ready = false;
            peer.simulatedTick = tick;
        }
        if (!this.epochStarted) {
            for (const playerId of new Set([this.deps.hostPlayerId, ...this.deps.getExpectedPlayerIds()])) {
                this.releaseSteering(playerId, { keepNewer: true });
            }
        }
        this.epochStarted = true;
        this.rebase = 'announced';
        this.announceEpoch();
        return this.epoch;
    }

    /** The host's own engine loaded the snapshot of `epoch`. False when that epoch is no longer the announced one. */
    markHostReady(epoch: number): boolean {
        if (this.rebase !== 'announced' || epoch !== this.epoch) return false;
        this.hostReady = true;
        this.evaluate();
        return true;
    }

    // ---------------------------------------------------------------- inputs

    /** An input of the host's own player. */
    submitLocalInput(input: RealtimeInput): RealtimeInputVerdict {
        const wireInput = toWireInput(input);
        if (!wireInput) return 'refused';
        this.localSeq = Math.max(this.localSeq + 1, Math.floor(this.deps.now()));
        return this.submitInput(this.deps.hostPlayerId, this.localSeq, wireInput);
    }

    /** Put an admin input that `recordAdminInput` handed out into the next tick. */
    queueAdminInput(playerId: string, seq: number, payload: AdminCommandPayload): void {
        this.openInput({ playerId, seq, input: { kind: 'admin', payload } });
    }

    // ---------------------------------------------------------------- players

    /** This player (the host's own too) has nothing left to read before the first tick. */
    markBriefed(playerId: string): void {
        if (this.briefed.has(playerId)) return;
        this.briefed.add(playerId);
        this.evaluate();
    }

    /** Anyone can pause, and anyone can unpause. The first to pause keeps the credit. */
    setPaused(playerId: string, paused: boolean): void {
        this.pausedBy = paused ? (this.pausedBy ?? playerId) : null;
        this.evaluate();
    }

    /**
     * Stop waiting for a player. Only while they hold the battle up: a click that crosses with their return does
     * nothing (false). Someone who still reads the briefing is here, so they can't be left behind.
     */
    continueWithout(playerId: string): boolean {
        if (!this.playersHoldingUp().includes(playerId)) return false;
        this.absent.add(playerId);
        this.releaseSteering(playerId);
        this.evaluate();
        return true;
    }

    /** Read every link again. Call it whenever a link may have changed, so that a short drop is not missed. */
    refreshLinks(): void {
        this.syncLinks();
        this.evaluate();
    }

    handleMessage(fromPlayerId: string, message: RealtimeMessage): void {
        if (fromPlayerId === this.deps.hostPlayerId) return;
        const peer = this.syncLink(fromPlayerId);
        switch (message.kind) {
            case 'rt-hello':
                this.welcome(fromPlayerId, peer);
                break;
            case 'rt-input':
                this.noticeReturn(fromPlayerId, peer);
                this.submitInput(fromPlayerId, message.seq, message.input);
                break;
            case 'rt-set-paused':
                this.noticeReturn(fromPlayerId, peer);
                this.setPaused(fromPlayerId, message.paused);
                break;
            case 'rt-continue-without':
                this.noticeReturn(fromPlayerId, peer);
                this.continueWithout(message.playerId);
                break;
            case 'rt-status':
                this.noticeReturn(fromPlayerId, peer);
                if (message.briefed) this.markBriefed(fromPlayerId);
                if (message.epoch !== this.epoch) break;
                peer.simulatedTick = Math.max(peer.simulatedTick, Math.min(message.simulatedTick, this.closedThrough));
                this.endAbsenceIfCaughtUp(fromPlayerId, peer);
                break;
            case 'rt-ready':
                this.noticeReturn(fromPlayerId, peer);
                if (message.epoch !== this.epoch) break;
                peer.ready = true;
                this.endAbsenceIfCaughtUp(fromPlayerId, peer);
                break;
            case 'rt-rebase-request':
                this.noticeReturn(fromPlayerId, peer);
                // A request from an older epoch is already healed by the current one.
                if (message.epoch === this.epoch) this.beginRebase(message.reason, fromPlayerId);
                break;
            default:
                return; // Host messages: not from a joiner.
        }
        this.evaluate();
    }

    // ---------------------------------------------------------------- timer and status

    /**
     * Call from a timer, and once more before stopping: sends closed ticks that wait for a fuller bundle (the last
     * ticks before victory have no later one), repeats the state, and notices changed links and players.
     */
    pump(): void {
        this.syncLinks();
        this.flush();
        this.evaluate();
        if (this.deps.now() - this.lastStateSentAtMs >= REALTIME_STATE_HEARTBEAT_MS) this.publishStatus({ repeat: true });
    }

    getStatus(): RealtimeStatus {
        const phase = this.phase();
        return {
            phase,
            pausedBy: this.pausedBy,
            waitingFor: phase === 'briefing' ? this.playersInBriefing() : this.playersHoldingUp(),
            absent: this.deps.getExpectedPlayerIds().filter((id) => this.absent.has(id)),
        };
    }

    getEpoch(): number {
        return this.epoch;
    }

    /** The last tick that no input can be added to. */
    getClosedThrough(): number {
        return this.closedThrough;
    }

    getRebaseStage(): RealtimeRebaseStage {
        return this.rebase;
    }

    // ---------------------------------------------------------------- closing and sending

    private closeTick(tick: number): void {
        const inputs = [...this.open.values()].map(({ playerId, seq, input }) => ({ tick, playerId, seq, input }));
        this.open.clear();
        this.closedThrough = tick;
        this.lastClosedInputs = inputs;

        const simulatedTick = tick - 1;
        if (simulatedTick > this.epochTick && simulatedTick % REALTIME_STATE_HASH_INTERVAL_TICKS === 0) {
            const fp = this.deps.fingerprintAt(simulatedTick);
            if (fp !== null) this.outgoingFingerprint = { tick: simulatedTick, fp };
        }
        if (inputs.length > 0) {
            this.outgoing.push(...inputs);
            this.deps.applyInputs(inputs);
        }
        if (inputs.length > 0 || this.closedThrough - this.sentThrough >= REALTIME_BUNDLE_TICKS) this.flush();
    }

    private flush(): void {
        if (this.closedThrough <= this.sentThrough) return;
        const message: Extract<RealtimeMessage, { kind: 'rt-ticks' }> = {
            kind: 'rt-ticks',
            epoch: this.epoch,
            from: this.sentThrough + 1,
            through: this.closedThrough,
            inputs: this.outgoing,
        };
        if (this.outgoingFingerprint) message.fingerprint = this.outgoingFingerprint;
        this.sentThrough = this.closedThrough;
        this.outgoing = [];
        this.outgoingFingerprint = null;
        this.deps.send(message);
    }

    private announceEpoch(): void {
        this.deps.send({ kind: 'rt-rebase', epoch: this.epoch, tick: this.epochTick });
        this.publishStatus({ repeat: true });
    }

    /**
     * Tell everyone when the status changed (`repeat`: even when it did not). Closed ticks go first, so a stop never
     * overtakes the last tick before it.
     */
    private publishStatus({ repeat = false } = {}): void {
        const status = this.getStatus();
        const serialized = JSON.stringify(status);
        const changed = serialized !== this.publishedStatus;
        if (!changed && !repeat) return;
        this.publishedStatus = serialized;
        this.lastStateSentAtMs = this.deps.now();
        this.flush();
        this.deps.send({ kind: 'rt-state', epoch: this.epoch, status });
        if (changed) this.deps.onStatusChanged?.();
    }

    // ---------------------------------------------------------------- open inputs

    private submitInput(playerId: string, seq: number, input: RealtimeInput): RealtimeInputVerdict {
        const peer = this.peerOf(playerId);
        // A release always counts, or a unit would keep walking because of the limit.
        const isRelease = input.kind === 'steer' && input.dir === null;
        if (!this.takeRateSlot(peer) && !isRelease) return 'rate-limited';
        if (peer.acceptedSeqs.has(seq)) return 'duplicate';
        if (input.kind === 'admin') {
            if (!this.deps.recordAdminInput || input.payload.issuerPlayerId !== playerId) return 'refused';
            this.rememberSeq(peer, seq);
            this.deps.recordAdminInput(playerId, seq, input.payload);
            return 'recording';
        }
        if (!this.deps.isUnitOwner(playerId, input.unitId)) return 'not-owner';
        this.rememberSeq(peer, seq);
        if (input.kind === 'steer') {
            if (input.dir) peer.heldSteering.set(input.unitId, input.dir);
            else peer.heldSteering.delete(input.unitId);
        }
        this.openInput({ playerId, seq, input });
        return 'queued';
    }

    private openInput(entry: OpenInput): void {
        const key = realtimeInputSlot(entry.input) ?? `unslotted:${this.unslottedCount++}`;
        // Delete first: a replacement goes to the end, where it arrived.
        this.open.delete(key);
        this.open.set(key, entry);
    }

    private releaseSteering(playerId: string, { keepNewer = false } = {}): void {
        for (const unitId of this.deps.getUnitIdsOf(playerId)) {
            const input: RealtimeInput = { kind: 'steer', unitId, dir: null };
            if (keepNewer && this.open.has(realtimeInputSlot(input) ?? '')) continue;
            this.openInput({ playerId, seq: HOST_MADE_SEQ, input });
        }
    }

    /** Put the inputs of a closed tick that the snapshot of `tick` does not contain back in front of the open ones. */
    private reopenInputsAfter(tick: number): void {
        const lost = this.lastClosedInputs.filter((stamped) => stamped.tick > tick);
        if (lost.length === 0) return;
        const newer = [...this.open.values()];
        this.open.clear();
        for (const { playerId, seq, input } of lost) this.openInput({ playerId, seq, input });
        for (const entry of newer) this.openInput(entry);
    }

    private takeRateSlot(peer: PeerState): boolean {
        const nowMs = this.deps.now();
        while (peer.recentInputsMs.length > 0 && nowMs - peer.recentInputsMs[0] >= 1000) peer.recentInputsMs.shift();
        if (peer.recentInputsMs.length >= REALTIME_MAX_INPUTS_PER_SECOND) return false;
        peer.recentInputsMs.push(nowMs);
        return true;
    }

    private rememberSeq(peer: PeerState, seq: number): void {
        peer.acceptedSeqs.add(seq);
        if (peer.acceptedSeqs.size <= ACCEPTED_SEQ_MEMORY) return;
        for (const oldest of peer.acceptedSeqs) {
            peer.acceptedSeqs.delete(oldest);
            break;
        }
    }

    // ---------------------------------------------------------------- players and phase

    private peerOf(playerId: string): PeerState {
        let peer = this.peers.get(playerId);
        if (!peer) {
            peer = {
                linked: false,
                hello: false,
                ready: false,
                simulatedTick: this.epochTick,
                heldSteering: new Map(),
                acceptedSeqs: new Set(),
                recentInputsMs: [],
            };
            this.peers.set(playerId, peer);
        }
        return peer;
    }

    /** After a drop, messages were lost both ways: the player needs a hello (and a rebase) before they count again. */
    private syncLink(playerId: string): PeerState {
        const peer = this.peerOf(playerId);
        const linked = this.deps.isLinked(playerId);
        if (peer.linked && !linked) {
            peer.hello = false;
            peer.ready = false;
        }
        peer.linked = linked;
        return peer;
    }

    private syncLinks(): void {
        for (const playerId of new Set([...this.deps.getExpectedPlayerIds(), ...this.peers.keys()])) {
            if (playerId !== this.deps.hostPlayerId) this.syncLink(playerId);
        }
    }

    /** A player's page is there and needs the battle. */
    private welcome(playerId: string, peer: PeerState): void {
        peer.hello = true;
        peer.ready = false;
        peer.heldSteering.clear();
        this.absent.delete(playerId);
        this.releaseSteering(playerId);
        if (this.rebase === 'announced') this.announceEpoch();
        else if (this.rebase === 'none' && this.epochStarted) this.beginRebase('join', playerId);
        // While saving, the announcement that follows reaches them too. Before the start, `evaluate` starts the battle.
    }

    /**
     * Link changes reach us late, so a drop can be reported after the player is already back and said hello. They do
     * not know we forgot it; hearing from them on a working link is as good as a new hello.
     */
    private noticeReturn(playerId: string, peer: PeerState): void {
        if (peer.linked && !peer.hello) this.welcome(playerId, peer);
    }

    /** A player who was only slow is back without a rebase. Their unit was stopped, so it takes up the held keys again. */
    private endAbsenceIfCaughtUp(playerId: string, peer: PeerState): void {
        if (!this.absent.has(playerId) || !peer.hello || !peer.ready) return;
        if (this.closedThrough - peer.simulatedTick > REALTIME_RETURN_LAG_TICKS) return;
        this.absent.delete(playerId);
        for (const [unitId, dir] of peer.heldSteering) {
            this.openInput({ playerId, seq: HOST_MADE_SEQ, input: { kind: 'steer', unitId, dir } });
        }
    }

    /** Move on when nothing is waited for any more, then tell everyone what changed. */
    private evaluate(): void {
        if (this.startRequested && !this.epochStarted && !this.presentPlayers().some((id) => this.isMissing(id))) {
            this.beginRebase('start');
        }
        if (this.rebase === 'announced' && this.hostReady && !this.presentPlayers().some((id) => this.isNotReady(id))) {
            this.rebase = 'none';
            this.hasRun = true;
        }
        this.publishStatus();
    }

    /** Expected players who are waited for; never the host. */
    private presentPlayers(): string[] {
        return this.deps.getExpectedPlayerIds().filter((id) => id !== this.deps.hostPlayerId && !this.absent.has(id));
    }

    /** Players the battle can't go on with right now, and could go on without. */
    private playersHoldingUp(): string[] {
        return this.presentPlayers().filter((id) => this.isMissing(id) || this.isNotReady(id) || this.isLagging(id));
    }

    /** Players, the host included, who still have to close the briefing. Nobody once the battle has begun. */
    private playersInBriefing(): string[] {
        if (this.closedThrough > 0) return [];
        return this.deps.getExpectedPlayerIds().filter((id) => !this.absent.has(id) && !this.briefed.has(id));
    }

    private isMissing(playerId: string): boolean {
        const peer = this.peers.get(playerId);
        return !peer || !peer.linked || !peer.hello;
    }

    private isNotReady(playerId: string): boolean {
        return this.rebase === 'announced' && !this.peers.get(playerId)?.ready;
    }

    /** True when one more tick would take the host further ahead of this player than allowed. */
    private isLagging(playerId: string): boolean {
        const peer = this.peers.get(playerId);
        if (this.rebase !== 'none' || !peer?.ready) return false;
        return this.closedThrough + 1 - peer.simulatedTick > REALTIME_MAX_LEAD_TICKS;
    }

    /** The one definition of "may the battle run": only in phase `running`. */
    private phase(): RealtimeStatus['phase'] {
        if (!this.hasRun) return 'starting';
        if (this.presentPlayers().some((id) => this.isMissing(id) || this.isLagging(id))) return 'waiting';
        if (this.rebase !== 'none') return 'resyncing';
        if (this.playersInBriefing().length > 0) return 'briefing';
        return this.pausedBy !== null ? 'paused' : 'running';
    }
}
