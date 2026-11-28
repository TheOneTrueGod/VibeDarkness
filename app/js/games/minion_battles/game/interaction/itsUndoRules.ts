import type { GameEngine } from '../GameEngine';
import { isITSPreviewComplete } from './isITSPreviewComplete';

/**
 * True when an ITS preview is stopped at a pause plane, not playing forward: still on the mark
 * (zero frames played, the pause the card was picked from), a select pause (including the
 * final-move pause), a parallel-order pause (`waitingForOrders`), or a finished preview waiting
 * for Done (`isITSPreviewComplete`, which covers Combo / Entombed decisions and the ended-early
 * stop). Undo and swapping to another card are only allowed here, so a rewind is never triggered
 * halfway through the playahead (e.g. during a windup before the first select).
 */
export function isItsPreviewAtPausePlane(
    engine: GameEngine,
    its: { readonly savedLocalTick?: number | null },
): boolean {
    return (its.savedLocalTick != null && engine.gameTick === its.savedLocalTick)
        || engine.waitingForTargetInput != null
        || engine.waitingForOrders != null
        || isITSPreviewComplete(engine);
}

/**
 * Pure Undo enablement rule for ITS playahead controls. Lives in `game/` so the swap predicate
 * can use it; `ui/components/itsUndoHotkey.ts` re-exports it for the Undo button and hotkey.
 */
export function isItsUndoDisabled(opts: {
    isRewindCrossfade: boolean;
    onlyUndoAtStart: boolean;
    hasCollectedTargets: boolean;
    /** {@link isItsPreviewAtPausePlane}: Undo is disabled while the playahead is playing forward. */
    atPausePlane: boolean;
}): boolean {
    return opts.isRewindCrossfade
        || !opts.atPausePlane
        || (opts.onlyUndoAtStart && opts.hasCollectedTargets);
}
