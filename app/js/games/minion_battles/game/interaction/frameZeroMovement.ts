/**
 * Frame-0 pause movement. A deferred first select (Swing Sword's windup lunge, Throw Torch's pixel aim)
 * pauses before any tick runs, so that pause is the same frame as the turn the card was picked from.
 * A right-click there is copied onto the turn's instructions (the preview's `originalOrder` and the mark),
 * so a zero-frame rewind (card swap, Undo) still has the walk. Later pause planes are a different frame
 * from the mark and keep their movement as a per-label re-input only.
 */

import type { PathCell } from '../../terrain/pathCell';
import type { BattleOrder, SerializedGameState } from '../types';
import type { MovementReInput } from './itsOrderBuilders';

/** True when the ITS preview is paused on the mark tick, before its preview order was queued. */
export function isFrameZeroPausePlane(input: {
    isActive: boolean;
    isResumeMode: boolean;
    previewOrderQueued: boolean;
    savedLocalTick: number | null;
    gameTick: number;
    /** True when engine.waitingForTargetInput is set. */
    waitingForTarget: boolean;
}): boolean {
    return input.isActive
        && !input.isResumeMode
        && !input.previewOrderQueued
        && input.waitingForTarget
        && input.savedLocalTick != null
        && input.gameTick === input.savedLocalTick;
}

/** Copy the payload's move fields onto an order; target fields the payload omits are removed. */
function writeMoveFields(order: BattleOrder, payload: MovementReInput): void {
    order.movePath = payload.movePath.map((cell) => ({ ...cell }));
    if (payload.moveTargetUnitId != null) {
        order.moveTargetUnitId = payload.moveTargetUnitId;
    } else {
        delete order.moveTargetUnitId;
    }
    if (payload.moveTargetPixel != null) {
        order.moveTargetPixel = { ...payload.moveTargetPixel };
    } else {
        delete order.moveTargetPixel;
    }
}

/**
 * Write a frame-0 movement into the pause the preview was begun from.
 * Mutates `originalOrder` and `mark` (the mark is already a clone owned by the session).
 * `liveMovement` / `liveWalkIntent` are the caster fields after `setMovement`; copied with structuredClone.
 * Either may be null (no walk). Does not insert an order row and does not touch `endTurn === true` rows.
 */
export function propagateFrameZeroMovement(args: {
    originalOrder: BattleOrder;
    mark: SerializedGameState;
    unitId: string;
    payload: MovementReInput;
    liveMovement: { path: PathCell[]; targetUnitId?: string; targetPixel?: { x: number; y: number }; pathfindingTick: number } | null;
    liveWalkIntent: {
        dest: { col: number; row: number };
        issuedTick?: number;
        targetUnitId?: string;
        targetPixel?: { x: number; y: number };
    } | null;
}): void {
    const { originalOrder, mark, unitId, payload, liveMovement, liveWalkIntent } = args;

    writeMoveFields(originalOrder, payload);

    const markUnit = mark.units.find((u) => u.id === unitId);
    if (markUnit) {
        markUnit.movement = liveMovement != null ? structuredClone(liveMovement) : null;
        if (liveWalkIntent != null) {
            markUnit.walkIntent = structuredClone(liveWalkIntent);
        } else {
            delete markUnit.walkIntent;
        }
    }

    const batchTick = mark.waitingForOrders?.atTick;
    if (batchTick == null || !mark.orders) return;
    const draft = mark.orders.find(
        (row) => row.gameTick === batchTick && row.order.unitId === unitId && row.order.endTurn !== true,
    );
    if (draft) writeMoveFields(draft.order, payload);
}
