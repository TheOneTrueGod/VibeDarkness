import { isAtFinalMovePause } from './finalMovePause';

/** Decision pauses that own a left click (computed by the caller from the engine + ITS session). */
export interface TileSelectDecisionState {
    /** Combo / Entombed conditional-cancel decision (`isAtConditionalCancelDecision`). */
    atConditionalCancelDecision?: boolean;
    /** A cast waits on a pick the player has not made yet (`isAtMissingPickDecision` / resume preview). */
    atMissingPickDecision?: boolean;
}

/**
 * Whether a left click on the battle canvas may select a terrain tile to inspect.
 *
 * Only when the click is not doing anything else: no ability is selected, the engine is not paused for
 * an aim pick (`waitingForTargetInput`), and no Combo / missing-pick decision is pending. The normal
 * order pause (`waitingForOrders`) and the final-move pause (movement only) are fine, as is play.
 */
export function canSelectTile(
    targetingState: { selectedAbility?: unknown } | null | undefined,
    engine: { waitingForTargetInput: { label: string } | null },
    decisions?: TileSelectDecisionState,
): boolean {
    if (targetingState?.selectedAbility) return false;
    if (decisions?.atConditionalCancelDecision || decisions?.atMissingPickDecision) return false;
    if (engine.waitingForTargetInput == null) return true;
    return isAtFinalMovePause(engine);
}
