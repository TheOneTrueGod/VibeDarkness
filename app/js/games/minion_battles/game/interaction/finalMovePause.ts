/**
 * Final-move pause: one extra ITS playahead pause after a cast's active frames, where the player can
 * queue a move (right-click) before the preview plays on. "Pause for final move" setting.
 *
 * Engine pieces, all generic (no per-ability code):
 * - {@link findFinalMovePauseElapsed}: the cast elapsed time of the pause point, read from the timing
 *   structure only. The Combo window frame when the ability has one, else the start of Cooldown.
 * - {@link findImpendingFinalMoveNeed}: pre-tick lookahead (next to the select lookahead). Pauses the
 *   ITS preview cast, only when `sequentialTargetingPreviewCast.pauseForFinalMove` is set and the pause
 *   was not resolved yet. Never pauses a real (committed) timeline.
 * - {@link applyFinalMoveOnCrossing}: unit ability tick. The queued move is stored like any ITS movement
 *   re-input, as `movementByLabel[FINAL_MOVE_LABEL]` (serialized, carried by the committed order), and is
 *   applied on the tick the cast crosses the pause point, in preview and committed runs alike.
 */

import {
    AbilityPhase,
    computeTickElapsed,
    firstFiringConditionalCancel,
    getEffectiveCastBehaviours,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
    type AbilityTimingInterval,
} from '../../abilities/abilityTimings';
import type { AbilityStatic } from '../../abilities/Ability';
import { getAbility } from '../../abilities/AbilityRegistry';
import type { EngineContext } from '../EngineContext';
import type { ActiveAbility } from '../types';
import type { Unit } from '../units/Unit';
import { projectNextLocalTime } from '../time/actorClock';
import { isPreviewCastInstance, type SequentialTargetingPreviewCast } from './isITSPreviewComplete';
import { applyMovementByLabelEntry, FINAL_MOVE_LABEL } from '../units/applyMovementByLabel';

export { FINAL_MOVE_LABEL };

/** Combo window linger interval id suffix (see `withComboCancelAtPhaseStart`). */
const COMBO_LINGER_SUFFIX = '_combo_cancel_linger';

/**
 * Cast elapsed time of the final-move pause point, or null when the ability has no Cooldown phase.
 * - With a Combo window: the window's frame (its linger interval's start), the same frame the Combo
 *   decision pause uses.
 * - Otherwise: the start of the first Cooldown interval (the end of the active frames).
 * - Otherwise: the end of a window whose behaviour sets `pausesForFinalMoveAtEnd` (dashes, see
 *   `DashBehaviour.withFinalMovePause`).
 */
export function findFinalMovePauseElapsed(intervals: readonly AbilityTimingInterval[]): number | null {
    const linger = intervals.find((t) => t.id.endsWith(COMBO_LINGER_SUFFIX));
    if (linger && linger.start > 0) return linger.start;
    const cooldown = intervals.find((t) => t.abilityPhase === AbilityPhase.Cooldown);
    if (cooldown && cooldown.start > 0) return cooldown.start;
    // Movement behaviours with no Cooldown after them (Dodge) opt in: the pause is where their window ends.
    const optedIn = intervals.find((t) =>
        t.end > 0 && getEffectiveCastBehaviours(t)?.some((e) => e.behaviour.pausesForFinalMoveAtEnd));
    return optedIn ? optedIn.end : null;
}

/** True when the cast window `(prev, next]` crosses the pause point `p`. */
function crosses(p: number, prev: number, next: number): boolean {
    return prev < p && p <= next;
}

/**
 * True when a conditional cancel (Combo / Entombed) that triggers at `p` would fire now. Its decision pause
 * already lets the player act there, so the final-move pause is skipped.
 */
function conditionalCancelFiresAt(
    p: number,
    intervals: readonly AbilityTimingInterval[],
    unit: Unit,
    active: ActiveAbility,
    engine: EngineContext,
): boolean {
    for (const interval of intervals) {
        if (interval.end !== p || !interval.conditionalCancel) continue;
        const context = { caster: unit, engine, targets: active.targets, abilityId: active.abilityId };
        if (firstFiringConditionalCancel(interval.conditionalCancel, context).conditionMet) {
            return true;
        }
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
 * Pre-tick lookahead: the ITS preview cast is about to cross its final-move pause point this tick, and the
 * preview asked for that pause (`pauseForFinalMove`) and has not resolved it yet.
 */
export function findImpendingFinalMoveNeed(engine: FinalMoveLookaheadEngine, dt: number): ImpendingFinalMoveNeed | null {
    if (!engine.isSequentialTargetingPreview) return null;
    const previewCast = engine.sequentialTargetingPreviewCast;
    if (!previewCast?.pauseForFinalMove || previewCast.finalMoveResolved || previewCast.endedEarly) return null;
    const unit = engine.getUnit(previewCast.unitId);
    if (!unit?.isAlive()) return null;
    const active = unit.activeAbilities.find((a) =>
        isPreviewCastInstance(previewCast, unit.id, a.abilityId, a.startTime));
    if (!active || active.conditionalCancelPaused || active.awaitingPickLabel !== undefined) return null;
    const ability = getAbility(active.abilityId);
    if (!ability) return null;

    const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, unit, engine));
    const p = findFinalMovePauseElapsed(intervals);
    if (p == null) return null;
    const { next: localAfterTick, step } = projectNextLocalTime(unit, engine, dt);
    const { prevElapsed, nextElapsed } = computeTickElapsed(localAfterTick, step, active.startTime, active.processedElapsed);
    if (!crosses(p, prevElapsed, nextElapsed)) return null;
    if (conditionalCancelFiresAt(p, intervals, unit, active, engine)) return null;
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
    // The pause point is the end of the whole cast (no Cooldown): the completion hook applies the move,
    // after the movement behaviour finished its last tick.
    if (p >= Math.max(...intervals.map((t) => t.end))) return;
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
