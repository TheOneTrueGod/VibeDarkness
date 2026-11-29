/** Commit and restore-to-mark paths for InteractiveTargetingSession (rollback, plane and in-place). */

import type { BattleOrder } from '../types';
import type { BattleSession, SequentialTargetingRewindReason } from '../BattleSession';
import { getAbility } from '../../abilities/AbilityRegistry';
import { isPreviewCastConditionalCancelPaused, isPreviewFrozenAtPause } from './isITSPreviewComplete';
import { type ItsActionSource, type ItsLogSnapshot, logItsPreviewEnded } from './itsLobbyLog';
import {
    type HeldRemoteOrder,
    applyMissingSelectLabelsToCast,
    buildFinalizedSequentialTargetingOrder,
    finalizePlaneSnapshot,
    isPurePassOrder,
} from './itsOrderBuilders';
import type { InteractiveTargetingSession } from './InteractiveTargetingSession';
import type { ItsCommitMode, ItsCommitPlane } from './itsCommitPlane';

/**
 * Restore engine to `mark` state, wait for the rewind crossfade (when the UI defers it),
 * then apply held remote orders. Held-order / replay resume stays gated until presentation ends.
 */
export async function itsRestoreToMark(
    its: InteractiveTargetingSession,
    session: BattleSession,
    opts?: { applyHeldRemoteOrders?: boolean; reason?: SequentialTargetingRewindReason },
): Promise<void> {
    if (!its.mark) return;
    const diagFromEngineTick = session.getEngineTick();
    // Capture-frame signal for the DOM rewind overlay (must fire before engine teardown).
    // A rewind that goes back zero frames (selection on the first frame, e.g. Punch / Swing Bat) has
    // nothing to present: skip the overlay and "Rewinding" banner and proceed as if it completed.
    const markTick = its.mark.gameTick;
    const zeroFrameRewind = typeof markTick === 'number' && markTick === diagFromEngineTick;
    const presentationDone = zeroFrameRewind
        ? Promise.resolve()
        : session.emitSequentialTargetingRewind(opts?.reason ?? 'rollback');
    // Discard preview timeline if one is active (use owned previewRunId, not session's current timeline).
    if (its.previewRunId !== null) {
        const timeline = session.getTimeline();
        if (timeline.kind === 'preview') {
            session.discardPreview(its.previewRunId);
        }
    }
    // Always restore from mark (unconditional).
    // Clone again so GameEngine.fromJSON / applySerializedUnitState cannot alias or mutate
    // nested mark fields (activeAbilities, aiContext) for the next replay.
    session.restoreFromInMemorySnapshot(structuredClone(its.mark));
    its.diagRestoreSeq++;
    its.diagLastRestore = {
        seq: its.diagRestoreSeq,
        fromEngineTick: diagFromEngineTick,
        toEngineTick: session.getEngineTick(),
        markTick: typeof its.mark.gameTick === 'number' ? its.mark.gameTick : null,
        markBatchAtTick: its.mark.waitingForOrders?.atTick ?? null,
        atMs: Date.now(),
    };
    session.postBattleSyncLobbyLog('diag: ITS restoreToMark', {
        its: its.getDiagState(),
        opts: opts ?? null,
        engineWaitingForOrdersAtTick: session.getEngine()?.waitingForOrders?.atTick ?? null,
        enginePendingOrderCount: session.getEngine()?.pendingOrders.length ?? null,
    });
    // Hold ticks under the fading overlay even if the mark was not order-paused.
    const engine = session.getEngine();
    if (engine) {
        engine.isPaused = true;
    }
    await presentationDone;
    const applyHeld = opts?.applyHeldRemoteOrders !== false;
    if (applyHeld) {
        const rows = [...its.heldRemoteOrders.values()];
        its.heldRemoteOrders.clear();
        session.applyHeldRemoteOrders(rows);
    }
    // Re-bind the saved callback (was set to null; restoreFromInMemorySnapshot re-binds
    // via bindEngineCallbacks → setOnParallelBatchResolved, so nothing to do here).
}

export async function itsCommitImpl(
    its: InteractiveTargetingSession,
    session: BattleSession,
    actionSource?: ItsActionSource,
): Promise<void> {
    if (!its._abilityId || !its._unitId || !its.mark || !its.originalOrder) return;

    // --- Phase 1: validate everything BEFORE touching engine or session state ---

    const abilityId = its._abilityId;
    const unitId = its._unitId;
    const markSnapshot = its.mark;
    const baseOrder = its.originalOrder;

    // atTick must be present in the mark snapshot.
    const markAtTick = markSnapshot.waitingForOrders?.atTick;
    if (markAtTick == null) return;

    // Ability def must exist (guard against a hot-reload removing it mid-preview).
    const ability = getAbility(abilityId);
    if (!ability) return;

    // Caster must be alive in the mark snapshot's unit list.
    const casterInSnapshot = markSnapshot.units.some(
        (u) => (u as { id?: unknown }).id === unitId,
    );
    if (!casterInSnapshot) return;

    const refresh = session.refreshRemoteOrdersBeforeInteractiveTargetingAction();
    // Rollback now stays rollback: the refresh can only add held remote rows. Rollback is then certain,
    // so the rewind (and its crossfade) runs while the refresh is in flight. Commit inputs are read
    // first, while the preview engine is still live.
    const modeBeforeRefresh: ItsCommitMode = its.getCommitMode(session);
    const rollbackCertain = modeBeforeRefresh === 'rollback';
    const preRestoreInputs = rollbackCertain ? captureCommitInputs(its, session) : null;
    if (rollbackCertain) {
        // Start the restore after a microtask: commit can run inside an engine tick (terminal-outcome
        // auto-commit), and the engine must not be replaced while that tick is still running.
        const restore = Promise.resolve().then(() =>
            itsRestoreToMark(its, session, { applyHeldRemoteOrders: false, reason: 'turn_committed' }),
        );
        await Promise.all([refresh, restore]);
    } else {
        await refresh;
    }

    // Host may advance one batch while non-host preview freezes on gameTick+1 (lobby 8AF2AB).
    let atTick = markAtTick;
    const heartbeatBatch = session.getHeartbeatOrderBatchAtTick();
    if (
        heartbeatBatch != null
        && heartbeatBatch !== markAtTick
        && !session.isOrderBatchTickSubmittable(markAtTick)
        && session.isOrderBatchTickSubmittable(heartbeatBatch)
    ) {
        atTick = heartbeatBatch;
    }

    const batchSubmittable = session.isOrderBatchTickSubmittable(atTick);
    const expectedToAct = session.isLocalPlayerExpectedToAct();

    // Mark batch may be stale if the host advanced during preview (lobby F6E500).
    if (!batchSubmittable || !expectedToAct) {
        const logSnapshot = preRestoreInputs?.logSnapshot ?? its._captureLogSnapshot(session);
        const heldForAbort = takeHeldRemoteOrders(its);
        if (!rollbackCertain) {
            await itsRestoreToMark(its, session, { applyHeldRemoteOrders: false });
            heldForAbort.push(...takeHeldRemoteOrders(its));
        }
        session.applyHeldRemoteOrders(heldForAbort);
        its._clearActive(session);
        session.emitOrderSubmitFailed(unitId, abilityId);
        logItsPreviewEnded(session, logSnapshot, 'rejected', 'stale_batch', {
            atTick,
            batchSubmittable,
            expectedToAct,
            actionSource: actionSource ?? null,
        });
        return;
    }

    const inputs = preRestoreInputs ?? captureCommitInputs(its, session);
    const heldRows = takeHeldRemoteOrders(its);

    // Always finalized: a conditional-cancel pause reached during preview is its own later
    // batch, so the follow-up never shares the mark batch (lobby E27AE2).
    const realOrder = buildFinalizedSequentialTargetingOrder(
        inputs.selectLabels,
        inputs.collected,
        baseOrder,
        inputs.movementByLabel,
        inputs.positionalTargetsOverride,
        { missingSelectLabels: inputs.missingSelectLabels },
    );

    // Re-check after the refresh (it may have added held rows); any change of mode falls back to rollback.
    const mode: ItsCommitMode = rollbackCertain ? 'rollback' : its.getCommitMode(session);
    const keptMode = mode === modeBeforeRefresh ? mode : 'rollback';

    if (keptMode === 'plane' && its.commitPlane != null) {
        await itsCommitAtPlane(its, session, {
            plane: its.commitPlane,
            realOrder,
            atTick,
            markAtTick,
            unitId,
            abilityId,
            inputs,
            heldRows,
            actionSource,
        });
        return;
    }

    if (keptMode === 'in_place') {
        registerHeldPurePassDedupeKeys(session, heldRows);
        await itsCommitInPlace(its, session, {
            realOrder,
            atTick,
            unitId,
            abilityId,
            logSnapshot: inputs.logSnapshot,
            actionSource,
        });
        return;
    }

    // --- Phase 2 (rollback): restore, wait for crossfade, clear, release, submit ---

    if (!rollbackCertain) {
        await itsRestoreToMark(its, session, { applyHeldRemoteOrders: false, reason: 'turn_committed' });
        heldRows.push(...takeHeldRemoteOrders(its));
    }
    its._clearActive(session);

    const engine = session.getEngine();
    if (!engine) return;

    // Drop any stale pending row for this unit at the batch tick before submitting.
    engine.pendingOrders = engine.pendingOrders.filter(
        (o) => !(o.gameTick === atTick && o.order.unitId === unitId),
    );

    session.applyHeldRemoteOrders(heldRows);

    // BattleNet.submitOrder applies the order locally (optimistic / host apply-first) before its
    // first await, so the turn is settled here. Server confirmation finishes in the background:
    // the commit (and the turn spinner) does not wait for the POST or the host's merge. The in-place
    // commit behaves the same way for the host: it does not wait for the POST either.
    const submitted = session.submitCommittedTargetingOrder(realOrder, atTick);
    void submitted.then(
        (landed) => reportRollbackSubmit(session, landed, { unitId, abilityId, atTick, actionSource }, inputs.logSnapshot),
        (err: unknown) => {
            console.error('[ITS] rollback commit submit failed', err);
            reportRollbackSubmit(session, false, { unitId, abilityId, atTick, actionSource }, inputs.logSnapshot);
        },
    );
}

/** Phase 3 (background): report whether the rollback commit's order actually landed. */
function reportRollbackSubmit(
    session: BattleSession,
    landed: boolean,
    ctx: { unitId: string; abilityId: string; atTick: number; actionSource?: ItsActionSource },
    logSnapshot: ItsLogSnapshot,
): void {
    const { unitId, abilityId, atTick, actionSource } = ctx;
    if (!landed) {
        session.emitOrderSubmitFailed(unitId, abilityId);
        logItsPreviewEnded(session, logSnapshot, 'rejected', 'submit_failed', {
            atTick,
            commitMode: 'rollback',
            actionSource: actionSource ?? null,
        });
        return;
    }
    session.getInteractionManager()?.clearNonconfirmedOrder();
    logItsPreviewEnded(session, logSnapshot, 'submitted', 'rollback', {
        atTick,
        commitMode: 'rollback',
        actionSource: actionSource ?? null,
    });
}

interface ItsCommitInputs {
    collected: InteractiveTargetingSession['collectedTargets'];
    selectLabels: string[];
    missingSelectLabels: string[];
    movementByLabel: InteractiveTargetingSession['collectedMovementByLabel'] | undefined;
    positionalTargetsOverride: InteractiveTargetingSession['_orderPositionalTargets'] | undefined;
    logSnapshot: ItsLogSnapshot;
}

/** Everything the finalized order needs from the preview. Read before any rollback restore. */
function captureCommitInputs(its: InteractiveTargetingSession, session: BattleSession): ItsCommitInputs {
    const collected = { ...its.collectedTargets };
    const selectLabels = [...its._selectLabels];
    // The preview cast ended early (interrupt / fizzle / death) or froze at a pause before reaching every
    // pick: commit that timeline, listing the picks it never reached.
    const engine = session.getEngine();
    const missingSelectLabels =
        engine != null && (its.getPreviewCastEndedEarly(engine) != null || isPreviewFrozenAtPause(engine))
            ? selectLabels.filter((label) => !(label in collected))
            : [];
    return {
        collected,
        selectLabels,
        missingSelectLabels,
        movementByLabel: Object.keys(its.collectedMovementByLabel).length > 0
            ? { ...its.collectedMovementByLabel }
            : undefined,
        positionalTargetsOverride:
            selectLabels.length === 1 && its._orderPositionalTargets.length > 0
                ? [...its._orderPositionalTargets]
                : undefined,
        logSnapshot: its._captureLogSnapshot(session),
    };
}

/** Removes and returns the remote orders held during the preview. */
function takeHeldRemoteOrders(its: InteractiveTargetingSession): HeldRemoteOrder[] {
    const rows = [...its.heldRemoteOrders.values()];
    its.heldRemoteOrders.clear();
    return rows;
}

async function itsCommitInPlace(
    its: InteractiveTargetingSession,
    session: BattleSession,
    ctx: {
        realOrder: BattleOrder;
        atTick: number;
        unitId: string;
        abilityId: string;
        logSnapshot: ItsLogSnapshot;
        actionSource?: ItsActionSource;
    },
): Promise<void> {
    const { realOrder, atTick, unitId, abilityId, logSnapshot, actionSource } = ctx;

    // Mint the commit token before persisting the order. This token gates the POST during preview,
    // signifying "this order IS the promotion's order".
    const commitToken = its.previewRunId !== null ? session.mintCommitToken?.(its.previewRunId) : null;
    const engineBeforePersist = session.getEngine();
    const tickBeforePersist = engineBeforePersist?.gameTick ?? null;
    const pausedBeforePersist = engineBeforePersist?.isPaused ?? null;
    // Host: synchronous enqueue, so this does not wait for the POST. The checkpoint the promotion below flushes
    // is enqueued behind the order row, which keeps the causal send order.
    const persist = await session.persistInPlaceCommittedTargetingOrder(realOrder, atTick, commitToken);
    if (!persist.queued) {
        session.emitOrderSubmitFailed(unitId, abilityId);
        logItsPreviewEnded(session, logSnapshot, 'rejected', 'persist_failed', {
            atTick,
            commitMode: 'in_place',
            actionSource: actionSource ?? null,
        });
        return;
    }

    // Report the save in the background. A rejected row is already handled by BattleNet (soft-align / resync),
    // so no emitOrderSubmitFailed here.
    void persist.landed.then(
        (landed) => {
            if (landed) return;
            logItsPreviewEnded(session, logSnapshot, 'rejected', 'persist_failed', {
                atTick,
                commitMode: 'in_place',
                actionSource: actionSource ?? null,
                background: true,
            });
        },
        (err: unknown) => {
            console.error('[ITS] in-place commit persist failed', err);
        },
    );

    const engine = session.getEngine();
    if (!engine) return;

    // The kept cast carries the picks it has not reached yet, exactly as the committed order would start it.
    const keptCast = engine.getUnit(unitId)?.activeAbilities.find((a) => a.abilityId === abilityId);
    if (keptCast) applyMissingSelectLabelsToCast(keptCast, realOrder.missingSelectLabels);

    const tickAfterPersist = engine.gameTick;
    const pausedAfterPersist = engine.isPaused;
    // Keep a pause the preview stopped on: a conditional-cancel decision (Entombed / Combo), or a real
    // parallel pause a non-host preview froze at (`waitingForOrders` already formed, merge and co-op
    // cancels included). Both are canonical pause planes, so the kept timeline waits there for orders.
    const preserveConditionalCancelPause = isPreviewCastConditionalCancelPaused(engine);
    const preservePause = preserveConditionalCancelPause || engine.waitingForOrders != null;

    // Promote preview timeline to canonical (order already persisted by caller).
    if (its.previewRunId !== null) {
        const timeline = session.getTimeline();
        if (timeline.kind === 'preview') {
            session.promotePreview(its.previewRunId);
        }
    }

    engine.waitingForTargetInput = null;
    if (!preservePause) {
        engine.isPaused = false;
    }

    its._clearActive(session);

    if (preservePause) {
        // Keep the preview's own pause plane (gameTick + 1). Promotion flushes the preview
        // checkpoint, so the host tail is already past the mark batch (lobby E27AE2).
        session.emitWaitingForOrdersIfPaused();
    } else {
        // Playahead dropped the parallel pause formed on the stop tick; a canonical replay commits
        // it at the end of that tick, so form it here rather than one tick late on resume.
        const formed = engine.commitDroppedItsPreviewPauseForStopTick();
        // Record why the dropped stop-tick pause was or was not formed (P0.16 diagnostics, plan 0003).
        session.postBattleSyncLobbyLog('diag: ITS in-place dropped-pause commit', {
            formed,
            ...engine.getLastDroppedPauseCommitDiag(),
            tickBeforePersist,
            tickAfterPersist,
            pausedBeforePersist,
            pausedAfterPersist,
            waitingForOrdersAtTick: engine.waitingForOrders?.atTick ?? null,
            atTick,
        }, engine.gameTick);
    }

    session.reemitSuppressedTerminalOutcome(engine);

    // Turn is confirmed for this batch — do not leave the ability as a nonconfirmed
    // UI order (right-click would re-submit it on the next pause plane).
    session.getInteractionManager()?.clearNonconfirmedOrder();

    logItsPreviewEnded(session, logSnapshot, 'submitted', 'in_place', {
        atTick,
        commitMode: 'in_place',
        actionSource: actionSource ?? null,
    });
}

/**
 * Plane commit: the preview dropped a pause (the commit plane) and played past it. Nothing before the plane can
 * differ from a canonical run of the finalized order, so rewind only to the plane: patch its snapshot with the
 * finalized order and every pick, persist the order at the mark batch without re-applying it, then restore the
 * plane and form its pause as canon would. Held remote rows wait at the plane's batch tick and apply after that.
 */
async function itsCommitAtPlane(
    its: InteractiveTargetingSession,
    session: BattleSession,
    ctx: {
        plane: ItsCommitPlane;
        realOrder: BattleOrder;
        atTick: number;
        markAtTick: number;
        unitId: string;
        abilityId: string;
        inputs: ItsCommitInputs;
        heldRows: HeldRemoteOrder[];
        actionSource?: ItsActionSource;
    },
): Promise<void> {
    const { plane, realOrder, atTick, markAtTick, unitId, abilityId, inputs, heldRows, actionSource } = ctx;
    const logSnapshot = inputs.logSnapshot;
    const markTick = typeof its.mark?.gameTick === 'number' ? its.mark.gameTick : null;
    const planeTick = plane.gameTick;
    const planeBatchTick = planeTick + 1;

    // The plane's snapshot gets the finalized order (row at the mark batch) and every pick, including picks
    // collected after the plane. Waiters / tick stay as captured.
    const patchedPlane: ItsCommitPlane = {
        ...plane,
        snapshot: finalizePlaneSnapshot(plane.snapshot, {
            unitId,
            abilityId,
            markAtTick,
            realOrder,
            collected: inputs.collected,
            movementByLabel: inputs.movementByLabel,
            positionalTargets: inputs.positionalTargetsOverride,
        }),
    };

    // Capture-frame signal for the rewind overlay, before the engine is replaced. A zero-frame rewind
    // (the preview stopped on the plane tick) has nothing to present.
    const previewEngine = session.getEngine();
    const fromTick = previewEngine?.gameTick ?? null;
    const pausedBefore = previewEngine?.isPaused ?? null;
    const presentationDone = fromTick === planeTick
        ? Promise.resolve()
        : session.emitSequentialTargetingRewind('turn_committed');
    // Hold preview ticks under the overlay: the plane snapshot replaces this timeline.
    if (previewEngine) previewEngine.isPaused = true;

    const commitToken = its.previewRunId !== null ? session.mintCommitToken?.(its.previewRunId) : null;
    const persist = await session.persistInPlaceCommittedTargetingOrder(realOrder, atTick, commitToken);
    if (!persist.queued) {
        await presentationDone;
        // Leave the preview as it was (the player can retry); keep the held rows for that retry.
        if (previewEngine && session.getEngine() === previewEngine && pausedBefore != null) {
            previewEngine.isPaused = pausedBefore;
        }
        for (const row of heldRows) its.heldRemoteOrders.set(row.order.unitId, row);
        session.emitOrderSubmitFailed(unitId, abilityId);
        logItsPreviewEnded(session, logSnapshot, 'rejected', 'persist_failed', {
            atTick,
            commitMode: 'plane',
            planeTick,
            markTick,
            actionSource: actionSource ?? null,
        });
        return;
    }

    // A rejected row is handled by BattleNet (soft-align / resync), so no emitOrderSubmitFailed here.
    void persist.landed.then(
        (landed) => {
            if (landed) return;
            logItsPreviewEnded(session, logSnapshot, 'rejected', 'persist_failed', {
                atTick,
                commitMode: 'plane',
                planeTick,
                markTick,
                actionSource: actionSource ?? null,
                background: true,
            });
        },
        (err: unknown) => {
            console.error('[ITS] plane commit persist failed', err);
        },
    );

    await presentationDone;

    // Restore the plane, make the timeline canonical and form the pause there. Returns false for a stale
    // runId (timeline already left the preview) or when no pause formed.
    const runId = its.previewRunId;
    const formed = runId !== null ? session.promotePreviewAtPlane(runId, patchedPlane) : false;

    // Held rows only after promotion: the formed pause replaces the one fromJSON inferred on restore.
    // Rows that arrived during the overlay are taken too; any before the plane batch are left for redelivery.
    const lateRows = takeHeldRemoteOrders(its);
    const rows = [...heldRows, ...lateRows];
    const applyRows = rows.filter((r) => r.atTick >= planeBatchTick);
    const skippedRowTicks = rows.filter((r) => r.atTick < planeBatchTick).map((r) => r.atTick);
    session.applyHeldRemoteOrders(applyRows);

    const engine = session.getEngine();
    session.postBattleSyncLobbyLog('diag: ITS plane commit', {
        formed,
        isHost: session.isHost(),
        planeTick,
        markTick,
        atTick,
        fromTick,
        waitingForOrdersAtTick: engine?.waitingForOrders?.atTick ?? null,
        waiters: engine?.waitingForOrders?.waiters ?? null,
        heldRowsApplied: applyRows.length,
        skippedRowTicks,
    }, engine?.gameTick);

    if (engine) {
        engine.waitingForTargetInput = null;
        session.reemitSuppressedTerminalOutcome(engine);
    }

    // Turn is confirmed for this batch: do not leave the ability as a nonconfirmed UI order.
    session.getInteractionManager()?.clearNonconfirmedOrder();
    its._clearActive(session);

    logItsPreviewEnded(session, logSnapshot, 'submitted', 'plane', {
        atTick,
        commitMode: 'plane',
        planeTick,
        markTick,
        formed,
        actionSource: actionSource ?? null,
    });
}

/** Register dedupe keys for held pure-pass rows without re-queueing (assumed wait already ran). */
function registerHeldPurePassDedupeKeys(session: BattleSession, heldRows: HeldRemoteOrder[]): void {
    const keys: string[] = [];
    for (const { order, key } of heldRows) {
        if (!isPurePassOrder(order)) continue;
        if (key != null) keys.push(key);
    }
    if (keys.length > 0) {
        session.seedRemoteOrderDedupeKeys(keys);
    }
}
