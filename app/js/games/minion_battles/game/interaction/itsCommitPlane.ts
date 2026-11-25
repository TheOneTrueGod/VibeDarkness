/**
 * Types for the ITS "commit plane": the earliest parallel pause the preview dropped, which a commit can
 * rewind to instead of the mark (see docs/plans/its-partial-rewind-to-pause-plane.md).
 */

import type { OrderWaiter, SerializedGameState } from '../types';

export interface ItsCommitPlane {
    /** Tick whose end the pause would have formed at. */
    gameTick: number;
    /** `engine.toJSON()` at the end of that tick. */
    snapshot: SerializedGameState;
    /** Dropped waiters, before the natural-completion merge. */
    waiters: OrderWaiter[];
    naturalCompletionUnitIds: string[];
}

export type ItsCommitMode = 'in_place' | 'plane' | 'rollback';

export interface MergedPauseWaiters {
    /** Final waiter list after the natural-completion merge. */
    waiters: OrderWaiter[];
    /** Owners a co-op cancel would hit. */
    coopCancelOwnerIds: string[];
}

export interface ItsCommitPlaneCandidate {
    gameTick: number;
    waiters: OrderWaiter[];
    naturalCompletionUnitIds: string[];
    /** Call only if the plane is wanted. */
    takeSnapshot: () => SerializedGameState;
}
