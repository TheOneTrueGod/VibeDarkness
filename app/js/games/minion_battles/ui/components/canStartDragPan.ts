import { isAtFinalMovePause } from '../../game/interaction/finalMovePause';

/**
 * Whether a left press on the battle canvas may start a drag-to-pan.
 *
 * Blocked while an ability is being aimed (a selected ability, or the engine paused for a SelectTargetDef
 * pick), so aim-moves are not stolen as camera pan. The final-move pause is not an aim: it only takes a
 * right-click move or the Move button, so left-drag pans there.
 */
export function canStartDragPan(
    targetingState: { selectedAbility?: unknown } | null | undefined,
    engine: { waitingForTargetInput: { label: string } | null },
): boolean {
    if (isAtFinalMovePause(engine)) return true;
    return !targetingState?.selectedAbility && engine.waitingForTargetInput == null;
}
