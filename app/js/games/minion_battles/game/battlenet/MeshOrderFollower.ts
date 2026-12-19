/**
 * Mesh orders, joiner side ("follower"; plan `docs/plans/mesh-orders-host-sequencer.md`). Owned by {@link BattleNet}
 * on non-host clients. The host side is `MeshOrderSequencer`.
 *
 * While the joiner is **sequenced** (`deps.isSequenced()`: mesh orders on, a sender wired, host link up, not
 * recovering) its orders go straight to the host over the WebRTC mesh instead of being POSTed:
 *
 * - **Submit** ({@link submit}): apply the row locally (unless the caller already did), broadcast `battle-order`, and
 *   track it as unconfirmed with a {@link MESH_ORDER_RESULT_TIMEOUT_MS} timer.
 * - **Result**: `accepted` stops the timer (the row stays until the server shows it). `not_open_yet` or a timeout hands
 *   the row to the HTTP path (`deps.postViaHttp`). `tick_in_past` for a tick already closed is ignored. Any other
 *   rejection resyncs (`mesh-order-rejected`); the row is already applied locally.
 * - **Hold** ({@link isHoldFor}, read by `GameEngine.parallelResumeHold`): a pause plane formed after the host link came
 *   up stays open until the host's `battle-batch-closed` for it arrives. Never during an ITS preview.
 * - **Batch closed**: mark the tick closed (releases the hold), apply its rows, `retryParallelResume`. The host's
 *   fingerprint at `atTick - 1` is compared with the local ring as soon as the ring has that tick. A batch the joiner
 *   already played past must contain only rows it applied and match the fingerprint, else it resyncs
 *   (`mesh-batch-played-past`). Arriving during an ITS preview, it is queued until the preview ends.
 * - **Confirmation**: a sent row is dropped once a heartbeat reports `hostTick >= row.atTick` or its `idHash` arrives
 *   in a server order fetch.
 * - **Safety release**: a heartbeat with `hostTick >= plane.atTick` releases that plane's hold (the batch-closed was
 *   missed) and the HTTP path finishes it.
 * - **Link drop**: release all holds, force one poll, then POST every row still unconfirmed above the host tick.
 * - **Setting off** ({@link setOrdersEnabled}): the link-drop path, but messages keep arriving. Results are handled as
 *   above; a batch-closed only marks its tick closed (no rows, no fingerprint check, no resync), so turning the setting
 *   back on never holds a pause the host already closed. The rows come from the server.
 *
 * Every message is a broadcast; this class acts only on results for its own rows and on batch closes from the host.
 */

import { MESH_ORDER_RESULT_TIMEOUT_MS } from './constants';
import type { BattleOrderMeshMessage, BattleSessionHandle, MeshOrderRejectReason, MeshOrderRow } from './types';
import type { WaitingForOrders } from '../types';

type TimerHandle = unknown;

/** Closed ticks remembered for holds, ignore rules and duplicate batch-closed messages. */
const MAX_CLOSED_TICKS = 64;
/** Fingerprint checks waiting for the local ring to reach their tick. */
const MAX_PENDING_FINGERPRINT_CHECKS = 32;
/** Batch-closed messages queued while an ITS preview is active. */
const MAX_QUEUED_BATCH_CLOSED = 32;

export type MeshBatchClosedMessage = Extract<BattleOrderMeshMessage, { kind: 'battle-batch-closed' }>;
type MeshOrderResultMessage = Extract<BattleOrderMeshMessage, { kind: 'battle-order-result' }>;

export interface MeshOrderFollowerDeps {
    playerId: string;
    /** The lobby host: only its `battle-batch-closed` and results count. Null trusts any sender (tests). */
    hostPlayerId: string | null;
    /** getTimeline, isInteractiveTargetingPreviewActive, getEngineTick, getFingerprintRange, getWaitingForOrdersBatch, retryParallelResume. */
    session: BattleSessionHandle;
    /** Broadcast over the mesh. Null when there is no mesh (every submit then goes to HTTP). */
    send: ((message: BattleOrderMeshMessage) => void) | null;
    /** `BattleNet.isMeshSequenced`. */
    isSequenced: () => boolean;
    /** Apply funnel (`applyRemoteOrders`). `allKnown`: every idHash was applied before or by this call (none refused). */
    applyRows: (rows: MeshOrderRow[]) => { allKnown: boolean };
    /** True when this client already applied the row (`BattleNet.appliedOrderIdHashes`). Used for played-past batches. */
    isApplied: (idHash: string) => boolean;
    /**
     * Ordinary non-host POST of one row. `resend: true` means the host may already hold it (timeout, link drop), so a
     * `tick_in_past` reply is only logged.
     */
    postViaHttp: (row: MeshOrderRow, opts: { resend: boolean }) => void;
    /** One immediate heartbeat poll (feeds {@link MeshOrderFollower.noteHeartbeatHostTick} on the way). */
    forcePoll: () => Promise<void>;
    requestResync: (reason: string) => void;
    /** One lobby-log line. */
    log: (message: string, context: Record<string, unknown>) => void;
    now?: () => number;
    setTimer?: (fn: () => void, ms: number) => TimerHandle;
    clearTimer?: (handle: TimerHandle) => void;
}

interface UnconfirmedEntry {
    row: MeshOrderRow;
    sentAtMs: number;
    timer: TimerHandle | null;
    accepted: boolean;
    /** Set by a link drop: this row is waiting for the forced poll, then the HTTP resend. */
    resendGeneration: number | null;
}

interface PendingFingerprintCheck {
    atTick: number;
    fingerprintTick: number;
    fingerprint: string;
    reason: 'mesh-batch-hash-mismatch' | 'mesh-batch-played-past';
}

export interface MeshOrderFollowerDiag {
    unconfirmedCount: number;
    unconfirmedTicks: number[];
    closedTicks: number[];
    heldPlaneAtTick: number | null;
    linkedFromTick: number | null;
    lastHostTick: number | null;
    queuedBatchClosed: number;
    pendingFingerprintChecks: number;
}

export class MeshOrderFollower {
    private readonly unconfirmed = new Map<string, UnconfirmedEntry>();
    private readonly closedTicks = new Set<number>();
    /** Ticks whose hold the heartbeat released (diag logged once each). */
    private readonly safetyReleased = new Set<number>();
    private readonly pendingChecks = new Map<number, PendingFingerprintCheck>();
    private queuedBatchClosed: MeshBatchClosedMessage[] = [];
    /** Canonical tick at which the host link last came up; null while not sequenced. */
    private linkedFromTick: number | null = null;
    private lastHostTick: number | null = null;
    private heldPlaneAtTick: number | null = null;
    /** Last known host-link state (for idempotent {@link handleHostLinkChanged}); sequenced implies up. */
    private linkUp = true;
    /** Lobby setting "Direct orders" (see {@link setOrdersEnabled}). */
    private ordersEnabled = true;
    /** Bumped by link drops and recovery so a stale link-drop continuation does nothing. */
    private generation = 0;

    private readonly now: () => number;
    private readonly setTimer: (fn: () => void, ms: number) => TimerHandle;
    private readonly clearTimer: (handle: TimerHandle) => void;

    constructor(private readonly deps: MeshOrderFollowerDeps) {
        this.now = deps.now ?? (() => Date.now());
        this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
        this.clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    }

    // ---------------------------------------------------------------- submit

    /** Rule 1: apply locally (unless the caller did), broadcast `battle-order`, track until confirmed. */
    submit(row: MeshOrderRow, opts: { skipLocalApply: boolean }): void {
        this.observeSequenced();
        if (!opts.skipLocalApply) this.deps.applyRows([row]);
        const send = this.deps.send;
        if (!send) {
            this.deps.log('mesh order: no mesh sender, posting over HTTP', { idHash: row.idHash, atTick: row.atTick });
            this.deps.postViaHttp(row, { resend: false });
            return;
        }
        const previous = this.unconfirmed.get(row.idHash);
        if (previous?.timer != null) this.clearTimer(previous.timer);
        const entry: UnconfirmedEntry = {
            row,
            sentAtMs: this.now(),
            timer: null,
            accepted: false,
            resendGeneration: null,
        };
        this.unconfirmed.set(row.idHash, entry);
        entry.timer = this.setTimer(() => this.handleResultTimeout(row.idHash), MESH_ORDER_RESULT_TIMEOUT_MS);
        send({ kind: 'battle-order', atTick: row.atTick, idHash: row.idHash, order: row.order, finalized: row.finalized });
    }

    // ---------------------------------------------------------------- inbound

    handleMessage(fromPlayerId: string, message: BattleOrderMeshMessage): void {
        if (fromPlayerId === this.deps.playerId) return;
        if (message.kind === 'battle-order') return; // only the host acts on orders
        if (this.deps.hostPlayerId != null && fromPlayerId !== this.deps.hostPlayerId) return;
        if (message.kind === 'battle-order-result') {
            this.handleResult(message);
            return;
        }
        if (!this.ordersEnabled) {
            this.rememberClosed(message.atTick);
            return;
        }
        if (this.isPreviewActive()) {
            this.queuedBatchClosed.push(message);
            if (this.queuedBatchClosed.length > MAX_QUEUED_BATCH_CLOSED) this.queuedBatchClosed.shift();
            return;
        }
        this.drainQueuedBatchClosed();
        this.processBatchClosed(message);
    }

    // ---------------------------------------------------------------- hold

    /** Rule 3: hold `plane` open until the host's batch-closed for it arrives. Read inside `tryResumeParallel`. */
    isHoldFor(plane: WaitingForOrders): boolean {
        if (!this.observeSequenced()) return this.noHold(plane);
        if (this.isPreviewActive()) return this.noHold(plane);
        this.runPendingFingerprintChecks();
        const linkedFrom = this.linkedFromTick;
        // The plane open when the link came up (paused at `atTick - 1`) or earlier is not held: its rows may have gone
        // over HTTP and its batch-closed may have been broadcast before the link existed.
        if (linkedFrom == null || plane.atTick <= linkedFrom + 1) return this.noHold(plane);
        if (this.closedTicks.has(plane.atTick)) return this.noHold(plane);
        if (this.lastHostTick != null && this.lastHostTick >= plane.atTick) {
            this.noteSafetyRelease(plane.atTick, 'hold');
            return this.noHold(plane);
        }
        this.heldPlaneAtTick = plane.atTick;
        return true;
    }

    // ---------------------------------------------------------------- heartbeat / server rows

    /** Rules 5 and 6: confirm rows the host has passed and release a hold the heartbeat shows is already closed. */
    noteHeartbeatHostTick(hostTick: number): void {
        if (!Number.isFinite(hostTick)) return;
        if (this.lastHostTick == null || hostTick > this.lastHostTick) this.lastHostTick = hostTick;
        const tail = this.lastHostTick;
        for (const [idHash, entry] of this.unconfirmed) {
            if (entry.row.atTick <= tail) this.dropUnconfirmed(idHash);
        }
        this.observeSequenced();
        if (this.isPreviewActive()) return;
        this.drainQueuedBatchClosed();
        this.runPendingFingerprintChecks();
        const plane = this.deps.session.getWaitingForOrdersBatch?.() ?? null;
        if (
            plane &&
            this.heldPlaneAtTick === plane.atTick &&
            tail >= plane.atTick &&
            !this.closedTicks.has(plane.atTick)
        ) {
            this.noteSafetyRelease(plane.atTick, 'heartbeat');
            this.heldPlaneAtTick = null;
            this.deps.session.retryParallelResume?.();
        }
        this.pruneClosedTicks();
    }

    /** Rule 5: the server shows these rows, so they are durable. */
    noteServerRowIdHashes(idHashes: Iterable<string>): void {
        for (const idHash of idHashes) {
            if (this.unconfirmed.has(idHash)) this.dropUnconfirmed(idHash);
        }
    }

    // ---------------------------------------------------------------- link / preview / recovery

    /**
     * Lobby setting. Turning it off drops what the mesh path still meant to do with closed batches: queued ones are
     * only remembered as closed and pending fingerprint checks are forgotten (the HTTP reconcilers take over). Holds and
     * unconfirmed rows are handled by {@link handleHostLinkChanged}, which BattleNet calls next.
     */
    setOrdersEnabled(enabled: boolean): void {
        this.ordersEnabled = enabled;
        if (enabled) return;
        for (const message of this.queuedBatchClosed) this.rememberClosed(message.atTick);
        this.queuedBatchClosed = [];
        this.pendingChecks.clear();
    }

    /** Rule 7 on down; on up, remember the canonical tick so only later planes are held. */
    handleHostLinkChanged(up: boolean): void {
        if (up) {
            // Idempotent: BattleNet may report "up" on every peer-link change, which must not move the mark.
            if (!this.linkUp || this.linkedFromTick == null) this.linkedFromTick = this.canonicalTick();
            this.linkUp = true;
            return;
        }
        const hadLink = this.linkUp;
        this.linkUp = false;
        this.linkedFromTick = null;
        const released = this.heldPlaneAtTick;
        this.heldPlaneAtTick = null;
        const hasUnflagged = [...this.unconfirmed.values()].some((e) => e.resendGeneration == null);
        if (!hadLink && !hasUnflagged) return;
        const generation = ++this.generation;
        let pending = 0;
        for (const entry of this.unconfirmed.values()) {
            if (entry.timer != null) this.clearTimer(entry.timer);
            entry.timer = null;
            entry.resendGeneration = generation; // also re-flags rows a previous drop is still waiting on
            pending++;
        }
        this.deps.log('mesh orders: host link down, falling back to HTTP', {
            releasedPlaneAtTick: released,
            unconfirmed: pending,
        });
        this.deps.session.retryParallelResume?.();
        const finish = (): void => this.resendAfterLinkDrop(generation);
        this.deps.forcePoll().then(finish, finish);
    }

    /** The ITS preview ended: process batch-closed messages that arrived during it. */
    handlePreviewEnded(): void {
        if (this.isPreviewActive()) return;
        this.drainQueuedBatchClosed();
        this.runPendingFingerprintChecks();
    }

    /** Rule 8: recovery entry clears unconfirmed rows, closed ticks and holds. */
    resetForRecovery(): void {
        this.generation++;
        for (const entry of this.unconfirmed.values()) {
            if (entry.timer != null) this.clearTimer(entry.timer);
        }
        this.unconfirmed.clear();
        this.closedTicks.clear();
        this.safetyReleased.clear();
        this.pendingChecks.clear();
        this.queuedBatchClosed = [];
        this.linkedFromTick = null;
        this.lastHostTick = null;
        this.heldPlaneAtTick = null;
    }

    /** For the sync debug bridge. */
    getDiag(): MeshOrderFollowerDiag {
        return {
            unconfirmedCount: this.unconfirmed.size,
            unconfirmedTicks: [...this.unconfirmed.values()].map((e) => e.row.atTick),
            closedTicks: [...this.closedTicks].sort((a, b) => a - b),
            heldPlaneAtTick: this.heldPlaneAtTick,
            linkedFromTick: this.linkedFromTick,
            lastHostTick: this.lastHostTick,
            queuedBatchClosed: this.queuedBatchClosed.length,
            pendingFingerprintChecks: this.pendingChecks.size,
        };
    }

    // ---------------------------------------------------------------- internals: results

    private handleResult(message: MeshOrderResultMessage): void {
        const entry = this.unconfirmed.get(message.idHash);
        if (!entry) return; // someone else's row, or already confirmed / handed to HTTP
        if (message.accepted) {
            if (entry.timer != null) this.clearTimer(entry.timer);
            entry.timer = null;
            entry.accepted = true;
            return;
        }
        const reason: MeshOrderRejectReason | undefined = message.reason;
        if (reason === 'not_open_yet') {
            this.dropUnconfirmed(message.idHash);
            this.deps.log('mesh order: host plane not open yet, posting over HTTP', {
                idHash: message.idHash,
                atTick: entry.row.atTick,
            });
            this.deps.postViaHttp(entry.row, { resend: false });
            return;
        }
        if (reason === 'tick_in_past' && this.isTickClosed(entry.row.atTick)) {
            this.dropUnconfirmed(message.idHash);
            this.deps.log('mesh order: tick_in_past for a closed tick, ignored', {
                idHash: message.idHash,
                atTick: entry.row.atTick,
            });
            return;
        }
        this.dropUnconfirmed(message.idHash);
        this.deps.log('mesh order: rejected by host, resyncing', {
            idHash: message.idHash,
            atTick: entry.row.atTick,
            unitId: entry.row.order.unitId,
            reason: reason ?? null,
        });
        this.deps.requestResync('mesh-order-rejected');
    }

    private handleResultTimeout(idHash: string): void {
        const entry = this.unconfirmed.get(idHash);
        if (!entry || entry.accepted || entry.resendGeneration != null) return;
        entry.timer = null;
        if (this.isTickClosed(entry.row.atTick)) {
            // The batch closed without an answer for this row; the fingerprint check covers it. Keep it until the
            // server confirms, in case the link drops first.
            entry.accepted = true;
            return;
        }
        this.unconfirmed.delete(idHash);
        this.deps.log('mesh order: no result from host, posting over HTTP', {
            idHash,
            atTick: entry.row.atTick,
            waitedMs: this.now() - entry.sentAtMs,
        });
        this.deps.postViaHttp(entry.row, { resend: true });
    }

    private resendAfterLinkDrop(generation: number): void {
        if (generation !== this.generation) return;
        const tail = this.lastHostTick;
        let posted = 0;
        let confirmed = 0;
        for (const [idHash, entry] of [...this.unconfirmed]) {
            if (entry.resendGeneration !== generation) continue;
            this.unconfirmed.delete(idHash);
            if (tail != null && entry.row.atTick <= tail) {
                confirmed++;
                continue;
            }
            this.deps.postViaHttp(entry.row, { resend: true });
            posted++;
        }
        if (posted > 0 || confirmed > 0) {
            this.deps.log('mesh orders: link-drop resend', { posted, confirmedByHostTick: confirmed, hostTick: tail });
        }
    }

    private dropUnconfirmed(idHash: string): void {
        const entry = this.unconfirmed.get(idHash);
        if (!entry) return;
        if (entry.timer != null) this.clearTimer(entry.timer);
        this.unconfirmed.delete(idHash);
    }

    // ---------------------------------------------------------------- internals: batch closed

    private processBatchClosed(message: MeshBatchClosedMessage): void {
        const { atTick } = message;
        if (this.closedTicks.has(atTick)) return; // duplicate
        this.rememberClosed(atTick);
        if (this.heldPlaneAtTick === atTick) this.heldPlaneAtTick = null;
        for (const row of message.rows) {
            const own = this.unconfirmed.get(row.idHash);
            if (own) {
                if (own.timer != null) this.clearTimer(own.timer);
                own.timer = null;
                own.accepted = true;
            }
        }

        const playedPast = this.deps.session.getEngineTick() >= atTick;
        if (playedPast) {
            const unknown = message.rows.filter((r) => !this.deps.isApplied(r.idHash)).map((r) => r.idHash);
            if (unknown.length > 0) {
                this.deps.log('mesh batch closed: played past a batch with rows this client never applied', {
                    atTick,
                    engineTick: this.deps.session.getEngineTick(),
                    unknownIdHashes: unknown,
                });
                this.deps.requestResync('mesh-batch-played-past');
                return;
            }
            this.addFingerprintCheck(message, 'mesh-batch-played-past');
            this.runPendingFingerprintChecks();
            return;
        }

        if (message.rows.length > 0) {
            const { allKnown } = this.deps.applyRows(message.rows);
            if (!allKnown) {
                this.deps.log('mesh batch closed: a row was refused by the local engine', { atTick });
                this.deps.requestResync('mesh-batch-played-past');
                return;
            }
        }
        this.addFingerprintCheck(message, 'mesh-batch-hash-mismatch');
        this.runPendingFingerprintChecks();
        this.deps.session.retryParallelResume?.();
    }

    private rememberClosed(atTick: number): void {
        this.closedTicks.add(atTick);
        this.pruneClosedTicks();
    }

    private drainQueuedBatchClosed(): void {
        if (this.queuedBatchClosed.length === 0) return;
        const queued = this.queuedBatchClosed;
        this.queuedBatchClosed = [];
        for (const message of queued) this.processBatchClosed(message);
    }

    private addFingerprintCheck(message: MeshBatchClosedMessage, reason: PendingFingerprintCheck['reason']): void {
        if (message.fingerprint == null) {
            this.deps.log('mesh batch closed: host sent no fingerprint, check skipped', {
                atTick: message.atTick,
                fingerprintTick: message.fingerprintTick,
            });
            return;
        }
        this.pendingChecks.set(message.fingerprintTick, {
            atTick: message.atTick,
            fingerprintTick: message.fingerprintTick,
            fingerprint: message.fingerprint,
            reason,
        });
        if (this.pendingChecks.size > MAX_PENDING_FINGERPRINT_CHECKS) {
            const oldest = Math.min(...this.pendingChecks.keys());
            this.pendingChecks.delete(oldest);
        }
    }

    /** Compare each pending host fingerprint once the canonical ring has its tick. Never during a preview. */
    private runPendingFingerprintChecks(): void {
        if (this.pendingChecks.size === 0 || this.isPreviewActive()) return;
        const engineTick = this.deps.session.getEngineTick();
        for (const [fpTick, check] of [...this.pendingChecks]) {
            if (engineTick < fpTick) continue; // the local sim has not completed that tick yet
            this.pendingChecks.delete(fpTick);
            const entries = this.deps.session.getFingerprintRange(fpTick, fpTick);
            // One entry per completed tick; take the newest should a rewind have left two.
            const local = entries.length > 0 ? entries[entries.length - 1]!.fp : null;
            if (local == null) {
                this.deps.log('mesh batch closed: tick no longer in the fingerprint ring, check skipped', {
                    atTick: check.atTick,
                    fingerprintTick: fpTick,
                    engineTick,
                });
                continue;
            }
            if (local !== check.fingerprint) {
                this.deps.log('mesh batch closed: fingerprint mismatch', {
                    atTick: check.atTick,
                    fingerprintTick: fpTick,
                    hostFingerprint: check.fingerprint,
                    localFingerprint: local,
                    reason: check.reason,
                });
                this.deps.requestResync(check.reason);
                return;
            }
        }
    }

    // ---------------------------------------------------------------- internals: misc

    private noHold(plane: WaitingForOrders): false {
        if (this.heldPlaneAtTick === plane.atTick) this.heldPlaneAtTick = null;
        return false;
    }

    private noteSafetyRelease(atTick: number, via: 'hold' | 'heartbeat'): void {
        if (this.safetyReleased.has(atTick)) return;
        this.safetyReleased.add(atTick);
        this.deps.log('diag: mesh batch-closed missed', { atTick, hostTick: this.lastHostTick, via });
    }

    /** A tick counts as closed once its batch-closed arrived (processed or queued) or the host tail passed it. */
    private isTickClosed(atTick: number): boolean {
        if (this.closedTicks.has(atTick)) return true;
        if (this.queuedBatchClosed.some((m) => m.atTick === atTick)) return true;
        return this.lastHostTick != null && this.lastHostTick >= atTick;
    }

    /** Tracks the sequenced state; the first observation after it turns on stands in for "link came up". */
    private observeSequenced(): boolean {
        if (!this.deps.isSequenced()) {
            this.linkedFromTick = null;
            return false;
        }
        this.linkUp = true;
        if (this.linkedFromTick == null) this.linkedFromTick = this.canonicalTick();
        return true;
    }

    private canonicalTick(): number {
        const timeline = this.deps.session.getTimeline?.();
        if (timeline?.kind === 'preview') return timeline.markTick;
        return this.deps.session.getEngineTick();
    }

    private isPreviewActive(): boolean {
        if (this.deps.session.getTimeline?.()?.kind === 'preview') return true;
        return this.deps.session.isInteractiveTargetingPreviewActive();
    }

    private pruneClosedTicks(): void {
        while (this.closedTicks.size > MAX_CLOSED_TICKS) {
            const oldest = Math.min(...this.closedTicks);
            this.closedTicks.delete(oldest);
            this.safetyReleased.delete(oldest);
        }
        if (this.safetyReleased.size > MAX_CLOSED_TICKS) {
            const oldest = Math.min(...this.safetyReleased);
            this.safetyReleased.delete(oldest);
        }
    }
}
