/**
 * Planning status: a small per-player hint, sent over the WebRTC mesh as the `planning_status`
 * peer-state event, saying what that player is doing at the open pause (choosing, previewing an
 * ability, or locked in). It is a hint only: order rows stay the truth, and receivers fall back to
 * their own order state when the mesh is down (see `computeTeammateStatusChips`).
 *
 * Kept separate from ghost plans on purpose: `buildOutboundGhostPlan` sends nothing during ITS
 * playahead, so a previewing teammate would otherwise look idle.
 */

/** What a player is doing for their waiting unit. */
export type PlanningPhase = 'choosing' | 'previewing' | 'locked_in';

/**
 * Wire payload of the `planning_status` event. The event's `tick` field carries the open batch's
 * `atTick`, so receivers can ignore a status left over from an earlier pause.
 * A null payload means the sender has no unit waiting.
 */
export interface PlanningStatusPayload {
    unitId: string;
    abilityId: string | null;
    phase: PlanningPhase;
}

const PLANNING_PHASES: readonly PlanningPhase[] = ['choosing', 'previewing', 'locked_in'];

/** Inputs for the local player's outbound status, read each 100 ms tick. */
export interface OutboundPlanningStatusInputs {
    /** The open batch's waiters (the ITS mark's batch while a preview is running). */
    waiters: readonly { unitId: string; ownerId: string }[] | null;
    playerId: string;
    /** The local waiter still owing an order (first without a confirmed row), or null when all are in. */
    activeLocalWaiterUnitId: string | null;
    /** ITS preview running for this player. */
    itsActive: boolean;
    itsUnitId: string | null;
    itsAbilityId: string | null;
    /** The player pressed commit and it is on its way (ITS commit in flight). */
    commitInFlight: boolean;
    /** Ability picked in the hand (targeting, or a nonconfirmed draft), if any. */
    selectedAbilityId: string | null;
}

/**
 * The status this client should broadcast, or null when the local player has no unit waiting.
 * Locked in as soon as a commit is in flight or every local waiter has its confirmed row.
 */
export function buildOutboundPlanningStatus(inputs: OutboundPlanningStatusInputs): PlanningStatusPayload | null {
    const localWaiters = (inputs.waiters ?? []).filter((w) => w.ownerId === inputs.playerId);
    if (localWaiters.length === 0) return null;

    if (inputs.commitInFlight) {
        return {
            unitId: inputs.itsUnitId ?? inputs.activeLocalWaiterUnitId ?? localWaiters[0].unitId,
            abilityId: inputs.itsAbilityId,
            phase: 'locked_in',
        };
    }
    if (inputs.activeLocalWaiterUnitId == null) {
        return { unitId: localWaiters[localWaiters.length - 1].unitId, abilityId: null, phase: 'locked_in' };
    }
    if (inputs.itsActive && inputs.itsUnitId) {
        return { unitId: inputs.itsUnitId, abilityId: inputs.itsAbilityId, phase: 'previewing' };
    }
    return { unitId: inputs.activeLocalWaiterUnitId, abilityId: inputs.selectedAbilityId, phase: 'choosing' };
}

/** True when `next` differs from what was last sent (send only on change). */
export function hasPlanningStatusChanged(
    prev: { status: PlanningStatusPayload | null; atTick: number | null } | null,
    next: { status: PlanningStatusPayload | null; atTick: number | null },
): boolean {
    if (prev == null) return true;
    if (prev.atTick !== next.atTick) return true;
    const a = prev.status;
    const b = next.status;
    if (a == null || b == null) return a !== b;
    return a.unitId !== b.unitId || a.abilityId !== b.abilityId || a.phase !== b.phase;
}

/** Reads an inbound payload defensively; anything malformed reads as no status. */
export function parsePlanningStatusPayload(raw: unknown): PlanningStatusPayload | null {
    if (raw == null || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    if (typeof o.unitId !== 'string') return null;
    if (!PLANNING_PHASES.includes(o.phase as PlanningPhase)) return null;
    const abilityId = typeof o.abilityId === 'string' ? o.abilityId : null;
    return { unitId: o.unitId, abilityId, phase: o.phase as PlanningPhase };
}
