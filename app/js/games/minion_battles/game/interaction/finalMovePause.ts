/**
 * Final-move pause: one extra ITS playahead pause where the player can queue a move (right-click) before the
 * preview plays on. "Pause for final move" setting.
 *
 * It shares its frame with the cast's **decision point**, the frame a Combo / Entombed decision (a
 * conditional cancel on the window that hands over to the final Cooldown) would pause on. Which pause the
 * player gets there depends on whether that decision actually fires (`resolveFiringConditionalCancel`: its
 * condition holds and an ability may follow):
 * - it fires: the Combo pause (no move pause: the chain goes on, and its finisher gets the move pause);
 * - it does not (a finisher, or no Combo at all): the move pause, when the option is on.
 *
 * Engine pieces, all generic (no per-ability code):
 * - {@link findFinalMovePauseElapsed}: the cast elapsed time of the pause point, read from the timing
 *   structure only. Null when too little cast is left after it to walk ({@link FINAL_MOVE_MIN_REMAINING_SECONDS}).
 * - {@link findImpendingFinalMoveNeed}: pre-tick lookahead (next to the select lookahead). Pauses the
 *   ITS preview cast, only when `sequentialTargetingPreviewCast.pauseForFinalMove` is set and the pause
 *   was not resolved yet. Never pauses a real (committed) timeline, nor during a story pause (a boss death
 *   animation plays out first), nor for a cast whose decision point was already offered
 *   (`decisionPointConsumed`) or a unit whose order pauses are held (`isUnitOrderPauseHeld`, used by the
 *   Active Frame Time Lock).
 * - {@link applyFinalMoveOnCrossing}: unit ability tick. The queued move is stored like any ITS movement
 *   re-input, as `movementByLabel[FINAL_MOVE_LABEL]` (serialized, carried by the committed order), and is
 *   applied on the tick the cast crosses the pause point, in preview and committed runs alike.
 */

import {
    AbilityPhase,
    computeTickElapsed,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
    type AbilityTimingInterval,
} from '../../abilities/abilityTimings';
import type { AbilityStatic } from '../../abilities/Ability';
import { getAbility } from '../../abilities/AbilityRegistry';
import type { EngineContext } from '../EngineContext';
import type { ActiveAbility } from '../types';
import type { Unit } from '../units/Unit';
import { resolveFiringConditionalCancel } from '../units/unitAbilityQueries';
import { projectNextLocalTime } from '../time/actorClock';
import { isPreviewCastInstance, type SequentialTargetingPreviewCast } from './isITSPreviewComplete';
import { applyMovementByLabelEntry, FINAL_MOVE_LABEL } from '../units/applyMovementByLabel';

export { FINAL_MOVE_LABEL };

/**
 * Least cast time left after the pause point for the pause to be worth taking (seconds, about six frames).
 * With less, the walk would barely start before the cast ends and the player can act again anyway (a dash
 * whose last active frame is the end of the cast).
 */
export const FINAL_MOVE_MIN_REMAINING_SECONDS = 0.1;

/**
 * The cast's decision point: where the conditional cancel on the window that hands over to a Cooldown is
 * decided (the end of that window, e.g. a Combo window's linger), else the start of the first Cooldown (the
 * end of the active frames). Null without a Cooldown phase.
 */
export function findCastDecisionPointElapsed(intervals: readonly AbilityTimingInterval[]): number | null {
    let decision: number | null = null;
    for (const t of intervals) {
        if (!t.conditionalCancel || t.end <= 0) continue;
        if (intervals.some((c) => c.abilityPhase === AbilityPhase.Cooldown && c.start === t.end)) {
            decision = decision === null ? t.end : Math.max(decision, t.end);
        }
    }
    if (decision !== null) return decision;
    const cooldown = intervals.find((t) => t.abilityPhase === AbilityPhase.Cooldown);
    return cooldown && cooldown.start > 0 ? cooldown.start : null;
}

/**
 * Cast elapsed time of the final-move pause point, or null when the cast has none:
 * - an interval's `finalMovePauseAt` (seconds into that window) when one sets it;
 * - otherwise the cast's decision point ({@link findCastDecisionPointElapsed});
 * - null when less than {@link FINAL_MOVE_MIN_REMAINING_SECONDS} of the cast is left after the point.
 */
export function findFinalMovePauseElapsed(intervals: readonly AbilityTimingInterval[]): number | null {
    const explicit = intervals.find((t) => t.finalMovePauseAt !== undefined);
    const p = explicit ? explicit.start + explicit.finalMovePauseAt! : findCastDecisionPointElapsed(intervals);
    if (p === null || p <= 0) return null;
    let castEnd = 0;
    for (const t of intervals) castEnd = Math.max(castEnd, t.end);
    return castEnd - p >= FINAL_MOVE_MIN_REMAINING_SECONDS - 1e-9 ? p : null;
}

/** True when the cast window `(prev, next]` crosses the pause point `p`. */
function crosses(p: number, prev: number, next: number): boolean {
    return prev < p && p <= next;
}

/**
 * True when a conditional cancel decided at `p` will pause the cast (same rule as the ability tick). Its
 * decision pause is the plane there, so the final-move pause is skipped.
 */
function decisionPauseFiresAt(
    p: number,
    intervals: readonly AbilityTimingInterval[],
    unit: Unit,
    active: ActiveAbility,
    engine: EngineContext,
): boolean {
    for (const interval of intervals) {
        if (interval.end !== p || !interval.conditionalCancel) continue;
        if (resolveFiringConditionalCancel(interval.conditionalCancel, unit, active, engine).def) return true;
    }
    return false;
}

export interface ImpendingFinalMoveNeed {
    label: typeof FINAL_MOVE_LABEL;
    unitId: string;
    abilityId: string;
}

/** Engine fields the lookahead reads (a structural subset of GameEngine). */
interface FinalMoveLookaheadEngine extends EngineContext {
    isSequentialTargetingPreview: boolean;
    sequentialTargetingPreviewCast: SequentialTargetingPreviewCast | null;
}

/**
 * Pre-tick lookahead: the ITS preview cast is about to cross its final-move pause point this tick, the
 * preview asked for that pause (`pauseForFinalMove`) and has not resolved it yet, and no Combo / Entombed
 * decision pauses the cast on that frame. Never during a story pause: casts do not tick then, and pausing
 * would freeze its animation (a boss death).
 */
export function findImpendingFinalMoveNeed(engine: FinalMoveLookaheadEngine, dt: number): ImpendingFinalMoveNeed | null {
    if (!engine.isSequentialTargetingPreview || engine.storyPauseActive) return null;
    const previewCast = engine.sequentialTargetingPreviewCast;
    if (!previewCast?.pauseForFinalMove || previewCast.finalMoveResolved || previewCast.endedEarly) return null;
    const unit = engine.getUnit(previewCast.unitId);
    if (!unit?.isAlive()) return null;
    const active = unit.activeAbilities.find((a) =>
        isPreviewCastInstance(previewCast, unit.id, a.abilityId, a.startTime));
    if (!active || active.conditionalCancelPaused || active.awaitingPickLabel !== undefined) return null;
    // The cast's decision point was already offered, or a holder (the Active Frame Time Lock) owns this unit's
    // pauses and offers the move itself on release.
    if (active.decisionPointConsumed === true || (engine.isUnitOrderPauseHeld?.(unit.id) ?? false)) return null;
    const ability = getAbility(active.abilityId);
    if (!ability) return null;

    const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, unit, engine));
    const p = findFinalMovePauseElapsed(intervals);
    if (p == null) return null;
    const { next: localAfterTick, step } = projectNextLocalTime(unit, engine, dt);
    const { prevElapsed, nextElapsed } = computeTickElapsed(localAfterTick, step, active.startTime, active.processedElapsed);
    if (!crosses(p, prevElapsed, nextElapsed)) return null;
    if (decisionPauseFiresAt(p, intervals, unit, active, engine)) return null;
    return { label: FINAL_MOVE_LABEL, unitId: unit.id, abilityId: active.abilityId };
}

/**
 * Unit ability tick: apply the queued final move on the tick the cast crosses its pause point. The walk is
 * repathed from the caster's current cell (the cast may have displaced it).
 *
 * An ability with `clearMovementOnComplete` would wipe the walk when it ends, so the entry is kept and
 * applied again by {@link applyFinalMoveOnCompletion} after that clear.
 */
export function applyFinalMoveOnCrossing(
    unit: Unit,
    active: ActiveAbility,
    ability: AbilityStatic,
    intervals: readonly AbilityTimingInterval[],
    prevElapsed: number,
    currentElapsed: number,
    engine: EngineContext,
): void {
    const mov = active.movementByLabel?.[FINAL_MOVE_LABEL];
    if (!mov) return;
    const p = findFinalMovePauseElapsed(intervals);
    if (p == null || !crosses(p, prevElapsed, currentElapsed)) return;
    applyMovementByLabelEntry(unit, mov, engine, { repathFromCurrent: true });
    if (!ability.clearMovementOnComplete) delete active.movementByLabel![FINAL_MOVE_LABEL];
}

/** Cast completion (after any `clearMovementOnComplete` clear): apply a final move still held on the cast. */
export function applyFinalMoveOnCompletion(unit: Unit, active: ActiveAbility, engine: EngineContext): void {
    const mov = active.movementByLabel?.[FINAL_MOVE_LABEL];
    if (!mov) return;
    applyMovementByLabelEntry(unit, mov, engine, { repathFromCurrent: true });
    delete active.movementByLabel![FINAL_MOVE_LABEL];
}

/** True while the engine is paused at the ITS final-move pause. */
export function isAtFinalMovePause(engine: { waitingForTargetInput: { label: string } | null } | null | undefined): boolean {
    return engine?.waitingForTargetInput?.label === FINAL_MOVE_LABEL;
}
