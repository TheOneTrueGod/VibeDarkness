/**
 * Parallel order-pause logic for `GameEngine`, moved out of the class as a pure move.
 *
 * A pause is formed in two stages. During a tick, units (or the post-unit scheduling step) record a
 * `deferredOrderPause` on the engine; right after `TICK_END` for that tick,
 * {@link OrderPauseController.commitDeferredOrderPauseAfterCompletedTick} turns it into
 * `waitingForOrders`. {@link OrderPauseController.tryResumeParallel} clears it once every waiter has an order.
 *
 * Ownership: `deferredOrderPause`, the callbacks and the per-tick completion set stay on `GameEngine`
 * (tests and `BattleSession` reach them there; `fromJSON` resets `deferredOrderPause`). This class owns only
 * `droppedItsPreviewPause`, which is ephemeral and never serialized. See `game-sync-data-flow` for the
 * networked side.
 */

import { getAbility } from '../../abilities/AbilityRegistry';
import {
    elapsedIsInCoopCooldown,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
} from '../../abilities/abilityTimings';
import { getCastElapsed } from '../time/actorClock';
import type { OrderWaiter } from '../types';
import type { Unit } from '../units/Unit';
import type { GameEngine } from '../GameEngine';
import type { ItsCommitPlane, MergedPauseWaiters } from '../interaction/itsCommitPlane';

/**
 * Extra data for `GameEngine.onItsParallelPauseDecision`. `mergedWaiters` / `coopCancelOwnerIds` are what a
 * canonical run would form for this pause after the natural-completion merge (see
 * {@link OrderPauseController.resolveMergedPauseWaiters}); nothing is cancelled to compute them.
 */
export interface ItsParallelPauseDecisionInfo {
    /** Set when the waiters were missing-pick waiters dropped as an automatic pass-and-fizzle. */
    missingPick?: true;
    mergedWaiters: OrderWaiter[];
    coopCancelOwnerIds: string[];
}

/** Co-op cancels one unit would take when a natural completion merges a pause (see {@link OrderPauseController}). */
interface CoopCancelPlan {
    unit: Unit;
    /** Active abilities inside their co-op cooldown window. */
    abilityIds: string[];
    /** The unit's Wait is past its minimum time (co-op cancellable). */
    cancelWait: boolean;
}

function compareWaiters(a: OrderWaiter, b: OrderWaiter): number {
    return a.ownerId !== b.ownerId ? a.ownerId.localeCompare(b.ownerId) : a.unitId.localeCompare(b.unitId);
}

export class OrderPauseController {
    /**
     * Parallel pause the ITS preview dropped during the current tick (host/solo playahead), kept so an
     * in-place commit at that tick can form it exactly as a canonical run would. Cleared each tick.
     * See {@link commitDroppedItsPreviewPauseForStopTick}.
     */
    private droppedItsPreviewPause: {
        gameTick: number;
        waiters: OrderWaiter[];
        naturalCompletionUnitIds: readonly string[];
    } | null = null;

    constructor(private readonly engine: GameEngine) {}

    /** Called once per normal tick, before the units run (the preview drop only lives for one tick). */
    /** Outcome of the last {@link commitDroppedItsPreviewPauseForStopTick} call (diagnostics only). */
    lastDroppedPauseCommitDiag: {
        declined: string | null;
        droppedGameTick: number | null;
        droppedWaiterUnitIds: string[];
        engineTick: number;
    } | null = null;

    clearDroppedItsPreviewPause(): void {
        this.droppedItsPreviewPause = null;
    }

    /**
     * Remember a parallel pause the ITS preview dropped this tick (pre-merge waiters). A second drop on the
     * same tick joins the first, so the saved pause is the one a canonical run would have formed.
     */
    private recordDroppedItsPreviewPause(waiters: readonly OrderWaiter[], naturalCompletionUnitIds: readonly string[]): void {
        const { engine } = this;
        const earlier = this.droppedItsPreviewPause;
        if (earlier == null || earlier.gameTick !== engine.gameTick) {
            this.droppedItsPreviewPause = {
                gameTick: engine.gameTick,
                waiters: [...waiters],
                naturalCompletionUnitIds: [...naturalCompletionUnitIds],
            };
            return;
        }
        const merged = [...earlier.waiters];
        for (const w of waiters) {
            if (!merged.some((m) => m.unitId === w.unitId)) merged.push(w);
        }
        merged.sort(compareWaiters);
        this.droppedItsPreviewPause = {
            gameTick: engine.gameTick,
            waiters: merged,
            naturalCompletionUnitIds: [...new Set([...earlier.naturalCompletionUnitIds, ...naturalCompletionUnitIds])],
        };
    }

    /**
     * Tick tail, after {@link commitDeferredOrderPauseAfterCompletedTick} formed no pause: when the preview dropped
     * a pause this tick, offer it as an ITS commit plane. The snapshot is only taken if the callback asks for it,
     * so repeated drops of the same idle waiters stay cheap.
     */
    offerItsCommitPlaneCandidateAfterTick(): void {
        const { engine } = this;
        const cb = engine.onItsCommitPlaneCandidate;
        const dropped = this.droppedItsPreviewPause;
        if (cb == null || dropped == null || dropped.gameTick !== engine.gameTick) return;
        if (!engine.isSequentialTargetingPreview) return;
        cb({
            gameTick: dropped.gameTick,
            waiters: dropped.waiters.map((w) => ({ ...w })),
            naturalCompletionUnitIds: [...dropped.naturalCompletionUnitIds],
            takeSnapshot: () => engine.takeItsCommitPlaneSnapshot(),
        });
    }

    /**
     * The waiters a pause of `waiters` would end with after the natural-completion merge, and the owners whose
     * units the co-op cancel would hit, computed without cancelling anything. Same rules as
     * {@link commitDeferredOrderPauseAfterCompletedTick}, which shares the planning code below.
     *
     * Prediction: a unit the co-op cancel would hit is checked as if its cancelled casts (and Wait) were gone.
     * Side effects of a real cancel (for example an on-cancel buff) are not simulated.
     */
    resolveMergedPauseWaiters(waiters: OrderWaiter[], naturalCompletionUnitIds: readonly string[]): MergedPauseWaiters {
        const triggerTeamIds = this.naturalMergeTriggerTeamIds(waiters, naturalCompletionUnitIds);
        if (triggerTeamIds == null) {
            return { waiters: [...waiters], coopCancelOwnerIds: [] };
        }
        const waiterUnitIds = new Set(waiters.map((w) => w.unitId));
        const plans = new Map<string, CoopCancelPlan>();
        for (const unit of this.engine.units) {
            const plan = this.planCoopCancelForUnit(unit, waiterUnitIds, triggerTeamIds);
            if (plan) plans.set(unit.id, plan);
        }
        const owners = new Set<string>();
        for (const plan of plans.values()) owners.add(plan.unit.ownerId);
        const { orderMgr } = this.engine.state;
        const merged = this.collectMergedWaiters(waiters, (unit) => {
            const plan = plans.get(unit.id);
            return plan == null
                ? orderMgr.shouldPauseForOrders(unit)
                : this.withCoopCancelPredicted(plan, () => orderMgr.shouldPauseForOrders(unit));
        });
        return { waiters: merged, coopCancelOwnerIds: [...owners].sort() };
    }

    /**
     * Team ids whose natural completion triggers the merge (co-op cancel + extra idle waiters), or null when
     * no merge runs: no waiter completed naturally, or the pause is mid-cast (conditional cancel, reaction,
     * missing pick), which is never a natural completion.
     */
    private naturalMergeTriggerTeamIds(
        waiters: readonly OrderWaiter[],
        naturalCompletionUnitIds: readonly string[],
    ): Set<string> | null {
        if (this.waitersIncludeConditionalCancelPause(waiters) || this.waitersIncludeMissingPickPause(waiters)) {
            return null;
        }
        const naturalSet = new Set(naturalCompletionUnitIds);
        let hadNaturalWaiter = false;
        const triggerTeamIds = new Set<string>();
        for (const w of waiters) {
            if (!naturalSet.has(w.unitId)) continue;
            hadNaturalWaiter = true;
            const u = this.engine.getUnit(w.unitId);
            if (u) triggerTeamIds.add(u.teamId);
        }
        return hadNaturalWaiter ? triggerTeamIds : null;
    }

    /** Co-op cancels `unit` would take in a natural-completion merge, or null when it takes none. */
    private planCoopCancelForUnit(
        unit: Unit,
        waiterUnitIds: ReadonlySet<string>,
        triggerTeamIds: ReadonlySet<string>,
    ): CoopCancelPlan | null {
        const { engine } = this;
        if (!unit.active || !unit.isAlive()) return null;
        if (!unit.isPlayerControlled()) return null;
        if (waiterUnitIds.has(unit.id)) return null;
        if (!triggerTeamIds.has(unit.teamId)) return null;
        const abilityIds: string[] = [];
        for (const active of unit.activeAbilities) {
            const ability = getAbility(active.abilityId);
            if (!ability) continue;
            const entries = resolveAbilityTimingEntries(ability, unit, engine);
            const intervals = normalizeAbilityTimingsToIntervals(entries);
            const elapsed = Math.max(0, getCastElapsed(unit, active, engine));
            if (elapsedIsInCoopCooldown(elapsed, intervals)) abilityIds.push(active.abilityId);
        }
        // Wait action coop cancel: if the unit is past its min wait time it is in the
        // coop-cancellable window (last 1 s of the 1.5–2.5 s wait duration).
        const cancelWait =
            unit.isInWaitLockout() && unit.waitMinEndTime !== null && engine.gameTime >= unit.waitMinEndTime;
        return abilityIds.length > 0 || cancelWait ? { unit, abilityIds, cancelWait } : null;
    }

    /** Apply a co-op cancel plan for real (canonical pause formation). */
    private applyCoopCancel(plan: CoopCancelPlan): void {
        const { unit } = plan;
        for (const abilityId of plan.abilityIds) {
            this.engine.cancelActiveAbility(unit.id, abilityId);
        }
        if (plan.cancelWait) {
            unit.waitMinEndTime = null;
            unit.waitMaxEndTime = null;
            unit.waitAbilityMode = null;
        }
    }

    /**
     * Run `fn` with the plan's casts and Wait temporarily removed from the unit (restored afterwards, no events),
     * so order-owing checks see the unit as a real cancel would leave it.
     */
    private withCoopCancelPredicted<T>(plan: CoopCancelPlan, fn: () => T): T {
        const { unit } = plan;
        const savedAbilities = unit.activeAbilities;
        const savedWaitMin = unit.waitMinEndTime;
        const savedWaitMax = unit.waitMaxEndTime;
        const savedWaitMode = unit.waitAbilityMode;
        const cancelled = new Set(plan.abilityIds);
        unit.activeAbilities = savedAbilities.filter((a) => !cancelled.has(a.abilityId));
        if (plan.cancelWait) {
            unit.waitMinEndTime = null;
            unit.waitMaxEndTime = null;
            unit.waitAbilityMode = null;
        }
        try {
            return fn();
        } finally {
            unit.activeAbilities = savedAbilities;
            unit.waitMinEndTime = savedWaitMin;
            unit.waitMaxEndTime = savedWaitMax;
            unit.waitAbilityMode = savedWaitMode;
        }
    }

    /** `waiters` plus every other unit that owes an order (`owesOrder`), sorted by owner then unit. */
    private collectMergedWaiters(waiters: readonly OrderWaiter[], owesOrder: (unit: Unit) => boolean): OrderWaiter[] {
        const mergedIds = new Set(waiters.map((w) => w.unitId));
        const merged: OrderWaiter[] = [...waiters];
        for (const unit of this.engine.units) {
            if (!unit.active || !unit.isAlive()) continue;
            if (mergedIds.has(unit.id)) continue;
            if (!owesOrder(unit)) continue;
            mergedIds.add(unit.id);
            merged.push({ unitId: unit.id, ownerId: unit.ownerId });
        }
        return merged.sort(compareWaiters);
    }

    /** True when any parallel-order waiter is owned by {@link localPlayerId}. */
    private deferredPauseIncludesLocalPlayer(waiters: readonly OrderWaiter[]): boolean {
        return waiters.some((w) => w.ownerId === this.engine.localPlayerId);
    }

    /**
     * True when any waiter unit is mid-cast awaiting a decision: a conditional cancel, or a reaction frame
     * (`reactionPending`). Both are pauses the sim must freeze on (ITS) and neither is a natural completion.
     */
    private waitersIncludeConditionalCancelPause(waiters: readonly OrderWaiter[]): boolean {
        return waiters.some((w) => {
            const unit = this.engine.getUnit(w.unitId);
            return unit?.reactionPending !== undefined
                || (unit?.activeAbilities.some((a) => a.conditionalCancelPaused) ?? false);
        });
    }

    /** True when any waiter unit has an active ability paused at a missing pick (`awaitingPickLabel`). */
    private waitersIncludeMissingPickPause(waiters: readonly OrderWaiter[]): boolean {
        return waiters.some((w) => this.waiterHasMissingPickPause(w));
    }

    private waiterHasMissingPickPause(waiter: OrderWaiter): boolean {
        return this.engine.getUnit(waiter.unitId)?.activeAbilities.some((a) => a.awaitingPickLabel !== undefined) ?? false;
    }

    /**
     * If `engine.deferredOrderPause` was set during the tick that just completed, commit `waitingForOrders`,
     * notify UI, and fire `onCheckpoint` — same `fixedUpdate` pass as `TICK_END` for that tick.
     *
     * @returns true when a parallel order pause was committed (caller returns from `fixedUpdate` after emitting tick tail).
     */
    commitDeferredOrderPauseAfterCompletedTick(): boolean {
        const { engine } = this;
        if (engine.deferredOrderPause == null || engine.deferredOrderPause.waiters.length === 0) {
            return false;
        }
        // Interactive targeting preview: a missing-pick waiter is always dropped, on host and non-host
        // (automatic pass-and-fizzle, so the previewing player's playahead keeps moving). Clearing
        // `awaitingPickLabel` leaves the label in `missingSelectLabels`, so the select fizzles the cast
        // on entry next tick. The hook always marks the preview as depending on another player, so the
        // commit rewinds and the real timeline asks the owner for the real pick. This deliberately
        // bypasses the non-host freeze rule (lobby 39E984): the forced rollback is what prevents the
        // sim from running past the host's order batch and deadlocking on submit.
        if (engine.isSequentialTargetingPreview) {
            const missingPickWaiters = engine.deferredOrderPause.waiters.filter((w) =>
                this.waiterHasMissingPickPause(w),
            );
            if (missingPickWaiters.length > 0) {
                for (const w of missingPickWaiters) {
                    for (const cast of engine.getUnit(w.unitId)?.activeAbilities ?? []) {
                        delete cast.awaitingPickLabel;
                    }
                }
                // Mid-cast pause: never merged, so the merged list is the waiters themselves.
                engine.onItsParallelPauseDecision?.('drop', missingPickWaiters, engine.gameTick, {
                    missingPick: true,
                    mergedWaiters: [...missingPickWaiters],
                    coopCancelOwnerIds: [],
                });
                const remaining = engine.deferredOrderPause.waiters.filter(
                    (w) => !missingPickWaiters.some((m) => m.unitId === w.unitId),
                );
                if (remaining.length === 0) {
                    engine.deferredOrderPause = null;
                    return false;
                }
                engine.deferredOrderPause.waiters = remaining;
            }
        }
        const previewWaiters = engine.deferredOrderPause.waiters;
        const isConditionalCancelPause = this.waitersIncludeConditionalCancelPause(previewWaiters);
        // Interactive targeting preview: ally-only pauses are always dropped so SelectTargetDef
        // intervals can run. On non-host (`freezeItsOnLocalPlayerParallelPause`), pauses that include
        // the local player must freeze (lobby 39E984) — otherwise the sim runs past the host's order
        // batch and deadlocks on submit. Host/solo keep legacy ITS playahead. The freeze test uses the
        // merged waiters: a pause that starts as [host's unit] can grow to include the local player's idle
        // unit (lobby 5E0F6B), and canon forms it with both.
        // Conditional cancel still commits the parallel pause; ITS session ends at commit() after Done.
        if (engine.isSequentialTargetingPreview) {
            const merged = this.resolveMergedPauseWaiters(
                previewWaiters,
                engine.deferredOrderPause.naturalCompletionUnitIds,
            );
            const info = { mergedWaiters: merged.waiters, coopCancelOwnerIds: merged.coopCancelOwnerIds };
            const freeze =
                isConditionalCancelPause
                || (engine.freezeItsOnLocalPlayerParallelPause && this.deferredPauseIncludesLocalPlayer(merged.waiters));
            if (!freeze) {
                engine.onItsParallelPauseDecision?.('drop', previewWaiters, engine.gameTick, info);
                this.recordDroppedItsPreviewPause(previewWaiters, engine.deferredOrderPause.naturalCompletionUnitIds);
                engine.deferredOrderPause = null;
                return false;
            }
            engine.onItsParallelPauseDecision?.('freeze', previewWaiters, engine.gameTick, info);
        }
        const { waiters: initialWaiters, naturalCompletionUnitIds } = engine.deferredOrderPause;
        engine.deferredOrderPause = null;
        const atTick = engine.gameTick + 1;

        // Conditional cancel and missing-pick pauses are not natural completions: no co-op cancel, no merge
        // (avoids unrelated team-ability interruptions during a single-unit decision).
        const triggerTeamIds = this.naturalMergeTriggerTeamIds(initialWaiters, naturalCompletionUnitIds);

        let teamworkCancelledOwnerIds: string[] | undefined;
        let waiters = [...initialWaiters];

        if (triggerTeamIds != null) {
            const initialWaiterUnitIds = new Set(initialWaiters.map((w) => w.unitId));
            const cancelledOwners = new Set<string>();
            for (const unit of engine.units) {
                const plan = this.planCoopCancelForUnit(unit, initialWaiterUnitIds, triggerTeamIds);
                if (plan == null) continue;
                this.applyCoopCancel(plan);
                cancelledOwners.add(unit.ownerId);
            }

            if (cancelledOwners.size > 0) {
                teamworkCancelledOwnerIds = [...cancelledOwners].sort();
            }

            // Same merge as resolveMergedPauseWaiters, on the state the real cancels left.
            waiters = this.collectMergedWaiters(initialWaiters, (unit) => engine.state.orderMgr.shouldPauseForOrders(unit));
        }

        // Every plane gets a deterministic id from its tick and the per-battle counter.
        engine.pausePlaneCounter += 1;
        engine.waitingForOrders = {
            waiters,
            atTick,
            planeId: `${atTick}:${engine.pausePlaneCounter}`,
            ...(teamworkCancelledOwnerIds !== undefined ? { teamworkCancelledOwnerIds } : {}),
        };
        // A pause formed during an ITS preview is a freeze: the preview stops for Done here (`isPreviewFrozenAtPause`).
        const previewCast = engine.isSequentialTargetingPreview ? engine.sequentialTargetingPreviewCast : null;
        if (previewCast != null) previewCast.frozenAtPause = { atTick };
        // Recorded claims that were waiting for this plane (replaying client) join it before anyone sees it.
        engine.state.orderMgr.drainReactionClaimsForPlane(engine.waitingForOrders);
        engine.isPaused = true;
        engine.snapshotIndex++;
        engine.onWaitingForOrders?.(engine.waitingForOrders);
        engine.onCheckpoint?.(engine.gameTick, engine.toJSON(), [...engine.pendingOrders]);
        return true;
    }

    /**
     * Host in-place ITS commit: the preview stopped at a tick whose parallel pause playahead dropped.
     * A canonical run of the same order commits that pause at the end of this tick (atTick = gameTick + 1),
     * so form it now — otherwise the next `fixedUpdate` collects the waiters one tick late.
     * Call after preview flags are cleared (promotion). No-op when the drop was on an earlier tick.
     *
     * @returns true when a parallel order pause was committed.
     */
    commitDroppedItsPreviewPauseForStopTick(): boolean {
        const { engine } = this;
        const dropped = this.droppedItsPreviewPause;
        this.droppedItsPreviewPause = null;
        const declined =
            dropped == null ? 'no_dropped_pause'
            : dropped.gameTick !== engine.gameTick ? 'stop_tick_mismatch'
            : engine.isSequentialTargetingPreview ? 'still_previewing'
            : engine.waitingForOrders != null ? 'pause_already_formed'
            : engine.deferredOrderPause != null ? 'deferred_pause_pending'
            : null;
        this.lastDroppedPauseCommitDiag = {
            declined,
            droppedGameTick: dropped?.gameTick ?? null,
            droppedWaiterUnitIds: dropped?.waiters.map((w) => w.unitId) ?? [],
            engineTick: engine.gameTick,
        };
        if (declined != null || dropped == null) {
            return false;
        }
        engine.state.levelEventManager.runVictoryChecks();
        return this.formSavedParallelPause(dropped);
    }

    /**
     * ITS plane commit: the engine was just restored from `plane.snapshot` (end of the tick the preview first
     * dropped a pause) and is no longer previewing. Form that pause exactly as a canonical run would.
     *
     * `fromJSON` infers a legacy pause from idle player units when a snapshot has none; a plane snapshot never
     * has one, so an inferred pause is discarded here and the real one (merge, co-op cancels, `planeId`) formed.
     *
     * @returns true when a parallel order pause was committed.
     */
    formItsCommitPlanePause(plane: ItsCommitPlane): boolean {
        const { engine } = this;
        if (engine.isSequentialTargetingPreview) return false;
        if (engine.gameTick !== plane.gameTick) return false;
        if (engine.waitingForOrders != null && engine.waitingForOrders.planeId === undefined && plane.snapshot.waitingForOrders == null) {
            engine.waitingForOrders = null;
            engine.isPaused = false;
        }
        if (engine.waitingForOrders != null || engine.deferredOrderPause != null) return false;
        engine.state.levelEventManager.runVictoryChecks();
        return this.formSavedParallelPause({
            waiters: plane.waiters.map((w) => ({ ...w })),
            naturalCompletionUnitIds: plane.naturalCompletionUnitIds,
        });
    }

    /** Form a saved (dropped) parallel pause through the canonical commit path (merge, co-op cancels, callbacks). */
    private formSavedParallelPause(saved: { waiters: OrderWaiter[]; naturalCompletionUnitIds: readonly string[] }): boolean {
        this.engine.deferredOrderPause = {
            waiters: saved.waiters,
            naturalCompletionUnitIds: saved.naturalCompletionUnitIds,
        };
        if (!this.commitDeferredOrderPauseAfterCompletedTick()) return false;
        // The tick's fingerprint row was recorded before this pause formed: mark it paused and re-emit it.
        this.engine.markCompletedTickPaused();
        return true;
    }

    /**
     * Unpause only when every frozen waiter has a pending order at the batch tick.
     * Invoked after each `applyOrder` / remote `queueOrder` while paused.
     *
     * Host: when {@link setOnParallelBatchResolved} returns a Promise (or promise-like result),
     * clears the pause only after it settles successfully — merge-applied HTTP uses this path.
     * When the hook returns a non‑thenable (for example undefined with no networked adapter),
     * the pause clears synchronously so headless/engine-only loops remain deterministic.
     * Non-host / no hook: clears synchronously.
     */
    tryResumeParallel(): void {
        const { engine } = this;
        const batch = engine.state.orderMgr.waitingForOrders;
        if (!batch) return;
        const allReady = batch.waiters.every((w: OrderWaiter) => engine.state.orderMgr.hasPendingEndTurnOrderForUnit(w.unitId, batch.atTick));
        if (!allReady) return;
        // Host: an undecided co-op claim request for this plane keeps it open (released by calling this again).
        if (engine.parallelResumeHold?.(batch)) return;

        const unitIds = batch.waiters.map((w: OrderWaiter) => w.unitId).sort();
        const batchAtTick = batch.atTick;
        const pauseBatch = batch;
        const cb = engine.onParallelBatchResolved;
        const finalizeResume = (): void => {
            if (engine.state.orderMgr.waitingForOrders !== pauseBatch) {
                return;
            }
            engine.state.orderMgr.waitingForOrders = null;
            engine.isPaused = false;
            engine.deferredOrderPause = null;
            engine.eventBus.emit('turn_end', { unitIds });
            engine.onStateChanged?.();
            if (pauseBatch.planeId !== undefined) engine.onParallelPlaneClosed?.(pauseBatch.planeId);
        };

        const isPromiseLike = (value: unknown): value is PromiseLike<unknown> => {
            return (
                !!value &&
                (typeof value === 'object' || typeof value === 'function') &&
                typeof (value as PromiseLike<unknown>).then === 'function'
            );
        };

        if (cb != null) {
            let hookResult: unknown;
            try {
                hookResult = cb(batchAtTick);
            } catch (err: unknown) {
                console.error('[GameEngine] onParallelBatchResolved failed', err);
                return;
            }

            if (isPromiseLike(hookResult)) {
                void Promise.resolve(hookResult)
                    .then(() => {
                        finalizeResume();
                    })
                    .catch((err: unknown) => {
                        console.error('[GameEngine] onParallelBatchResolved failed', err);
                        // Stay paused until desync recovery or host retry restores a consistent pause plane.
                    });
                return;
            }

            finalizeResume();
            return;
        }

        finalizeResume();
    }

    /**
     * Shared body: make `unit` a waiter in the deferred order pause committed at the end of this tick.
     *
     * A unit whose order pauses are held (`engine.isUnitOrderPauseHeld`, used by the Active Frame Time Lock) is
     * not added. The cast keeps whatever flag the caller set (`conditionalCancelPaused`, `awaitingPickLabel`,
     * `reactionPending`); the holder re-requests the pause when it releases the unit, so a holder must clear its
     * hold before it calls a `request…Pause` method for that unit.
     */
    requestMidCastOrderPause(unit: Unit): void {
        const { engine } = this;
        if (engine.isUnitOrderPauseHeld(unit.id)) return;
        const waiter: OrderWaiter = { unitId: unit.id, ownerId: unit.ownerId };
        if (engine.deferredOrderPause) {
            if (!engine.deferredOrderPause.waiters.some((w) => w.unitId === unit.id)) {
                engine.deferredOrderPause.waiters.push(waiter);
            }
        } else {
            engine.deferredOrderPause = {
                waiters: [waiter],
                naturalCompletionUnitIds: [],
            };
        }
    }

    /**
     * After the units have run this tick: when no pause is already waiting, collect the parallel waiters and either
     * schedule the deferred pause (committed after `TICK_END`) or, for an ITS preview, drop it and remember the drop.
     */
    scheduleParallelPauseAfterUnitTick(): void {
        const { engine } = this;
        if (engine.waitingForOrders == null) {
            const waiters = engine.state.orderMgr.collectParallelWaiters();
            // During ITS: host/solo ignore all parallel pauses (legacy playahead). Non-host only
            // schedules pauses whose merged waiters include the local player (see commitDeferredOrderPause…).
            // The merge only does work on a natural-completion tick, so repeated idle drops stay cheap.
            const merged =
                waiters.length > 0 && engine.isSequentialTargetingPreview
                    ? this.resolveMergedPauseWaiters(waiters, [...engine.naturalAbilityCompletionUnitIdsThisTick])
                    : null;
            const schedulePause =
                waiters.length > 0 &&
                (merged == null ||
                    (engine.freezeItsOnLocalPlayerParallelPause &&
                        this.deferredPauseIncludesLocalPlayer(merged.waiters)));
            if (schedulePause) {
                engine.state.levelEventManager.runVictoryChecks();
                // A mid-cast request made earlier this tick (conditional cancel, missing pick) already
                // holds a deferred pause. Merge into it instead of replacing it, or its waiter is lost
                // and the cast stays paused with no order batch to answer it.
                const earlier = engine.deferredOrderPause;
                if (earlier != null) {
                    const merged = [...earlier.waiters];
                    for (const w of waiters) {
                        if (!merged.some((m) => m.unitId === w.unitId)) merged.push(w);
                    }
                    merged.sort((a, b) =>
                        a.ownerId !== b.ownerId
                            ? a.ownerId.localeCompare(b.ownerId)
                            : a.unitId.localeCompare(b.unitId),
                    );
                    engine.deferredOrderPause = {
                        waiters: merged,
                        naturalCompletionUnitIds: [
                            ...new Set([
                                ...earlier.naturalCompletionUnitIds,
                                ...engine.naturalAbilityCompletionUnitIdsThisTick,
                            ]),
                        ],
                    };
                } else {
                    engine.deferredOrderPause = {
                        waiters,
                        naturalCompletionUnitIds: [...engine.naturalAbilityCompletionUnitIdsThisTick],
                    };
                }
                engine.naturalAbilityCompletionUnitIdsThisTick.clear();
            } else if (
                merged != null
                && !this.waitersIncludeConditionalCancelPause(waiters)
            ) {
                // Host/solo (and non-host ally-only): parallel pause would have formed but ITS
                // playahead skips scheduling it — same observability hook as drop in commitDeferred.
                engine.onItsParallelPauseDecision?.('drop', waiters, engine.gameTick, {
                    mergedWaiters: merged.waiters,
                    coopCancelOwnerIds: merged.coopCancelOwnerIds,
                });
                this.recordDroppedItsPreviewPause(waiters, [...engine.naturalAbilityCompletionUnitIdsThisTick]);
            }
        }
    }
}
