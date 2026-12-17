/**
 * Admin commands, network side (Design D3 of `docs/plans/admin-join-in-progress.md`). Owned by {@link BattleNet}.
 * Structured like {@link ReactionClaimController}: mesh messages are HINTS, the truth is the admin row the host
 * records in the order stream (`BattleNet.recordAdminCommand` -> `POST …/orders/admin-command`), which every client,
 * refresh, late joiner and replay applies at the same tick (`OrderManager.queueOrder` -> `applyAdminCommand`).
 *
 * Roles (one class, any combination; the admin may or may not be the host):
 * - **Issuer** ({@link issue}): builds the payload, tracks an own entry (`pending`), broadcasts
 *   `admin-command-request` (also when it is the host, so peers hold), re-sends it every
 *   `ADMIN_COMMAND_RESEND_MS` while pending. A non-host issuer gives up (`failed`) after
 *   `ADMIN_COMMAND_ISSUER_TIMEOUT_MS`; the host issuer never times out (it decides itself, at the next plane).
 * - **Host**: a request goes into `awaitingPlane` SYNCHRONOUSLY; from then until it is decided {@link isHoldFor}
 *   is true for every plane, so no plane resumes between "heard" and "recorded". At a canonical open plane
 *   (`session.getCanonicalOpenPlane()`: the engine's plane, or the ITS mark's plane while previewing) it judges
 *   the payload (`session.evaluateAdminCommand`), records the row for `plane.atTick` (which applies it locally),
 *   broadcasts the result, releases the hold and calls `session.retryParallelResume()`. With no plane open it
 *   waits: {@link handlePlaneOpened} (wired to the engine's `onWaitingForOrders`) and a kick from
 *   {@link isHoldFor} start the decision when one forms.
 * - **Non-host** (issuer or not): a heard, unanswered request holds every plane for
 *   `ADMIN_COMMAND_NONHOST_HOLD_MS` after it was last heard; an accepted result holds the plane with its `atTick`
 *   until the row is in the engine (`session.hasAdminCommand`). The row arriving through the normal poll ->
 *   `applyRemoteOrders` -> `tryResumeParallel` releases it. A client that played past the accepted tick without the
 *   row resyncs (`admin-command-played-ahead`), as does one whose session skipped a past-tick admin row
 *   ({@link handleSkippedPastAdminCommands}). Recovery loads snapshot + orders, which include the row.
 *
 * ITS previews and holds: the hold is read by `OrderPauseController.tryResumeParallel`, which returns early and
 * leaves the engine paused (no spinning; the RAF loop does not advance a paused engine). A preview that begins on a
 * held plane therefore waits at its mark until the hold releases (`retryParallelResume` re-runs
 * `tryResumeParallel` on the same engine object). A row that arrives during a preview is held by the ITS session
 * (`BattleSession.hasAdminCommand` counts those rows), and a held row forces a rollback/plane commit, so the
 * committed timeline always replays it at its tick.
 *
 * The host's verdict is advisory only: `applyAdminCommand` re-validates on every client at apply time, against
 * the same state, so a command that became invalid in between is a deterministic no-op everywhere.
 */

import { adminCommandOf, buildAdminCommandOrder, newAdminCommandId } from '../admin/adminCommandTypes';
import type { AdminCommand, AdminCommandPayload } from '../admin/adminCommandTypes';
import type { WaitingForOrders } from '../types';
import {
    ADMIN_COMMAND_ISSUER_TIMEOUT_MS,
    ADMIN_COMMAND_NONHOST_HOLD_MS,
    ADMIN_COMMAND_RESEND_MS,
} from './constants';
import type { AdminCommandEntry, AdminCommandMessage, BattleSessionHandle } from './types';

const MAX_TRACKED_ENTRIES = 32;
const MAX_HOST_RESULTS = 64;

type AdminCommandResultMessage = Extract<AdminCommandMessage, { kind: 'admin-command-result' }>;

/** What {@link AdminCommandControllerDeps.recordCommand} reports back to the host. */
export interface AdminCommandRecordOutcome {
    accepted: boolean;
    /** The tick the row was recorded for (the server's, when it already had the row). */
    atTick: number | null;
    reason?: string;
}

type TimerHandle = unknown;

export interface AdminCommandControllerDeps {
    isHost: boolean;
    playerId: string;
    hostPlayerId: string | null;
    session: BattleSessionHandle;
    /** Broadcast a hint over the mesh. Null when there is no mesh. */
    send: ((message: AdminCommandMessage) => void) | null;
    /** True while the mesh link to the host is up (always true on the host). */
    isHostLinkUp: () => boolean;
    /** Host only: durably record + locally apply the row (`BattleNet.recordAdminCommand`). */
    recordCommand: (req: {
        commandId: string;
        issuerPlayerId: string;
        atTick: number;
        command: AdminCommand;
    }) => Promise<AdminCommandRecordOutcome>;
    requestResync: (reason: string) => void;
    onChanged: (commandId: string | null) => void;
    /** Injectable for tests. */
    now?: () => number;
    setTimer?: (fn: () => void, ms: number) => TimerHandle;
    clearTimer?: (handle: TimerHandle) => void;
}

interface OwnRequest {
    command: AdminCommand;
    issuedAtMs: number;
}

export class AdminCommandController {
    private readonly entries = new Map<string, AdminCommandEntry>();
    /** Issuer: own requests still waiting for a result (re-sent on every ticker beat). */
    private readonly ownPending = new Map<string, OwnRequest>();
    /** Host: requests heard but not yet scheduled (no canonical plane open yet). Insertion order = arrival. */
    private readonly awaitingPlane = new Map<string, { issuerPlayerId: string; command: AdminCommand }>();
    /** Host: requests being judged / recorded right now. */
    private readonly deciding = new Set<string>();
    /** Host: the result broadcast for each decided command (re-broadcast on a repeat request). */
    private readonly hostResults = new Map<string, AdminCommandResultMessage>();
    /** Non-host: unanswered requests -> when last heard (hold window start). */
    private readonly unanswered = new Map<string, number>();
    /** Accepted commands whose row has not been seen in the engine yet -> their `atTick`. */
    private readonly scheduled = new Map<string, number>();
    private seq = 0;
    private ticker: TimerHandle | null = null;
    private holdExpiryTimer: TimerHandle | null = null;
    private kickPending = false;
    private disposed = false;

    private readonly now: () => number;
    private readonly setTimer: (fn: () => void, ms: number) => TimerHandle;
    private readonly clearTimer: (handle: TimerHandle) => void;

    constructor(private readonly deps: AdminCommandControllerDeps) {
        this.now = deps.now ?? (() => Date.now());
        this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
        this.clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
    }

    // ---------------------------------------------------------------- queries

    /** Every tracked command, oldest first (own and heard). Silent reconcile: never emits. */
    getEntries(): readonly AdminCommandEntry[] {
        this.reconcileApplied(false);
        return [...this.entries.values()];
    }

    /** True when this client may issue a command now (host, or the mesh link to the host is up). */
    canIssue(): boolean {
        if (this.deps.isHost) return true;
        return this.deps.send != null && this.deps.isHostLinkUp();
    }

    /**
     * `GameEngine.parallelResumeHold`: true when `plane` must stay open for an admin command.
     * Host: any request heard and not yet decided. Non-host: see the header.
     */
    isHoldFor(plane: WaitingForOrders): boolean {
        if (this.deps.isHost) {
            if (this.awaitingPlane.size > 0) this.kickScheduling();
            return this.awaitingPlane.size > 0 || this.deciding.size > 0;
        }
        const now = this.now();
        for (const heardAt of this.unanswered.values()) {
            if (now - heardAt < ADMIN_COMMAND_NONHOST_HOLD_MS) return true;
        }
        for (const [commandId, atTick] of this.scheduled) {
            if (atTick === plane.atTick && !this.hasCommand(commandId)) return true;
        }
        return false;
    }

    // ---------------------------------------------------------------- issuer

    /**
     * Issue an admin command as this player. Returns the command id, or null when nothing was sent: not host and
     * the mesh link to the host is down (or there is no mesh), or the command is malformed.
     */
    issue(command: AdminCommand): string | null {
        if (this.disposed || !this.canIssue()) return null;
        this.seq += 1;
        const commandId = newAdminCommandId(this.deps.playerId, this.now(), this.seq);
        // Normalize exactly as every receiver will (also rejects malformed commands).
        const payload = adminCommandOf(
            buildAdminCommandOrder({ commandId, issuerPlayerId: this.deps.playerId, command }),
        );
        if (!payload) return null;
        this.ownPending.set(commandId, { command: payload.command, issuedAtMs: this.now() });
        this.setEntry({
            commandId,
            issuerPlayerId: this.deps.playerId,
            command: payload.command,
            status: 'pending',
            atTick: null,
            own: true,
            updatedAtMs: this.now(),
        });
        if (!this.deps.isHost) this.markHeard(commandId);
        this.sendSafe({ kind: 'admin-command-request', commandId, command: payload.command });
        if (this.deps.isHost) this.hostOnRequest(payload);
        this.ensureTicker();
        return commandId;
    }

    // ---------------------------------------------------------------- inbound

    handleMessage(fromPlayerId: string, message: AdminCommandMessage): void {
        if (this.disposed || fromPlayerId === this.deps.playerId) return;
        if (message.kind === 'admin-command-request') {
            const payload = adminCommandOf(
                buildAdminCommandOrder({
                    commandId: message.commandId,
                    issuerPlayerId: fromPlayerId,
                    command: message.command,
                }),
            );
            if (!payload) return;
            const existing = this.entries.get(payload.commandId);
            const settled = existing != null && existing.status !== 'pending' && existing.status !== 'failed';
            if (!existing) {
                this.setEntry({
                    commandId: payload.commandId,
                    issuerPlayerId: fromPlayerId,
                    command: payload.command,
                    status: 'pending',
                    atTick: null,
                    own: false,
                    updatedAtMs: this.now(),
                });
            }
            if (this.deps.isHost) {
                this.hostOnRequest(payload);
            } else if (!settled) {
                this.markHeard(payload.commandId);
            }
            return;
        }
        // Results count only from the host (and the host trusts only itself).
        if (this.deps.isHost) return;
        if (this.deps.hostPlayerId != null && fromPlayerId !== this.deps.hostPlayerId) return;
        this.applyResult(message.commandId, message.accepted, message.atTick, message.reason);
    }

    /** Engine `onWaitingForOrders` (canonical timeline): a plane opened; the host schedules awaiting requests. */
    handlePlaneOpened(_plane: WaitingForOrders): void {
        if (this.disposed || !this.deps.isHost) return;
        this.scheduleAwaiting();
    }

    /** `GameEngine.onParallelPlaneClosed`: scheduled commands whose row is in the engine are `applied`. */
    handlePlaneClosed(_planeId: string): void {
        if (this.disposed) return;
        this.reconcileApplied(true);
    }

    /** The session skipped admin rows whose `atTick` this client already passed: rebuild from the stream. */
    handleSkippedPastAdminCommands(commandIds: readonly string[]): void {
        if (this.disposed || commandIds.length === 0) return;
        for (const id of commandIds) this.scheduled.delete(id);
        this.deps.requestResync('admin-command-played-ahead');
    }

    dispose(): void {
        this.disposed = true;
        if (this.ticker != null) this.clearTimer(this.ticker);
        if (this.holdExpiryTimer != null) this.clearTimer(this.holdExpiryTimer);
        this.ticker = null;
        this.holdExpiryTimer = null;
    }

    // ---------------------------------------------------------------- host

    private hostOnRequest(payload: AdminCommandPayload): void {
        const known = this.hostResults.get(payload.commandId);
        if (known) {
            this.sendSafe(known);
            return;
        }
        if (this.awaitingPlane.has(payload.commandId) || this.deciding.has(payload.commandId)) return;
        // Synchronous, before any await: from here until the result every plane stays open.
        this.awaitingPlane.set(payload.commandId, {
            issuerPlayerId: payload.issuerPlayerId,
            command: payload.command,
        });
        this.scheduleAwaiting();
    }

    /** Host: from inside `tryResumeParallel`; defer so the decision never re-enters it. */
    private kickScheduling(): void {
        if (this.kickPending) return;
        this.kickPending = true;
        queueMicrotask(() => {
            this.kickPending = false;
            this.scheduleAwaiting();
        });
    }

    /** Host: every awaiting request moves to `deciding` for the open canonical plane (no-op without a plane). */
    private scheduleAwaiting(): void {
        if (this.disposed || this.awaitingPlane.size === 0) return;
        const plane = this.canonicalOpenPlane();
        if (!plane) return;
        for (const [commandId, req] of [...this.awaitingPlane]) {
            this.awaitingPlane.delete(commandId);
            this.deciding.add(commandId); // still held: deciding counts
            void this.decide(commandId, req.issuerPlayerId, req.command, plane.atTick);
        }
    }

    private async decide(
        commandId: string,
        issuerPlayerId: string,
        command: AdminCommand,
        atTick: number,
    ): Promise<void> {
        let result: AdminCommandResultMessage;
        try {
            await Promise.resolve(); // never decide inside the caller's stack (it may be tryResumeParallel)
            const verdict = this.deps.session.evaluateAdminCommand?.({ commandId, issuerPlayerId, command }) ?? {
                ok: false as const,
                reason: 'no_engine',
            };
            if (!verdict.ok) {
                result = { kind: 'admin-command-result', commandId, accepted: false, atTick: null, reason: verdict.reason };
            } else {
                const outcome = await this.deps.recordCommand({ commandId, issuerPlayerId, atTick, command });
                result = outcome.accepted
                    ? { kind: 'admin-command-result', commandId, accepted: true, atTick: outcome.atTick ?? atTick }
                    : {
                          kind: 'admin-command-result',
                          commandId,
                          accepted: false,
                          atTick: null,
                          reason: outcome.reason ?? 'record_failed',
                      };
            }
        } catch (err) {
            console.warn('[AdminCommandController] decision failed', err);
            result = { kind: 'admin-command-result', commandId, accepted: false, atTick: null, reason: 'record_failed' };
        } finally {
            this.deciding.delete(commandId);
        }
        if (this.disposed) return;
        this.rememberHostResult(result);
        this.sendSafe(result);
        this.applyResult(commandId, result.accepted, result.atTick, result.reason, issuerPlayerId, command);
        // Release the hold: the plane may now resume.
        this.deps.session.retryParallelResume?.();
    }

    private rememberHostResult(result: AdminCommandResultMessage): void {
        this.hostResults.set(result.commandId, result);
        while (this.hostResults.size > MAX_HOST_RESULTS) {
            const oldest = this.hostResults.keys().next().value;
            if (oldest === undefined) break;
            this.hostResults.delete(oldest);
        }
    }

    // ---------------------------------------------------------------- results

    private applyResult(
        commandId: string,
        accepted: boolean,
        atTick: number | null,
        reason: string | undefined,
        issuerPlayerId = '',
        command: AdminCommand | null = null,
    ): void {
        this.unanswered.delete(commandId);
        this.ownPending.delete(commandId);
        const existing = this.entries.get(commandId);
        const acceptedTick = accepted && typeof atTick === 'number' && Number.isFinite(atTick) ? atTick : null;
        const landed = acceptedTick != null && this.hasCommand(commandId) && this.canonicalTick() >= acceptedTick;
        this.setEntry({
            commandId,
            issuerPlayerId: existing?.issuerPlayerId || issuerPlayerId,
            command: existing?.command ?? command,
            status: !accepted ? 'rejected' : landed ? 'applied' : 'scheduled',
            atTick: acceptedTick,
            ...(reason !== undefined && !accepted ? { reason } : {}),
            own: existing?.own ?? false,
            updatedAtMs: this.now(),
        });
        if (acceptedTick != null && !landed) {
            this.scheduled.set(commandId, acceptedTick);
            if (!this.deps.isHost) this.resyncIfPlayedAhead(commandId, acceptedTick);
        } else {
            this.scheduled.delete(commandId);
        }
        // A result may release a non-host hold (rejected, or accepted for another plane).
        if (!this.deps.isHost) this.deps.session.retryParallelResume?.();
    }

    /** Non-host: an accepted command for a tick this client already passed without the row. */
    private resyncIfPlayedAhead(commandId: string, atTick: number): void {
        if (this.hasCommand(commandId)) return;
        const plane = this.canonicalOpenPlane();
        if (plane && plane.atTick === atTick) return; // plane open: held until the row lands
        if (this.canonicalTick() < atTick) return; // not there yet: held when the plane forms
        this.scheduled.delete(commandId);
        this.deps.requestResync('admin-command-played-ahead');
    }

    /** Scheduled commands whose row is in the engine become `applied`. */
    private reconcileApplied(emit: boolean): void {
        const tick = this.canonicalTick();
        for (const [commandId, atTick] of [...this.scheduled]) {
            if (!this.hasCommand(commandId)) continue;
            // On a plane close the row is queued for the plane's tick, which runs next: it has landed.
            if (!emit && tick < atTick) continue;
            this.scheduled.delete(commandId);
            const entry = this.entries.get(commandId);
            if (!entry || entry.status !== 'scheduled') continue;
            entry.status = 'applied';
            entry.updatedAtMs = this.now();
            if (emit) this.deps.onChanged(commandId);
        }
    }

    // ---------------------------------------------------------------- timers

    /** Non-host: an unanswered request (own or heard) holds planes for the hold window from now. */
    private markHeard(commandId: string): void {
        this.unanswered.set(commandId, this.now());
        this.armHoldExpiry();
    }

    /** One timer at the earliest hold expiry: it re-runs `tryResumeParallel` so an expired hold releases. */
    private armHoldExpiry(): void {
        if (this.holdExpiryTimer != null) this.clearTimer(this.holdExpiryTimer);
        this.holdExpiryTimer = null;
        if (this.disposed || this.unanswered.size === 0) return;
        const now = this.now();
        let earliest = Infinity;
        for (const heardAt of this.unanswered.values()) earliest = Math.min(earliest, heardAt + ADMIN_COMMAND_NONHOST_HOLD_MS);
        this.holdExpiryTimer = this.setTimer(() => {
            this.holdExpiryTimer = null;
            const t = this.now();
            for (const [id, heardAt] of [...this.unanswered]) {
                if (t - heardAt >= ADMIN_COMMAND_NONHOST_HOLD_MS) this.unanswered.delete(id);
            }
            this.deps.session.retryParallelResume?.();
            this.armHoldExpiry();
        }, Math.max(0, earliest - now));
    }

    /** Issuer: re-send pending requests every beat; a non-host issuer gives up after the timeout. */
    private ensureTicker(): void {
        if (this.ticker != null || this.disposed || this.ownPending.size === 0) return;
        this.ticker = this.setTimer(() => {
            this.ticker = null;
            this.onTicker();
            this.ensureTicker();
        }, ADMIN_COMMAND_RESEND_MS);
    }

    private onTicker(): void {
        if (this.disposed) return;
        const now = this.now();
        for (const [commandId, req] of [...this.ownPending]) {
            const entry = this.entries.get(commandId);
            if (!entry || entry.status !== 'pending') {
                this.ownPending.delete(commandId);
                continue;
            }
            if (!this.deps.isHost && now - req.issuedAtMs >= ADMIN_COMMAND_ISSUER_TIMEOUT_MS) {
                this.ownPending.delete(commandId);
                this.unanswered.delete(commandId);
                entry.status = 'failed';
                entry.reason = 'no_result';
                entry.updatedAtMs = now;
                this.deps.onChanged(commandId);
                this.deps.session.retryParallelResume?.();
                continue;
            }
            if (!this.deps.isHost) this.markHeard(commandId);
            this.sendSafe({ kind: 'admin-command-request', commandId, command: req.command });
        }
    }

    // ---------------------------------------------------------------- helpers

    private hasCommand(commandId: string): boolean {
        return this.deps.session.hasAdminCommand?.(commandId) ?? false;
    }

    private canonicalOpenPlane(): WaitingForOrders | null {
        const { session } = this.deps;
        if (session.getCanonicalOpenPlane) return session.getCanonicalOpenPlane();
        return session.getWaitingForOrdersBatch();
    }

    /** The canonical engine tick: the mark's plane tick while an ITS preview runs ahead, else the engine's. */
    private canonicalTick(): number {
        const { session } = this.deps;
        if (session.isInteractiveTargetingPreviewActive?.()) {
            const plane = this.canonicalOpenPlane();
            if (plane) return plane.atTick - 1;
        }
        return session.getEngineTick();
    }

    private sendSafe(message: AdminCommandMessage): void {
        try {
            this.deps.send?.(message);
        } catch (err) {
            console.warn('[AdminCommandController] send failed', err);
        }
    }

    private setEntry(entry: AdminCommandEntry): void {
        this.entries.delete(entry.commandId); // re-insert so insertion order = recency
        this.entries.set(entry.commandId, entry);
        while (this.entries.size > MAX_TRACKED_ENTRIES) {
            const oldest = this.entries.keys().next().value;
            if (oldest === undefined) break;
            this.entries.delete(oldest);
        }
        this.deps.onChanged(entry.commandId);
    }
}
