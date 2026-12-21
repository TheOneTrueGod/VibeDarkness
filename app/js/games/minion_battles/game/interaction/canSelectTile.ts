import { isAtFinalMovePause } from './finalMovePause';

/** Decision pauses that own a left click (computed by the caller from the engine + ITS session). */
export interface TileSelectDecisionState {
    /** A cast waits on a pick the player has not made yet (`isAtMissingPickDecision` / resume preview). */
    atMissingPickDecision?: boolean;
}

/**
 * Whether a left click on the battle canvas may select a terrain tile to inspect.
 *
 * Only when the click is not doing anything else: no ability is selected, the engine is not paused for
 * an aim pick (`waitingForTargetInput`), and no missing-pick decision is pending (its pick is made on the
 * canvas). Every other pause plane is fine: the normal order pause (`waitingForOrders`), a Combo /
 * Entombed decision or an Active Frame Time Lock release (a follow-up is picked from the hand first), the
 * final-move pause (movement only), and play.
 */
export function canSelectTile(
    targetingState: { selectedAbility?: unknown } | null | undefined,
    engine: { waitingForTargetInput: { label: string } | null },
    decisions?: TileSelectDecisionState,
): boolean {
    if (targetingState?.selectedAbility) return false;
    if (decisions?.atMissingPickDecision) return false;
    if (engine.waitingForTargetInput == null) return true;
    return isAtFinalMovePause(engine);
}
