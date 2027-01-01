/**
 * OrderManager — owns pending orders and waiting-for-orders state.
 * Handles order scheduling, application, and parallel-batch readiness checks.
 */

import { getCastElapsed } from '../time/actorClock';
import type { EngineContext } from '../EngineContext';
import type {
    BattleOrder,
    BattleOrderSpecialAction,
    OrderAtTick,
    WaitingForOrders,
    OrderWaiter,
    ResolvedTarget,
} from '../types';
import type { Unit } from '../units/Unit';
import { isInCutscene } from '../units/unitTag';
import { getAbility } from '../../abilities/AbilityRegistry';
import { getSelectTargetDefsFromTimings } from '../../abilities/targeting';
import { refundAbilityCost } from '../../abilities/Ability';
import { unitAbilityHasTag } from '../../abilities/abilityUses';
import { resolveWaitOrderWindow } from '../../abilities/WaitAbility';
import { canPreempt } from '../units/castPriority';
import { preemptUnitAbilities } from '../units/unitAbilityLifecycle';
import { canUseAbilityNow } from '../../abilities/abilityUses';
import { ResourceId } from '../../resources/resourceIds';
import { applyReactionClaim } from '../reactions/claimRule';
import {
    ADMIN_ORDER_UNIT_PREFIX,
    adminCommandOf,
    buildAdminCommandOrder,
    type AdminCommandPayload,
} from '../admin/adminCommandTypes';

/** Applies one admin command payload to the engine (`game/admin/applyAdminCommand.ts`). Wired by `GameEngine`. */
export type AdminCommandApplier = (payload: AdminCommandPayload) => void;

/** How many applied admin command ids an engine remembers (runtime only; only recent commands matter). */
const APPLIED_ADMIN_COMMAND_IDS_LIMIT = 256;

/** Pending-order comparator: tick, then unitId, then abilityId (stable merge of same-tick orders). */
function comparePendingOrders(a: OrderAtTick, b: OrderAtTick): number {
    if (a.gameTick !== b.gameTick) return a.gameTick - b.gameTick;
    const ua = a.order.unitId;
    const ub = b.order.unitId;
    if (ua !== ub) return ua < ub ? -1 : ua > ub ? 1 : 0;
    const aa = a.order.abilityId;
    const ab = b.order.abilityId;
    return aa < ab ? -1 : aa > ab ? 1 : 0;
}

function specialActionKey(special: BattleOrderSpecialAction | undefined): string {
    if (!special) return '';
    return `${special.abilityId}:${JSON.stringify(special.targets)}`;
}

export class OrderManager {
    pendingOrders: OrderAtTick[] = [];
    waitingForOrders: WaitingForOrders | null = null;
    /**
     * Recorded Reaction claims whose pause plane has not formed on this engine yet (a client replaying behind the
     * host). Drained when the plane commits ({@link drainReactionClaimsForPlane}). Runtime only, like
     * `pendingOrders`: a checkpoint load skips rows at or before its tick and refetches the rest from the stream.
     */
    pendingReactionClaims: { atTick: number; planeId: string; unitId: string }[] = [];
    /**
     * `planeId|unitId` of every recorded claim this engine applied. Runtime only. Lets the network layer tell
     * "my claim was applied, the plane then closed" from "I played ahead and missed it" (Step 16).
     */
    private readonly appliedReactionClaimKeys = new Set<string>();

    hasAppliedReactionClaim(planeId: string, unitId: string): boolean {
        return this.appliedReactionClaimKeys.has(`${planeId}|${unitId}`);
    }

    private applyAndRecordReactionClaim(planeId: string, unitId: string): void {
        if (applyReactionClaim(this.ctx, planeId, unitId)) {
            this.appliedReactionClaimKeys.add(`${planeId}|${unitId}`);
            // Keep the set small: only recent planes matter.
            if (this.appliedReactionClaimKeys.size > 64) {
                const [oldest] = this.appliedReactionClaimKeys;
                if (oldest !== undefined) this.appliedReactionClaimKeys.delete(oldest);
            }
        }
    }

    /**
     * Ids of admin commands this engine applied (`game/admin/applyAdminCommand.ts`). Runtime only and bounded,
     * like {@link appliedReactionClaimKeys}: a checkpoint already holds the effects of the commands before it.
     * Lets the network layer tell "the row landed" from "still waiting" ({@link hasAdminCommand}).
     */
    private readonly appliedAdminCommandIds = new Set<string>();

    private ctx: EngineContext;
    private onAfterOrderQueued: () => void;
    private applyAdmin: AdminCommandApplier;

    /**
     * @param onAfterOrderQueued Called by applyOrder after queuing, if a parallel pause is active.
     *   Wired to GameEngine.tryResumeParallel by the engine.
     * @param applyAdmin Applies an admin command row due now (see {@link queueOrder}). Wired to
     *   `GameEngine.applyAdminCommandPayload` by the engine ({@link setAdminCommandApplier}); defaults to a no-op.
     */
    constructor(ctx: EngineContext, onAfterOrderQueued: () => void, applyAdmin: AdminCommandApplier = () => {}) {
        this.ctx = ctx;
        this.onAfterOrderQueued = onAfterOrderQueued;
        this.applyAdmin = applyAdmin;
    }

    /** Install the admin command hook (the engine builds its `OrderManager` before it can hand itself over). */
    setAdminCommandApplier(applyAdmin: AdminCommandApplier): void {
        this.applyAdmin = applyAdmin;
    }

    /** True when the admin command's row is queued in `pendingOrders` or was applied on this engine. */
    hasAdminCommand(commandId: string): boolean {
        if (this.appliedAdminCommandIds.has(commandId)) return true;
        const rowUnitId = ADMIN_ORDER_UNIT_PREFIX + commandId;
        return this.pendingOrders.some((o) => o.order.unitId === rowUnitId && adminCommandOf(o.order) !== null);
    }

    /** Remember that an admin command was applied (called by `applyAdminCommand`, valid or not). */
    recordAppliedAdminCommand(commandId: string): void {
        this.appliedAdminCommandIds.add(commandId);
        // Keep the set small: only recent commands matter.
        if (this.appliedAdminCommandIds.size > APPLIED_ADMIN_COMMAND_IDS_LIMIT) {
            const [oldest] = this.appliedAdminCommandIds;
            if (oldest !== undefined) this.appliedAdminCommandIds.delete(oldest);
        }
    }

    /**
     * Admin command rows (Design D2 of `docs/plans/admin-join-in-progress.md`). Never clamped: a row for a tick
     * this engine already passed is dropped (the network layer resyncs a client that played ahead). A row for the
     * current tick applies now, like an ordinary order; a later one waits in `pendingOrders` and
     * `GameEngine.tickApplyScheduledOrders` applies it before the unit orders of its tick. A repeat delivery of a
     * queued or applied command is a no-op. The stored row is the normalized one, so a checkpoint carries it as is.
     */
    private queueAdminCommand(atTick: number, payload: AdminCommandPayload): void {
        if (this.hasAdminCommand(payload.commandId)) return;
        if (atTick < this.ctx.gameTick) {
            console.warn(
                `[OrderManager] dropped admin command ${payload.commandId} (${payload.command.kind}) for past tick ${atTick} (now ${this.ctx.gameTick})`,
            );
            return;
        }
        if (atTick === this.ctx.gameTick) {
            this.applyAdmin(payload);
            return;
        }
        this.pendingOrders.push({ gameTick: atTick, order: buildAdminCommandOrder(payload) });
        this.pendingOrders.sort(comparePendingOrders);
    }

    /**
     * Returns true if `unitId` has a queued order (including nonconfirmed drafts) scheduled at or after `earliestTickInclusive`.
     * Includes nonconfirmed drafts — do NOT use to decide whether a waiter has answered a batch.
     * Use {@link hasConfirmedOrderForUnit} for pause decisions instead.
     * Omit the second arg to detect any order at the current simulation tick onward.
     */
    hasAnyPendingOrderForUnit(unitId: string, earliestTickInclusive = this.ctx.gameTick): boolean {
        return this.pendingOrders.some((o) => o.gameTick >= earliestTickInclusive && o.order.unitId === unitId);
    }

    /** Returns the pending order for `unitId` at or after `atTick`, or null if none. */
    getPendingOrderForUnit(unitId: string, atTick: number): BattleOrder | null {
        return this.pendingOrders.find((o) => o.gameTick >= atTick && o.order.unitId === unitId)?.order ?? null;
    }

    /**
     * Returns true if `unitId` has a confirmed (endTurn: true) pending order at or after `atTick`.
     * Same semantics as {@link hasPendingEndTurnOrderForUnit}; used by pause/waiter decisions.
     */
    hasConfirmedOrderForUnit(unitId: string, atTick: number): boolean {
        const order = this.getPendingOrderForUnit(unitId, atTick);
        return order !== null && order.endTurn === true;
    }

    /**
     * Returns true if `unitId` has a confirmed (endTurn: true) pending order at or after `atTick`.
     * Used by tryResumeParallel to decide when all waiters are ready.
     * @deprecated Use {@link hasConfirmedOrderForUnit} instead.
     */
    hasPendingEndTurnOrderForUnit(unitId: string, atTick: number): boolean {
        return this.hasConfirmedOrderForUnit(unitId, atTick);
    }

    /**
     * Whether this engine should pause for orders for the given unit.
     * Returns false when an order is already pending (engine will apply it naturally).
     *
     * Remaining movement path does NOT suppress the pause: once the unit can act
     * (no active ability / wait lockout), the next parallel order plane forms even
     * mid-walk so the player can queue another order. Wait+move stays gated by
     * {@link Unit.canAct} via wait lockout until the wait ends.
     */
    shouldPauseForOrders(unit: Unit): boolean {
        if (!unit.isPlayerControlled() || !unit.canAct() || !unit.isAlive()) return false;
        // A frozen unit (tempo 0) cannot act, so it never owes an order (see game/time/AGENTS.md).
        if (unit.localFrozen) return false;
        // Units only freeze on the tick after a stop starts, so a scene has to be asked itself: a pause formed on
        // its first tick would hold its lines until somebody gave an order.
        if (this.ctx.timeManager?.isSceneActive) return false;
        // A held unit's order pauses wait for whoever holds them (the Active Frame Time Lock holds its casters
        // until it releases them with one pause of its own).
        if (this.ctx.isUnitOrderPauseHeld?.(unit.id)) return false;
        // A unit in a cutscene is not under player control, so the battle plays on without it.
        if (isInCutscene(unit)) return false;
        // Use "any" semantics: if something is queued (even a draft), don't pause again.
        return !this.hasAnyPendingOrderForUnit(unit.id);
    }

    /** All player units that owe orders in the current parallel slice (deterministic order). */
    collectParallelWaiters(): OrderWaiter[] {
        const out: OrderWaiter[] = [];
        for (const unit of this.ctx.units) {
            if (!unit.active) continue;
            if (this.shouldPauseForOrders(unit)) {
                out.push({ unitId: unit.id, ownerId: unit.ownerId });
            }
        }
        out.sort((a, b) =>
            a.ownerId !== b.ownerId ? a.ownerId.localeCompare(b.ownerId) : a.unitId.localeCompare(b.unitId),
        );
        return out;
    }

    /** Next local player's unit in this batch that still needs a confirmed (endTurn: true) order (UI / previews). */
    getActiveOrderWaiterForPlayer(playerId: string): OrderWaiter | null {
        const w = this.waitingForOrders;
        if (!w) return null;
        for (const waiter of w.waiters) {
            if (waiter.ownerId !== playerId) continue;
            if (!this.hasPendingEndTurnOrderForUnit(waiter.unitId, w.atTick)) {
                return waiter;
            }
        }
        return null;
    }

    /**
     * The tick an order given right now takes effect: the waiting batch's tick while paused for orders
     * (`applyOrder` queues there), else the current tick. Stamp player input with this, not `gameTick`:
     * while paused the engine sits on the tick before the batch, so a walk stamped `gameTick` reads as
     * older than a cast ordered in the same pause (`walkIntent.issuedTick` vs `castTick`).
     */
    getOrderEffectTick(): number {
        return this.waitingForOrders?.atTick ?? this.ctx.gameTick;
    }

    applyOrder(order: BattleOrder): void {
        let atTick = this.ctx.gameTick;
        if (this.waitingForOrders) {
            const batch = this.waitingForOrders;
            const allowed = batch.waiters.some((x) => x.unitId === order.unitId);
            if (!allowed) {
                // TODO [rollback]: Support transactional batch apply—snapshot pre-batch, validate all orders, rollback state if any reject; or buffer commits until atomic apply.
                return;
            }
        }
        // Missing-pick pause: accept only the decisions it allows. Checked before any state is touched
        // below (replacing a draft cancels a cast). Validation only; the order is applied in applyOrderLogic.
        const missingPickUnit = this.ctx.getUnit(order.unitId);
        if (missingPickUnit && !this.isMissingPickOrderAcceptable(missingPickUnit, order)) {
            return;
        }
        // Reaction decision first, so it also covers the in-place confirm branches below.
        if (missingPickUnit && !this.resolveReactionIfNeeded(missingPickUnit, order)) {
            return;
        }
        if (this.waitingForOrders) {
            const batch = this.waitingForOrders;

            const existing = this.getPendingOrderForUnit(order.unitId, batch.atTick);
            if (existing) {
                if (existing.endTurn === true) {
                    // Already confirmed — cannot replace.
                    // TODO [rollback]: Support transactional batch apply—snapshot pre-batch, validate all orders, rollback state if any reject; or buffer commits until atomic apply.
                    return;
                }

                // An updateTargets order carries picks, so it always replaces a draft instead of merging flags.
                if (existing.abilityId === order.abilityId && order.endTurn === true && !order.updateTargets) {
                    // Same ability, just confirming turn end — mutate the flag in place, skip cancel/re-exec.
                    // Preserve specialAction from the existing entry (confirm payloads often omit it).
                    const entry = this.pendingOrders.find(
                        (o) => o.gameTick >= batch.atTick && o.order.unitId === order.unitId,
                    );
                    if (entry) {
                        entry.order = {
                            ...entry.order,
                            endTurn: true,
                            ...(order.specialAction !== undefined
                                ? { specialAction: order.specialAction }
                                : {}),
                            ...(order.movePath !== undefined ? { movePath: order.movePath } : {}),
                            ...(order.moveTargetPixel !== undefined
                                ? { moveTargetPixel: order.moveTargetPixel }
                                : {}),
                        };
                    }
                    this.onAfterOrderQueued();
                    return;
                }

                if (existing.abilityId === order.abilityId && !order.endTurn && !order.updateTargets) {
                    // Same primary, still nonconfirmed — update move / special in place without
                    // re-executing the primary ability.
                    const entry = this.pendingOrders.find(
                        (o) => o.gameTick >= batch.atTick && o.order.unitId === order.unitId,
                    );
                    if (entry) {
                        const prevSpecialKey = specialActionKey(entry.order.specialAction);
                        const nextSpecial =
                            order.specialAction !== undefined
                                ? order.specialAction
                                : entry.order.specialAction;
                        // Explicit clear: caller passes specialAction: undefined via a sentinel?
                        // Use nullish — only overwrite when the field is present on the incoming order.
                        const specialChanged =
                            order.specialAction !== undefined
                            && specialActionKey(order.specialAction) !== prevSpecialKey;
                        const clearedSpecial =
                            'specialAction' in order
                            && order.specialAction === undefined
                            && entry.order.specialAction !== undefined;

                        entry.order = {
                            ...entry.order,
                            movePath: order.movePath !== undefined ? order.movePath : entry.order.movePath,
                            moveTargetPixel:
                                order.moveTargetPixel !== undefined
                                    ? order.moveTargetPixel
                                    : entry.order.moveTargetPixel,
                            moveTargetUnitId:
                                order.moveTargetUnitId !== undefined
                                    ? order.moveTargetUnitId
                                    : entry.order.moveTargetUnitId,
                            ...('specialAction' in order
                                ? { specialAction: order.specialAction }
                                : {}),
                        };

                        if (specialChanged && nextSpecial) {
                            this.applySpecialActionOnly(order.unitId, nextSpecial);
                        }
                        // clearedSpecial: prior special already applied as a side effect; no undo.
                        void clearedSpecial;
                    }
                    return;
                }

                // Replacing a nonconfirmed order with a new one — cancel the previously-set ability first.
                // Keep specialAction from existing if the replacement omits it (primary swap).
                if (!('specialAction' in order) && existing.specialAction) {
                    order = { ...order, specialAction: existing.specialAction };
                }
                const unit = this.ctx.getUnit(order.unitId);
                if (unit) {
                    if (existing.updateTargets) {
                        // A draft updateTargets order is not a cast: the running cast must survive its replacement.
                    } else if (existing.abilityId !== 'wait') {
                        this.ctx.cancelActiveAbility(unit.id, existing.abilityId);
                    } else {
                        unit.waitMinEndTime = null;
                        unit.waitMaxEndTime = null;
                        unit.waitAbilityMode = null;
                    }
                }
                // Fall through — queueOrder will deduplicate by removing the old entry.
            }

            atTick = batch.atTick;
        }
        const orderingUnit = this.ctx.getUnit(order.unitId);
        if (orderingUnit && !this.resolveConditionalCancelIfNeeded(orderingUnit, order)) {
            return;
        }

        this.queueOrder(atTick, order);

        if (this.waitingForOrders) {
            this.onAfterOrderQueued();
        }
    }

    /**
     * Resolves a mid-ability conditional cancel choice while the parallel pause batch is still active.
     * Returns false when the order is rejected (invalid ability tag).
     */
    private applyConditionalCancelDecision(
        order: BattleOrder,
        unit: Unit,
        pausedAbility: NonNullable<Unit['activeAbilities'][number]>,
    ): boolean {
        if (!unit.isAlive()) return false;

        if (order.abilityId === 'wait') {
            pausedAbility.conditionalCancelPaused = false;
            pausedAbility.conditionalCancelTagFilter = undefined;
            pausedAbility.conditionalCancelFollowUp = undefined;
            return true;
        }

        const tagFilter = pausedAbility.conditionalCancelTagFilter;
        if (tagFilter && tagFilter.length > 0) {
            for (const tag of tagFilter) {
                if (!unitAbilityHasTag(unit, order.abilityId, tag)) return false;
            }
        }

        const cancelledAbilityId = pausedAbility.abilityId;
        const cancelledAbility = getAbility(cancelledAbilityId);
        if (cancelledAbility) {
            const elapsed = Math.max(0, getCastElapsed(unit, pausedAbility, this.ctx));
            refundAbilityCost(unit, cancelledAbility, elapsed, pausedAbility);
        }
        this.ctx.cancelActiveAbility(unit.id, cancelledAbilityId);
        unit.pendingComboCount = (pausedAbility.comboCount ?? 1) + 1;
        unit.pendingComboChainIds = [...(pausedAbility.comboChainIds ?? []), cancelledAbilityId];
        unit.clearAbilityNote();
        return true;
    }

    /**
     * Reaction decision (see `game/reactions/reactionFrame.ts`), the sibling of the conditional-cancel decision.
     * Only a confirmed (`endTurn: true`) order decides, so a draft never spends Reflex.
     * - `wait`: free. Clears `reactionPending`; the current cast keeps running.
     * - Any castable ability: spends 1 Reflex, cancels the current cast with the conditional-cancel refund rules,
     *   clears `reactionPending`. The order then queues normally (normal cooldown, normal time).
     * - Not castable, unknown, or no Reflex: rejected, the unit stays pending.
     * Returns false when the order is rejected.
     */
    private resolveReactionIfNeeded(unit: Unit, order: BattleOrder): boolean {
        if (!unit.reactionPending || order.endTurn !== true) return true;
        if (!unit.isAlive()) return false;
        if (order.abilityId === 'wait') {
            unit.reactionPending = undefined;
            return true;
        }
        const ability = getAbility(order.abilityId);
        const reflex = unit.getResource(ResourceId.Reflex);
        if (!ability || !reflex || !canUseAbilityNow(unit, ability) || !reflex.spend(1)) return false;
        for (const active of [...unit.activeAbilities]) {
            const cancelled = getAbility(active.abilityId);
            if (cancelled) refundAbilityCost(unit, cancelled, Math.max(0, getCastElapsed(unit, active, this.ctx)), active);
            this.ctx.cancelActiveAbility(unit.id, active.abilityId);
        }
        unit.clearAbilityNote();
        unit.reactionPending = undefined;
        this.ctx.mixOrderFingerprint(unit.id, `reaction:${order.abilityId}`);
        return true;
    }

    /** Drop every order queued for `unitId` at or after `fromTick` (default: now). Returns how many were dropped. */
    dropPendingOrdersForUnit(unitId: string, fromTick = this.ctx.gameTick): number {
        const before = this.pendingOrders.length;
        this.pendingOrders = this.pendingOrders.filter((o) => !(o.order.unitId === unitId && o.gameTick >= fromTick));
        return before - this.pendingOrders.length;
    }

    /**
     * Apply a claim read from the replayed order stream (`claimOrder.ts`). Plane open and matching: applied now
     * ({@link applyReactionClaim}). Plane not formed yet: held until it commits. Anything else (plane already
     * closed, or another plane id at that tick) is dropped. Idempotent: a claimant who is already a waiter fails
     * `canClaimReaction`, so the host's local apply plus the later replay of its own row is harmless.
     */
    queueReactionClaim(atTick: number, planeId: string, unitId: string): void {
        const plane = this.waitingForOrders;
        if (plane && plane.atTick === atTick) {
            if (plane.planeId === planeId) this.applyAndRecordReactionClaim(planeId, unitId);
            return;
        }
        if (atTick < this.ctx.gameTick) return;
        if (this.pendingReactionClaims.some((c) => c.planeId === planeId && c.unitId === unitId)) return;
        this.pendingReactionClaims.push({ atTick, planeId, unitId });
    }

    /** Called right after a plane commits: apply held claims for it, drop held claims for earlier ticks. */
    drainReactionClaimsForPlane(plane: WaitingForOrders): void {
        if (this.pendingReactionClaims.length === 0) return;
        const held = this.pendingReactionClaims;
        this.pendingReactionClaims = held.filter((c) => c.atTick > plane.atTick);
        for (const c of held) {
            if (c.atTick === plane.atTick && c.planeId === plane.planeId) {
                this.applyAndRecordReactionClaim(c.planeId, c.unitId);
            }
        }
    }

    queueOrder(atTick: number, order: BattleOrder): void {
        // Admin command rows take their own path (never clamped, never a unit's order).
        const adminPayload = order.adminCommand !== undefined ? adminCommandOf(order) : null;
        if (adminPayload) {
            this.queueAdminCommand(atTick, adminPayload);
            return;
        }
        if (typeof order.unitId === 'string' && order.unitId.startsWith(ADMIN_ORDER_UNIT_PREFIX)) {
            // A malformed admin row: every client reads the same row, so every client drops it.
            console.warn(`[OrderManager] dropped malformed admin command row ${order.unitId}`);
            return;
        }
        const effectiveTick = atTick < this.ctx.gameTick ? this.ctx.gameTick : atTick;
        this.pendingOrders = this.pendingOrders.filter(
            (o) => !(o.gameTick === effectiveTick && o.order.unitId === order.unitId),
        );
        const entry: OrderAtTick = { gameTick: effectiveTick, order };
        this.pendingOrders.push(entry);
        this.pendingOrders.sort(comparePendingOrders);

        if (effectiveTick === this.ctx.gameTick) {
            this.applyOrderLogic(order);
        }
    }

    /**
     * When a unit is mid conditional-cancel pause, resolve the player's choice before the order runs.
     * Returns false when the order is rejected (e.g. ineligible ability tag).
     */
    private resolveConditionalCancelIfNeeded(unit: Unit, order: BattleOrder): boolean {
        const pausedAbility = unit.activeAbilities.find((a) => a.conditionalCancelPaused);
        if (!pausedAbility) return true;
        return this.applyConditionalCancelDecision(order, unit, pausedAbility);
    }

    /** The unit's cast that is paused at a missing-pick pause, if any. */
    private findAwaitingPickCast(unit: Unit): Unit['activeAbilities'][number] | undefined {
        return unit.activeAbilities.find((a) => a.awaitingPickLabel !== undefined);
    }

    /**
     * Missing-pick decision rules (the sibling of the conditional-cancel decision):
     * - A unit whose cast has `awaitingPickLabel` accepts only an `updateTargets` order for that cast's ability,
     *   or `wait` (Pass: the cast fizzles). Anything else, including a plain recast, is rejected.
     * - An `updateTargets` order for a unit with no such cast is rejected (stale or misdirected).
     * Pure; reads only serialized cast state.
     */
    private isMissingPickOrderAcceptable(unit: Unit, order: BattleOrder): boolean {
        const awaiting = this.findAwaitingPickCast(unit);
        if (order.updateTargets) {
            return awaiting !== undefined && awaiting.abilityId === order.abilityId;
        }
        if (awaiting === undefined) return true;
        return order.abilityId === 'wait';
    }

    /**
     * Applies an accepted `updateTargets` order to the cast paused at a missing pick: writes the picks into
     * positional `targets` (at each label's select-def position) and `targetsByLabel`, narrows
     * `missingSelectLabels`, and clears `awaitingPickLabel`. No recast, cost or use. Positional `targets` is the
     * saved-data record of the pick (`targetsByLabel` does not survive a snapshot).
     */
    private applyUpdateTargetsOrder(
        unit: Unit,
        active: Unit['activeAbilities'][number],
        order: BattleOrder,
    ): void {
        const ability = getAbility(active.abilityId);
        const selectDefs = ability ? getSelectTargetDefsFromTimings(ability, unit, this.ctx) : [];
        const picks = order.targetsByLabel ?? {};
        const orderTargets = order.targets ?? [];

        const remapped: Record<string, ResolvedTarget> = {};
        if (selectDefs.length === 1 && orderTargets.length > 0) {
            // Single-select melee lock-on: the positional array is the whole pick (see
            // buildFinalizedSequentialTargetingOrder). Shallow copies, like executeAbility.
            active.targets = orderTargets.map((t) => ({ ...t }));
            for (const [label, orderTarget] of Object.entries(picks)) {
                const idx = orderTargets.indexOf(orderTarget);
                remapped[label] = idx >= 0 ? active.targets[idx]! : orderTarget;
            }
            if (Object.keys(remapped).length === 0) {
                const only = selectDefs[0]!.label;
                if (active.awaitingPickLabel === only) remapped[only] = active.targets[0]!;
            }
        } else {
            selectDefs.forEach((def, idx) => {
                const pick = picks[def.label];
                if (pick === undefined) return;
                const copy: ResolvedTarget = { ...pick };
                // Keep positional targets compact: replace an existing slot, otherwise append.
                if (idx < active.targets.length) active.targets[idx] = copy;
                else active.targets.push(copy);
                remapped[def.label] = copy;
            });
            // A label the order picked that is not a known select def still lands in targetsByLabel.
            for (const [label, pick] of Object.entries(picks)) {
                if (remapped[label] === undefined) remapped[label] = pick;
            }
        }
        active.targetsByLabel = { ...(active.targetsByLabel ?? {}), ...remapped };

        if (order.movementByLabel) {
            active.movementByLabel = {
                ...(active.movementByLabel ?? {}),
                ...(JSON.parse(JSON.stringify(order.movementByLabel)) as NonNullable<typeof order.movementByLabel>),
            };
        }

        const stillMissing = (order.missingSelectLabels ?? active.missingSelectLabels ?? []).filter(
            (label) => remapped[label] === undefined,
        );
        if (stillMissing.length > 0) active.missingSelectLabels = stillMissing;
        else delete active.missingSelectLabels;
        delete active.awaitingPickLabel;
    }

    /** Apply a special action without touching movement or the primary cast. */
    applySpecialActionOnly(unitId: string, special: BattleOrderSpecialAction): void {
        const unit = this.ctx.getUnit(unitId);
        if (!unit || !unit.isAlive()) return;
        this.runSpecialAction(unit, special);
    }

    private runSpecialAction(unit: Unit, special: BattleOrderSpecialAction): void {
        const ability = getAbility(special.abilityId);
        if (!ability || ability.actionChannel !== 'special') return;
        if (!ability.applySpecialAction) return;
        this.ctx.mixOrderFingerprint(unit.id, `special:${special.abilityId}`);
        ability.applySpecialAction(unit, special.targets, this.ctx);
    }

    applyOrderLogic(order: BattleOrder): void {
        const unit = this.ctx.getUnit(order.unitId);
        if (!unit || !unit.isAlive()) return;
        // Held order: a frozen unit (tempo 0) cannot act, so the order stays pending and is re-queued for the next
        // tick until the unit thaws (same-unit order of a later tick replaces it as usual). Deterministic: every
        // client sees the same frozen state, and pending orders are already part of checkpoints.
        if (unit.localFrozen) {
            this.queueOrder(this.ctx.gameTick + 1, order);
            return;
        }
        // Cast priority (see units/castPriority.ts): an order carrying `castPriority` starts only when it is
        // strictly greater than the unit's effective priority, and then ends every running cast first. A
        // dropped order has no effect at all (no movement, wait or fingerprint). Orders without
        // `castPriority` skip this entirely. A follow-up order (`followUpOf`) leaves its parent cast out of
        // the check, so it replaces the parent even at equal priority.
        if (order.castPriority !== undefined) {
            if (!canPreempt(unit, order.castPriority, this.ctx.units, this.ctx, order.followUpOf)) return;
            preemptUnitAbilities(unit, this.ctx);
        }
        if (!this.resolveReactionIfNeeded(unit, order)) return;
        if (!this.resolveConditionalCancelIfNeeded(unit, order)) return;

        // Missing-pick decision (see isMissingPickOrderAcceptable). Resolved here, at the top of the batch
        // tick, on every client, so it never depends on which client accepted the order first.
        if (!this.isMissingPickOrderAcceptable(unit, order)) return;
        const awaitingPickCast = this.findAwaitingPickCast(unit);
        if (order.updateTargets) {
            // Fills in picks on the running cast; not a recast, so no cost, use or movement handling.
            if (!awaitingPickCast) return;
            this.ctx.mixOrderFingerprint(order.unitId, `updateTargets:${order.abilityId}`);
            this.applyUpdateTargetsOrder(unit, awaitingPickCast, order);
            return;
        }
        if (awaitingPickCast && !(order.abilityId === 'wait' && order.endTurn === false)) {
            // Pass: the cast keeps running, the select enters with its label still missing and fizzles.
            delete awaitingPickCast.awaitingPickLabel;
        }

        this.ctx.mixOrderFingerprint(order.unitId, order.abilityId);

        unit.waitMinEndTime = null;
        unit.waitMaxEndTime = null;
        unit.waitAbilityMode = null;
        unit.movementPaused = false;

        if (order.movePath !== undefined && order.movePath !== null && order.movePath.length > 0) {
            unit.setMovement(order.movePath, order.moveTargetUnitId, this.ctx.gameTick, order.moveTargetPixel);
        } else if (order.movePath === null) {
            unit.clearMovement();
        }

        // Cancel-sentinel: skip special + wait timers (prior primary already cancelled in applyOrder).
        if (order.abilityId === 'wait' && order.endTurn === false) {
            return;
        }

        // Summoning sickness and kin (`Buff.blocksAbilities`): waiting and the walk above still apply, but no
        // special action or cast starts.
        const mayStartCast = unit.canStartAbilities();

        if (order.specialAction && mayStartCast) {
            this.runSpecialAction(unit, order.specialAction);
        }

        if (order.abilityId === 'wait') {
            // Mid-cast resume (conditional cancel): keep the active cast, skip turn wait lockout.
            if (unit.activeAbilities.length > 0) {
                return;
            }
            const waitMode = order.abilityMode
                ?? getAbility('wait')?.abilityModes?.defaultMode
                ?? null;
            const waitWindow = resolveWaitOrderWindow(waitMode ?? undefined);
            unit.waitAbilityMode = waitMode;
            unit.waitMinEndTime = this.ctx.gameTime + waitWindow.minSec;
            unit.waitMaxEndTime = this.ctx.gameTime + waitWindow.maxSec;
            return;
        }

        if (!mayStartCast) return;
        const ability = getAbility(order.abilityId);
        if (!ability) return;

        unit.executeAbility(ability, order.targets, this.ctx, order.abilityMode, order.castPriority);

        // Populate targetsByLabel (non-serialized, new-style targeting) from the order payload.
        // Re-map each value to the corresponding entry in active.targets (which are shallow
        // copies of order.targets), so that indexOf() in MeleeAttackBehaviour.onSetup returns
        // the correct index via reference equality rather than -1.
        if (order.targetsByLabel || order.movementByLabel || order.missingSelectLabels) {
            const active = unit.activeAbilities.find((a) => a.abilityId === ability.id);
            if (active) {
                // Serialized marker for picks this order lacks (see BattleOrder.missingSelectLabels).
                if (order.missingSelectLabels && order.missingSelectLabels.length > 0) {
                    active.missingSelectLabels = [...order.missingSelectLabels];
                }
                if (order.targetsByLabel) {
                    const remapped: Record<string, import('../types').ResolvedTarget> = {};
                    for (const [label, orderTarget] of Object.entries(order.targetsByLabel)) {
                        const idx = order.targets.indexOf(orderTarget);
                        remapped[label] = (idx >= 0 && active.targets[idx] !== undefined)
                            ? active.targets[idx]!
                            : orderTarget;
                    }
                    active.targetsByLabel = remapped;
                }
                if (order.movementByLabel) {
                    active.movementByLabel = JSON.parse(JSON.stringify(order.movementByLabel)) as typeof order.movementByLabel;
                }
            }
        }
    }
}
