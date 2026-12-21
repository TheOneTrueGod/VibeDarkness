/**
 * Active Frame Time Lock release: the one decision pause each caster gets when its lock closes.
 * See `./AGENTS.md` ("Release").
 *
 * Called by `ActiveFrameLockController` after it has cleared its open-lock state, so the casters are no longer
 * held (`engine.isUnitOrderPauseHeld` is false) and their pause requests are kept. Runs in the units phase,
 * before `scheduleParallelPauseAfterUnitTick`, so the pause forms on the closing tick.
 */
import { getAbility } from '../../abilities/AbilityRegistry';
import { normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries } from '../../abilities/abilityTimings';
import type { ConditionalCancelDef } from '../../abilities/abilityTimings';
import { ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG, castKeyOf } from '../../abilities/activeFrameLockTypes';
import type { GameEngine } from '../GameEngine';
import type { ActiveAbility } from '../types';
import type { Unit } from '../units/Unit';
import { resolveFiringConditionalCancel } from '../units/unitAbilityQueries';

/** Tiny tolerance so an interval ending exactly at `openAt` is not "after" it. */
const EPS = 1e-6;

/** What the release needs to know about one caster of the closed lock. */
export interface LockReleaseCaster {
    unitId: string;
    castKey: string;
    /** Cast seconds at which the lock opened for this cast. */
    openAt: number;
}

/** The unit's active cast whose `castKeyOf` is `castKey`, if it is still running. */
export function findCastByKey(unit: Unit, castKey: string): ActiveAbility | undefined {
    return unit.activeAbilities.find((a) => castKeyOf(unit.id, a) === castKey);
}

/**
 * The cast's decision point at release: the `conditionalCancel` of the interval that ends first after `openAt`
 * (the Combo window that the lock's hold skipped, or a Combo grant's `_combo_cancel_linger`). Null when none.
 */
export function findReleaseConditionalCancel(
    unit: Unit,
    active: ActiveAbility,
    openAt: number,
    engine: GameEngine,
): ConditionalCancelDef | null {
    const ability = getAbility(active.abilityId);
    if (!ability) return null;
    const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, unit, engine));
    let best: { end: number; cc: ConditionalCancelDef } | null = null;
    for (const it of intervals) {
        if (!it.conditionalCancel || !(it.end > openAt + EPS)) continue;
        if (best === null || it.end < best.end) best = { end: it.end, cc: it.conditionalCancel };
    }
    return best?.cc ?? null;
}

/**
 * Turn a still-running cast into a release decision: a Combo follow-up when its conditional cancel fires (flags
 * set exactly as `unitAbilityTick` sets them), otherwise a move-only pause (`ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG`,
 * so only Wait, with a move, is valid). The cast's decision point is consumed either way, so no later
 * conditional cancel or final-move pause is offered for it. A cast already waiting on a pick keeps that decision.
 */
export function prepareReleaseDecision(unit: Unit, active: ActiveAbility, openAt: number, engine: GameEngine): void {
    active.decisionPointConsumed = true;
    if (active.awaitingPickLabel !== undefined || active.conditionalCancelPaused) return;
    if (unit.reactionPending !== undefined) return;
    const cc = findReleaseConditionalCancel(unit, active, openAt, engine);
    const fired = cc ? resolveFiringConditionalCancel(cc, unit, active, engine).def : null;
    active.conditionalCancelPaused = true;
    if (fired) {
        active.conditionalCancelTagFilter = fired.abilityTagFilter ? [...fired.abilityTagFilter] : undefined;
        active.conditionalCancelFollowUp = fired.followUpDefault;
    } else {
        active.conditionalCancelTagFilter = [ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG];
        active.conditionalCancelFollowUp = undefined;
    }
}

/**
 * Release every living caster at one pause: casts still running get their decision (`prepareReleaseDecision`),
 * and every caster becomes a waiter (a caster whose cast already ended may give any order). Missing-pick and
 * reaction flags set during the hold are answered at the same pause. `extraUnitIds` are other held units (struck
 * player units) that are idle and owe an order. Waiters are requested in (ownerId, unitId) order.
 */
export function releaseLockCasters(
    engine: GameEngine,
    casters: readonly LockReleaseCaster[],
    extraUnitIds: readonly string[] = [],
): void {
    const waiters: Unit[] = [];
    for (const caster of casters) {
        const unit = engine.getUnit(caster.unitId);
        if (!unit || !unit.isAlive()) continue;
        const active = findCastByKey(unit, caster.castKey);
        if (active) prepareReleaseDecision(unit, active, caster.openAt, engine);
        waiters.push(unit);
    }
    for (const unitId of extraUnitIds) {
        const unit = engine.getUnit(unitId);
        if (!unit || !unit.isAlive() || !unit.isPlayerControlled() || !unit.canAct()) continue;
        if (waiters.includes(unit)) continue;
        if (engine.state.orderMgr.hasAnyPendingOrderForUnit(unit.id)) continue;
        waiters.push(unit);
    }
    waiters.sort((a, b) =>
        a.ownerId !== b.ownerId ? a.ownerId.localeCompare(b.ownerId) : a.id.localeCompare(b.id),
    );
    for (const unit of waiters) engine.requestConditionalCancelPause(unit);
}
