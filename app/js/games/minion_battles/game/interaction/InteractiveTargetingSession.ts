/**
 * InteractiveTargetingSession — manages the local-preview engine run for
 * abilities that use SelectTargetDef (e.g. Double Punch).
 *
 * Flow:
 *   1. begin()      — snapshot engine state, choose rollback vs in-place mode, queue a
 *                     preview order with targetsByLabel: {}, start the engine. Rollback mode
 *                     also suppresses onParallelBatchResolved; in-place relies on flag guards.
 *   2. resolveTarget() — called by UI when the player clicks a target; unpauses engine.
 *   3. reset()      — refresh remote orders, restore to mark, discard collected targets.
 *   4. replay()     — refresh remote orders, restore to mark, re-queue order with all collected targets pre-filled.
 *   5. commit()     — refresh remote orders; rollback: restore to mark, apply held remote orders, submit via BattleNet;
 *                     in-place (solo host): keep preview state, persist order without re-apply.
 */

import type { PathCell } from '../../terrain/pathCell';
import { getAbility } from '../../abilities/AbilityRegistry';
import { getSelectTargetDefsFromTimings } from '../../abilities/targeting';
import type { BattleOrder, OrderAtTick, ResolvedTarget, SerializedGameState } from '../types';
import { nextChainImmediateLabel } from './selectTargetLookahead';
import type { BattleSession, SequentialTargetingRewindReason } from '../BattleSession';
import type { GameEngine } from '../GameEngine';
import type { KnockbackSource } from '../units/unitTypes';
import {
    type ItsActionSource,
    type ItsCancelReason,
    type ItsLogSnapshot,
    captureItsLogSnapshot,
    logItsButtonClick,
    logItsFinalMoveResolved,
    logItsMovementReinput,
    logItsPreviewCancelled,
    logItsResetPausePlane,
    logItsTargetAdded,
} from './itsLobbyLog';
import {
    type HeldRemoteOrder,
    type MovementReInput,
    applyCollectedMovementToCast,
    applyCollectedPickToCast,
    buildPositionalTargetsFromLabels,
    buildTargetsByLabelFromPositional,
} from './itsOrderBuilders';
import { itsBegin, itsBeginResume, itsReplay } from './itsBegin';
import type { ItsCommitMode, ItsCommitPlane, ItsCommitPlaneCandidate } from './itsCommitPlane';
import { itsCommitImpl, itsRestoreToMark } from './itsCommit';
import { FINAL_MOVE_LABEL, isAtFinalMovePause } from './finalMovePause';
import { isFrameZeroPausePlane, propagateFrameZeroMovement } from './frameZeroMovement';
import { isPauseForFinalMoveActive } from '../../featureFlags';

export {
    type MovementReInput,
    type HeldRemoteOrder,
    isPurePassOrder,
    buildPositionalTargetsFromLabels,
    buildFinalizedSequentialTargetingOrder,
    applyCollectedPickToCast,
    applyCollectedMovementToCast,
    finalizePlaneSnapshot,
} from './itsOrderBuilders';

export class InteractiveTargetingSession {
    _isActive = false;
    mark: SerializedGameState | null = null;
    _abilityId: string | null = null;
    _unitId: string | null = null;
    /** The original full order that triggered the preview (carries movePath etc.). */
    originalOrder: BattleOrder | null = null;
    /** Targets collected so far, keyed by SelectTargetDef label. */
    readonly collectedTargets: Record<string, ResolvedTarget> = {};
    /** Movement re-inputs collected via resolveMovement(), keyed by SelectTargetDef label. */
    collectedMovementByLabel: Record<string, MovementReInput> = {};
    /**
     * Waypoints behind each label's right-click move (`resolveItsRightClickMove`), so a shift-click appends to
     * it. UI-only; read only while that label still has an entry in `collectedMovementByLabel`.
     */
    movementWaypointsByLabel: Record<string, PathCell[]> = {};
    /**
     * True once this run answered its final-move pause (`finalMovePause.ts`): Move was pressed. Survives Replay
     * (the replayed run does not ask again); cleared at begin / Undo / `_clearActive`. A move queued there lives in
     * `collectedMovementByLabel[FINAL_MOVE_LABEL]`.
     */
    _finalMoveResolved = false;
    /** Full positional targets array (lock-ons + aim pixel) supplied by UI on resolveTarget; empty for non-melee abilities. */
    _orderPositionalTargets: ResolvedTarget[] = [];
    /**
     * Combo pause planes (`${unitId}:${atTick}`) whose follow-up preview already started, by auto-continue
     * or by a card click. Lives here, not on the PlayerInteractionManager: an ITS rewind rebuilds the
     * manager (`BattleSession.startEngine`) while this session persists, so Undo / swap back to the same
     * plane must not restart the follow-up preview.
     */
    private readonly _comboFollowUpStartedPlanes = new Set<string>();

    /** True once a follow-up preview has started on this combo pause plane. */
    hasComboFollowUpStarted(planeKey: string): boolean {
        return this._comboFollowUpStartedPlanes.has(planeKey);
    }

    /** Record that a follow-up preview started on this combo pause plane (auto-continue fires at most once per plane). */
    noteComboFollowUpStarted(planeKey: string): void {
        this._comboFollowUpStartedPlanes.add(planeKey);
    }

    /** Remote orders that arrived while preview is active; held until preview ends. */
    heldRemoteOrders: Map<string, HeldRemoteOrder> = new Map();
    /** The label currently waiting for player input (set externally by UI). */
    _currentLabel: string | null = null;
    /** SelectTargetDef labels frozen at begin() — used for all-collected checks and commit mapping. */
    _selectLabels: readonly string[] = [];
    /** False until the preview order is queued (deferred for t=0 first-select abilities). */
    _previewOrderQueued = false;
    /**
     * True when this run started at a missing-pick pause ({@link beginResume}). The preview "order" is then
     * an `updateTargets` order filling picks on the paused cast, not a cast of its own.
     */
    _resumeMode = false;
    /** `startTime` of the paused cast a resume run continues (null outside resume mode). */
    _resumeCastStartTime: number | null = null;
    /**
     * True when this preview began on a conditional-cancel (Combo / Entombed) pause for its caster, i.e. it
     * is a follow-up preview (auto-continued or clicked). Set at {@link itsBegin}, cleared in `_clearActive`.
     * Pass during such a preview rewinds and continues the paused cast (see `isAtFollowUpPreview`).
     */
    _beganAtFollowUpPause = false;
    /** Other batch waiters that received an assumed wait at begin() (not already confirmed). */
    assumedWaitUnitIds: Set<string> = new Set();
    /**
     * True when another player's orders could invalidate the preview timeline (assumed wait at
     * begin/replay, or a dropped parallel pause involving another player during playahead; a freeze at a
     * real pause does not count). Forces rollback unless a commit plane was captured.
     */
    assumedRemoteWaitDuringPreview = false;
    /**
     * `previewRunId` of the run whose playahead (a dropped pause involving another player) set
     * {@link assumedRemoteWaitDuringPreview}. When the flag is set and this does not match the current run, the
     * flag came from an assumed wait at begin / Replay (or a stale run), which always rolls back to the mark.
     */
    _playaheadUncertaintyRunId: number | null = null;
    /**
     * Earliest dropped parallel pause of this preview (the plane a commit can rewind to instead of the mark).
     * Null until the first candidate is kept; cleared at begin / Replay / `_clearActive`.
     */
    commitPlane: ItsCommitPlane | null = null;
    /** True when a dropped pause (missing-pick) left no clean plane snapshot, so commit rolls back to the mark. */
    commitPlaneUnavailable = false;
    /** True while a commit is running (guards re-entry from concurrent commit triggers). */
    _commitInFlight = false;
    /** The runId of the current preview (set when entering preview, cleared when exiting). Owned by this ITS. */
    previewRunId: number | null = null;
    /** Diagnostics (lobbies 965D4F / 5F8964): monotonically increasing ITS run + restore counters. */
    diagBeginSeq = 0;
    diagRestoreSeq = 0;
    diagLastRestore: {
        seq: number;
        fromEngineTick: number;
        toEngineTick: number;
        markTick: number | null;
        markBatchAtTick: number | null;
        atMs: number;
    } | null = null;

    /**
     * Compact ITS state attached to order / snapshot / persist lobby-log lines so a server write
     * can be correlated with the preview run (and any rollback) that was in progress.
     */
    getDiagState(): Record<string, unknown> {
        const markTick = this.mark != null && typeof this.mark.gameTick === 'number' ? this.mark.gameTick : null;
        const last = this.diagLastRestore;
        return {
            active: this._isActive,
            beginSeq: this.diagBeginSeq,
            restoreSeq: this.diagRestoreSeq,
            abilityId: this._abilityId,
            unitId: this._unitId,
            markTick,
            markBatchAtTick: this.mark?.waitingForOrders?.atTick ?? null,
            previewOrderQueued: this._previewOrderQueued,
            assumedRemoteWait: this.assumedRemoteWaitDuringPreview,
            commitPlaneTick: this.commitPlane?.gameTick ?? null,
            commitPlaneUnavailable: this.commitPlaneUnavailable,
            heldRemoteCount: this.heldRemoteOrders.size,
            commitInFlight: this._commitInFlight,
            lastRestore:
                last == null
                    ? null
                    : {
                          seq: last.seq,
                          fromEngineTick: last.fromEngineTick,
                          toEngineTick: last.toEngineTick,
                          markTick: last.markTick,
                          markBatchAtTick: last.markBatchAtTick,
                          msAgo: Date.now() - last.atMs,
                      },
        };
    }

    // -------------------------------------------------------------------------
    // Public state
    // -------------------------------------------------------------------------

    get isActive(): boolean {
        return this._isActive;
    }

    /**
     * True while {@link commit} is running (validating, awaiting the network, applying). Cleared
     * in a `finally`, so it drops on every success, rejection, failure and early return.
     */
    get isCommitInFlight(): boolean {
        return this._commitInFlight;
    }

    get currentLabel(): string | null {
        return this._currentLabel;
    }

    get abilityId(): string | null {
        return this._abilityId;
    }

    get unitId(): string | null {
        return this._unitId;
    }

    /** True while the run started at a missing-pick pause ({@link beginResume}). */
    get isResumeMode(): boolean {
        return this._isActive && this._resumeMode;
    }

    /** Engine tick captured in the mark snapshot when preview began; null when preview inactive. */
    get savedLocalTick(): number | null {
        if (!this._isActive || this.mark == null) return null;
        const tick = this.mark.gameTick;
        return typeof tick === 'number' && !Number.isNaN(tick) ? tick : null;
    }

    /** Ordered SelectTargetDef labels captured when the preview started. */
    get selectLabels(): readonly string[] {
        return this._selectLabels;
    }

    /** True when every frozen label has a collected target. */
    allTargetsCollected(): boolean {
        return this._selectLabels.length > 0
            && this._selectLabels.every((label) => label in this.collectedTargets);
    }

    /**
     * Describes how the preview cast ended early (interrupt, fizzle or caster death), or null when
     * it has not (or ITS is inactive / the preview order is not queued yet). An ended-early preview
     * is NOT rewound (lobby 0AD6EA / 3B8D37): it plays forward to the ended-early stop point
     * ({@link getEndedEarlyPreviewStop}), then the player can Undo or commit that timeline. Picks the
     * cast never reached are committed as `missingSelectLabels`.
     *
     * Reads `engine.sequentialTargetingPreviewCast.endedEarly` (recorded from the `cast_ended_early`
     * event), or a dead caster.
     */
    getPreviewCastEndedEarly(engine: GameEngine): {
        reason: 'interrupted' | 'fizzled' | 'preempted' | 'caster_died';
        atTick: number | null;
        source?: KnockbackSource;
    } | null {
        if (!this._isActive || !this._previewOrderQueued) return null;
        const cast = engine.sequentialTargetingPreviewCast;
        if (cast == null) return null;
        const endedEarly = cast.endedEarly;
        if (endedEarly != null) {
            return {
                reason: endedEarly.reason,
                atTick: endedEarly.atTick,
                ...(endedEarly.source != null ? { source: endedEarly.source } : {}),
            };
        }
        const caster = engine.getUnit(cast.unitId);
        if (!caster?.isAlive()) {
            return { reason: 'caster_died', atTick: null };
        }
        return null;
    }

    /** Whether a preview cast order has been queued for this ITS run. */
    get previewOrderQueued(): boolean {
        return this._previewOrderQueued;
    }

    /**
     * True when playahead assumed another waiter's order (or noted multiplayer uncertainty).
     * Affects in-place vs rollback commit.
     */
    get hasAssumedRemoteWaitDuringPreview(): boolean {
        return this.assumedRemoteWaitDuringPreview;
    }

    /**
     * True when a commit now could not keep this preview's timeline, so a Combo / Entombed follow-up
     * must not chain on it: Done / Auto End commit throw 1 only, and the follow-up comes on the real
     * pause after that commit. The session-free part of {@link getCommitMode}'s "not in_place" rules:
     * - an assumed pass, or another player's dropped pause (`assumedRemoteWaitDuringPreview`);
     * - a held remote row;
     * - a commit plane, i.e. a skipped pause before this window: the real timeline stops there first
     *   (even one with only local waiters, which leaves the flag unset);
     * - a missing-pick drop (`commitPlaneUnavailable`).
     * A non-host freeze at a real pause sets none of these, so a combo there chains in place.
     */
    shouldForceItsCommitAtComboWindow(): boolean {
        return this._isActive && (
            this.assumedRemoteWaitDuringPreview
            || this.heldRemoteOrders.size > 0
            || this.commitPlane != null
            || this.commitPlaneUnavailable
        );
    }

    /**
     * Marks that playahead crossed a multiplayer order boundary (another player's action could
     * change the canonical path). Wired from {@link GameEngine}'s ITS parallel-pause callback.
     * @returns true when the flag was newly set (first uncertainty this preview).
     */
    noteMultiplayerUncertaintyDuringPreview(): boolean {
        if (!this._isActive || this.assumedRemoteWaitDuringPreview) {
            return false;
        }
        this.assumedRemoteWaitDuringPreview = true;
        this._playaheadUncertaintyRunId = this.previewRunId;
        return true;
    }

    /**
     * True when the uncertainty flag (if set) came from this run's playahead, not from an assumed wait at
     * begin / Replay. Begin records its assumed waits in {@link assumedWaitUnitIds}; Replay sets the flag
     * directly, so a flag without this run's playahead tag is treated as an assumed wait.
     */
    private _hasAssumedWaitAtMark(): boolean {
        if (this.assumedWaitUnitIds.size > 0) return true;
        if (!this.assumedRemoteWaitDuringPreview) return false;
        return this.previewRunId == null || this._playaheadUncertaintyRunId !== this.previewRunId;
    }

    setCurrentLabel(label: string | null): void {
        this._currentLabel = label;
    }

    // -------------------------------------------------------------------------
    // Core operations
    // -------------------------------------------------------------------------

    /**
     * Start an interactive targeting preview for the given ability.
     *
     * - Snapshots engine state (the mark).
     * - Replaces `onParallelBatchResolved` with null and auto-queues assumed waits for other
     *   batch waiters that are not already confirmed (commit-time logic decides in-place vs rollback).
     * - Queues a preview order with `targetsByLabel: {}` (interactive sentinel).
     *   When the first select is deferred (elapsed 0 or windup lunge), the order is held
     *   until that target is collected so beginActiveCast sees positional targets.
     * - `tryResumeParallel` is triggered automatically by applyOrder.
     */
    begin(order: BattleOrder, session: BattleSession): boolean {
        return itsBegin(this, order, session);
    }

    /**
     * Resume mode: start a preview at a missing-pick pause (the way a Combo follow-up preview starts at a
     * conditional-cancel pause). The unit's running cast has `awaitingPickLabel`; the cursor appears for that
     * pick immediately (no ticks run first). The first pick queues a preview `updateTargets` order for the
     * batch tick; later missing picks are collected through the normal local lookahead while the rest of the
     * cast plays ahead. Done sends one `updateTargets` order. Undo ({@link reset}) returns to the pause.
     * Pass is not handled here: the UI resets and submits `wait` (fizzle).
     *
     * @returns false when the preconditions fail (no waiter / no awaiting cast / stale batch / not our turn).
     */
    beginResume(unitId: string, session: BattleSession): boolean {
        return itsBeginResume(this, unitId, session);
    }

    /** Final-move fields for `engine.sequentialTargetingPreviewCast` at begin / resume / Replay. */
    previewCastFinalMoveFields(): { pauseForFinalMove?: true; finalMoveResolved?: true } {
        return {
            ...(isPauseForFinalMoveActive() ? { pauseForFinalMove: true as const } : {}),
            ...(this._finalMoveResolved ? { finalMoveResolved: true as const } : {}),
        };
    }

    /** True while the preview is paused at its final-move pause (Pass reads "Move"). */
    isAtFinalMovePause(engine: GameEngine | null | undefined): boolean {
        return this._isActive && isAtFinalMovePause(engine);
    }

    /**
     * Answer the final-move pause (the Move button / Space): keep any move right-clicked there
     * (`resolveMovement(FINAL_MOVE_LABEL, ...)`) and let the preview play on. No-op elsewhere.
     */
    resolveFinalMove(session: BattleSession): void {
        const engine = session.getEngine();
        if (!engine || !this.isAtFinalMovePause(engine)) return;
        this._finalMoveResolved = true;
        if (engine.sequentialTargetingPreviewCast) engine.sequentialTargetingPreviewCast.finalMoveResolved = true;
        engine.waitingForTargetInput = null;
        engine.isPaused = false;
        logItsFinalMoveResolved(session, this, this.collectedMovementByLabel[FINAL_MOVE_LABEL] != null);
    }

    private _buildPreviewOrder(): BattleOrder {
        const movementByLabel = Object.keys(this.collectedMovementByLabel).length > 0
            ? { ...this.collectedMovementByLabel }
            : undefined;
        const useMeleeOverride =
            this._selectLabels.length === 1 && this._orderPositionalTargets.length > 0;
        const targets = useMeleeOverride
            ? this._orderPositionalTargets
            : buildPositionalTargetsFromLabels(this._selectLabels, this.collectedTargets);
        return {
            ...this.originalOrder!,
            targets,
            targetsByLabel: buildTargetsByLabelFromPositional(
                this._selectLabels,
                this.collectedTargets,
                targets,
            ),
            endTurn: true,
            ...(movementByLabel ? { movementByLabel } : {}),
            // Resume mode: an empty list clears the cast's remaining missing labels, so later picks use the
            // local lookahead (`targetsByLabel` is defined once this update applies).
            ...(this._resumeMode ? { missingSelectLabels: [] } : {}),
        };
    }

    private _queuePreviewOrder(session: BattleSession): void {
        const engine = session.getEngine();
        if (!engine || !this.originalOrder) return;
        engine.state.orderMgr.applyOrder(this._buildPreviewOrder());
        this._previewOrderQueued = true;
    }

    /**
     * Called by the UI when the player selects a target for `label`.
     * Stores the target, injects it into the live engine's active ability (or queues the
     * deferred preview order for t=0 first-select abilities), and unpauses the engine.
     *
     * @param orderPositionalTargets Full positional array for `order.targets` (e.g. lock-ons + aim
     *   pixel from `buildMeleeSelectOrderTargets`). When provided, replaces the label-derived array
     *   in the preview order, replay, and commit. Omit for non-melee abilities.
     */
    resolveTarget(label: string, target: ResolvedTarget, session: BattleSession, orderPositionalTargets?: ResolvedTarget[]): void {
        if (!this._isActive || !this._unitId || !this._abilityId) return;
        const engine = session.getEngine();
        if (!engine) return;

        this.collectedTargets[label] = target;
        if (orderPositionalTargets != null) {
            this._orderPositionalTargets = orderPositionalTargets;
        }

        const ability = getAbility(this._abilityId);
        const caster = engine.getUnit(this._unitId);
        if (ability && caster) {
            ability.onPreviewSelectCollected?.(engine, caster, label, target);
        }

        if (!this._previewOrderQueued) {
            const defs = ability && caster ? getSelectTargetDefsFromTimings(ability, caster, engine) : [];
            const nextLabel = nextChainImmediateLabel(defs, this.collectedTargets);
            if (nextLabel) {
                engine.signalWaitingForTarget(nextLabel, this._unitId, this._abilityId);
                this._currentLabel = nextLabel;
                logItsTargetAdded(session, this, label, target, this.allTargetsCollected());
                return;
            }
            this._queuePreviewOrder(session);
        } else if (caster) {
                const active = caster.activeAbilities.find((a) => a.abilityId === this._abilityId);
                if (active) {
                    applyCollectedPickToCast(active, label, target, this._orderPositionalTargets);
                }
        }

        engine.waitingForTargetInput = null;
        engine.isPaused = false;

        logItsTargetAdded(
            session,
            this,
            label,
            target,
            this.allTargetsCollected(),
        );
    }

    /**
     * Called by the UI when the player right-clicks to re-plan movement while paused for `label`.
     *
     * Only valid while `engine.waitingForTargetInput` is set (i.e. the preview is paused).
     * Stores the movement in `collectedMovementByLabel` (for commit/replay) and on the live
     * cast's `active.movementByLabel` when the cast has already started.
     *
     * Non-lunge: applied when the select interval fires.
     * Lunge: held through windup/strike and applied (repathed) when cooldown begins.
     *
     * Always updates `unit.movement` for the ghost path preview — including deferred
     * pre-cast pauses where no active ability exists yet.
     */
    resolveMovement(label: string, payload: MovementReInput, session: BattleSession): void {
        if (!this._isActive || !this._unitId) return;
        const engine = session.getEngine();
        if (!engine || !engine.waitingForTargetInput) return;

        // Store for commit/replay.
        this.collectedMovementByLabel[label] = { ...payload };

        const caster = engine.getUnit(this._unitId);
        if (!caster) return;
        const active = caster.activeAbilities.find((a) => a.abilityId === this._abilityId);
        if (active) {
            applyCollectedMovementToCast(active, label, payload);
        }

        // Ghost path for PreviewRenderer (deferred lunge pauses have no active cast yet).
        if (payload.movePath.length > 0) {
            // Batch tick at a deferred pre-cast pause (see OrderManager.getOrderEffectTick), else the current tick.
            caster.setMovement(
                payload.movePath,
                payload.moveTargetUnitId,
                engine.state.orderMgr.getOrderEffectTick(),
                payload.moveTargetPixel,
            );
            // Frame-0 pause: the walk also belongs to the turn, so a zero-frame rewind keeps it.
            if (this.originalOrder && this.mark && isFrameZeroPausePlane({
                isActive: this._isActive,
                isResumeMode: this._resumeMode,
                previewOrderQueued: this._previewOrderQueued,
                savedLocalTick: this.savedLocalTick,
                gameTick: engine.gameTick,
                waitingForTarget: engine.waitingForTargetInput != null,
            })) {
                propagateFrameZeroMovement({
                    originalOrder: this.originalOrder,
                    mark: this.mark,
                    unitId: this._unitId,
                    payload,
                    liveMovement: caster.movement,
                    liveWalkIntent: caster.walkIntent,
                });
            }
        }

        logItsMovementReinput(
            session,
            this,
            label,
            payload.movePath.length,
            payload.moveTargetPixel != null,
        );
    }

    /**
     * Hold a remote order that arrived while the preview is active.
     * Only the latest order per unitId is kept (replaces earlier ones).
     * `key` is the dedupe key computed by the caller; stored so release can register it
     * in `appliedRemoteOrderKeys` to prevent re-delivery.
     */
    holdRemoteOrder(atTick: number, order: BattleOrder, key: string | null): void {
        this.heldRemoteOrders.set(order.unitId, { atTick, order, key });
    }

    /** Pending remote rows held during preview (for UI order-status indicators). */
    getHeldRemoteOrderRows(): OrderAtTick[] {
        return [...this.heldRemoteOrders.values()].map(({ atTick, order }) => ({
            gameTick: atTick,
            order,
        }));
    }

    /**
     * Saved mark-batch pause plane + merged pending orders for timeline player indicators
     * while local ITS playahead is active.
     */
    getMarkOrderContextForUi(): {
        waitingForOrders: SerializedGameState['waitingForOrders'];
        pendingOrders: OrderAtTick[];
    } {
        const mark = this.mark;
        if (!mark) {
            return { waitingForOrders: null, pendingOrders: [] };
        }
        const markOrders = mark.orders ?? [];
        const held = this.getHeldRemoteOrderRows();
        const byUnitId = new Map<string, OrderAtTick>();
        for (const row of markOrders) {
            byUnitId.set(row.order.unitId, row);
        }
        for (const row of held) {
            byUnitId.set(row.order.unitId, row);
        }
        return {
            waitingForOrders: mark.waitingForOrders ?? null,
            pendingOrders: [...byUnitId.values()],
        };
    }

    /**
     * Read-only commit-time predicate (same rules for host and non-host):
     * - `rollback` (restore the mark): assumed wait at begin / Replay, a dropped missing-pick pause came first
     *   (no plane), a held remote row at a tick other than the plane's batch tick (`plane.gameTick + 1`), another
     *   player's pause dropped with no plane captured, or no persistence path.
     * - `plane` (restore the commit plane): a plane was captured and the preview played past its tick, or held
     *   remote rows wait at the plane's batch tick.
     * - `in_place` (keep the preview timeline): no plane, or the plane is on the stop tick (the in-place commit
     *   forms that dropped pause itself).
     */
    getCommitMode(session: BattleSession): ItsCommitMode {
        if (!this.mark || !this._unitId) return 'rollback';
        if (!this.mark.waitingForOrders) return 'rollback';
        if (!session.isInPlaceCommitPersistenceAvailable()) return 'rollback';
        if (this._hasAssumedWaitAtMark()) return 'rollback';
        if (this.commitPlaneUnavailable) return 'rollback';

        const plane = this.commitPlane;
        const planeBatchTick = plane != null ? plane.gameTick + 1 : null;
        for (const row of this.heldRemoteOrders.values()) {
            if (planeBatchTick == null || row.atTick !== planeBatchTick) return 'rollback';
        }

        if (plane != null) {
            const engineTick = session.getEngine()?.gameTick;
            if (engineTick == null || engineTick < plane.gameTick) return 'rollback';
            if (engineTick > plane.gameTick || this.heldRemoteOrders.size > 0) return 'plane';
            return 'in_place';
        }

        // Another player's pause was dropped but no plane snapshot was kept: the kept timeline is unsafe.
        if (this.assumedRemoteWaitDuringPreview) return 'rollback';
        return 'in_place';
    }

    /** `getCommitMode(session) === 'in_place'` (Continue label, auto-commit, combo window). */
    wouldCommitInPlace(session: BattleSession): boolean {
        return this.getCommitMode(session) === 'in_place';
    }

    /**
     * Abort the preview, restore engine to the mark state, and apply held remote orders.
     */
    async reset(
        session: BattleSession,
        actionSource: ItsActionSource = 'ui_reset',
        cancelReason: ItsCancelReason = 'user_reset',
        rewindReason?: SequentialTargetingRewindReason,
    ): Promise<void> {
        if (!this._isActive) return;
        logItsButtonClick(session, this, actionSource);
        logItsResetPausePlane(session, this, 'before_restore', actionSource);
        const logSnapshot = this._captureLogSnapshot(session);
        await session.refreshRemoteOrdersBeforeInteractiveTargetingAction();
        await this._restoreToMark(session, rewindReason ? { reason: rewindReason } : undefined);
        logItsResetPausePlane(session, this, 'after_restore', actionSource);
        Object.keys(this.collectedTargets).forEach((k) => delete this.collectedTargets[k]);
        this.collectedMovementByLabel = {};
        this._finalMoveResolved = false;
        this._orderPositionalTargets = [];
        this._clearActive(session);
        logItsPreviewCancelled(session, logSnapshot, cancelReason);
    }

    /**
     * Abort the session without restoring engine state. Used when the engine is about to
     * be replaced externally (e.g. loadFromSnapshot during resync) — the preview is
     * already invalid, so there is nothing to restore.
     */
    abort(session: BattleSession, cancelReason: ItsCancelReason = 'resync_load_from_snapshot'): void {
        if (!this._isActive) return;
        const logSnapshot = this._captureLogSnapshot(session);
        Object.keys(this.collectedTargets).forEach((k) => delete this.collectedTargets[k]);
        this.collectedMovementByLabel = {};
        this._orderPositionalTargets = [];
        this.heldRemoteOrders.clear();
        // Discard preview timeline before clearing active (engine about to be replaced).
        if (this.previewRunId !== null) {
            const timeline = session.getTimeline?.();
            if (timeline?.kind === 'preview') {
                session.discardPreview(this.previewRunId);
            }
        }
        this._clearActive(session);
        logItsPreviewCancelled(session, logSnapshot, cancelReason);
    }

    /**
     * Ends an active preview when victory/defeat latches during playahead.
     * Keeps the live engine state — does not restore the mark snapshot.
     * This exits the preview timeline without restoring, leaving the engine at its live tick.
     */
    endPreviewForTerminalOutcome(session: BattleSession): void {
        if (!this._isActive) return;
        const logSnapshot = this._captureLogSnapshot(session);
        this.heldRemoteOrders.clear();
        // Promote preview timeline to canonical without restoring mark (engine stays live at the tick where victory/defeat latched).
        if (this.previewRunId !== null) {
            const timeline = session.getTimeline?.();
            if (timeline?.kind === 'preview') {
                // Promote flushes the buffer so the terminal outcome on the live tick is recorded.
                session.promotePreview(this.previewRunId);
            }
        }
        this._clearActive(session);
        logItsPreviewCancelled(session, logSnapshot, 'terminal_outcome_teardown');
    }

    /**
     * Restore to mark and re-queue the ability order with all targets collected so far
     * pre-filled in `targetsByLabel`, so the engine runs without pausing again.
     */
    async replay(session: BattleSession, actionSource: ItsActionSource = 'ui_replay'): Promise<void> {
        return itsReplay(this, session, actionSource);
    }

    /**
     * Rollback: restore to mark, apply held remote orders, submit via BattleNet (re-applies locally).
     * Neither mode waits for the host's POST: the host enqueues the save and settles the turn at once.
     * In-place: keep preview engine state, persist the finalized order without re-applying it,
     * clear preview flags, unpause, and re-emit any terminal outcome suppressed during preview.
     *
     * Re-entrant calls while a commit is in flight (a guest awaits its POST) are dropped (terminal-outcome
     * auto-commit can race the UI's AUTO_END_TURN poll).
     */
    async commit(session: BattleSession, actionSource?: ItsActionSource): Promise<void> {
        if (this._commitInFlight) return;
        if (actionSource != null) {
            logItsButtonClick(session, this, actionSource);
        }
        this._commitInFlight = true;
        try {
            await this._commitImpl(session, actionSource);
        } finally {
            this._commitInFlight = false;
        }
    }

    async _commitImpl(session: BattleSession, actionSource?: ItsActionSource): Promise<void> {
        return itsCommitImpl(this, session, actionSource);
    }

    // -------------------------------------------------------------------------
    // Internal helpers
    // -------------------------------------------------------------------------

    /**
     * Restore engine to `mark` state, wait for the rewind crossfade (when the UI defers it),
     * then apply held remote orders. Held-order / replay resume stays gated until presentation ends.
     */
    async _restoreToMark(
        session: BattleSession,
        opts?: Parameters<typeof itsRestoreToMark>[2],
    ): Promise<void> {
        return itsRestoreToMark(this, session, opts);
    }

    _captureLogSnapshot(session: BattleSession): ItsLogSnapshot {
        return captureItsLogSnapshot(this, session, this.mark?.waitingForOrders?.atTick);
    }

    /**
     * Offer a dropped pause as the commit plane. Keeps the first one only; the snapshot is taken lazily
     * (only when kept). No-op when inactive, unavailable or a plane already exists.
     */
    offerCommitPlane(candidate: ItsCommitPlaneCandidate): boolean {
        if (!this._isActive || this.commitPlaneUnavailable || this.commitPlane != null) return false;
        this.commitPlane = {
            gameTick: candidate.gameTick,
            snapshot: candidate.takeSnapshot(),
            waiters: candidate.waiters,
            naturalCompletionUnitIds: candidate.naturalCompletionUnitIds,
        };
        return true;
    }

    /** A dropped pause with no clean snapshot (missing-pick) came first: commit rolls back to the mark. No-op once a plane exists. */
    markCommitPlaneUnavailable(): void {
        if (!this._isActive || this.commitPlane != null) return;
        this.commitPlaneUnavailable = true;
    }

    _clearActive(session?: BattleSession): void {
        // Enforce invariant: timeline must be canonical when clearing active (no preview should be orphaned).
        // This is a safety check that must pass if all exit paths properly call promote/discard.
        // If previewRunId is set, it means an exit path failed to call promote/discard; use the session's
        // current timeline.runId as a fallback (the safety net, not the owned runId).
        if (session && this.previewRunId !== null) {
            const timeline = session.getTimeline?.();
            if (timeline?.kind === 'preview') {
                // Force to canonical to ensure we don't strand a preview timeline.
                // Use timeline.runId (not previewRunId) since we're a safety net cleaning up after an error.
                session.discardPreview(timeline.runId);
                session.postBattleSyncLobbyLog('diag: ITS _clearActive forced preview timeline to canonical (safety net)', {
                    previewRunId: this.previewRunId,
                    timelineRunId: timeline.runId,
                });
            }
        }
        this._isActive = false;
        this._abilityId = null;
        this._unitId = null;
        this._currentLabel = null;
        this._selectLabels = [];
        this.mark = null;
        this.originalOrder = null;
        this._previewOrderQueued = false;
        this._resumeMode = false;
        this._resumeCastStartTime = null;
        this._beganAtFollowUpPause = false;
        this._finalMoveResolved = false;
        this.previewRunId = null;
        this.assumedWaitUnitIds = new Set();
        this.assumedRemoteWaitDuringPreview = false;
        this._playaheadUncertaintyRunId = null;
        this.commitPlane = null;
        this.commitPlaneUnavailable = false;
    }
}
