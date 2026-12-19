import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { PLANNING_STATUS_EVENT } from '../../../../../contexts/PeerStateStore';
import { useWebRtcMesh } from '../../../../../contexts/WebRtcMeshContext';
import type { PlayerState } from '../../../../../types';
import type { BattleSession } from '../../../game/BattleSession';
import type { OrderAtTick, WaitingForOrders } from '../../../game/types';
import { getAbility } from '../../../abilities/AbilityRegistry';
import {
    buildOutboundPlanningStatus,
    hasPlanningStatusChanged,
    parsePlanningStatusPayload,
    type PlanningStatusPayload,
} from '../../../game/interaction/planningStatus';
import {
    computeTeammateStatusChips,
    type PeerPlanningStatus,
    type TeammateStatusChip,
} from './turnIndicatorState';

/** How often the outbound status is checked (sent only when it changes). */
const OUTBOUND_CHECK_MS = 100;
/** How often the receiver's "Thinking · N s" count refreshes. */
const THINKING_REFRESH_MS = 1000;

interface OrderContext {
    waitingForOrders: WaitingForOrders | null;
    pendingOrders: readonly OrderAtTick[];
}

interface UseTeammatePlanningStatusParams {
    sessionRef: RefObject<BattleSession | null>;
    playerId: string;
    players: Record<string, PlayerState>;
    /** The plaque's order view: live engine batch + rows, or the ITS mark's while a local preview runs. */
    orderContext: OrderContext | null | undefined;
}

/** The order view this client reads now (mark batch during a local ITS preview). */
function readLocalOrderContext(session: BattleSession | null): OrderContext | null {
    const engine = session?.getEngine();
    if (!session || !engine) return null;
    const its = session.interactiveTargeting;
    if (its.isActive) return its.getMarkOrderContextForUi();
    return { waitingForOrders: engine.waitingForOrders, pendingOrders: engine.state.orderMgr.pendingOrders };
}

function firstOpenLocalWaiter(ctx: OrderContext, playerId: string): string | null {
    const batch = ctx.waitingForOrders;
    if (!batch) return null;
    for (const w of batch.waiters) {
        if (w.ownerId !== playerId) continue;
        const row = ctx.pendingOrders.find((o) => o.order.unitId === w.unitId && o.gameTick >= batch.atTick);
        if (row?.order.endTurn !== true) return w.unitId;
    }
    return null;
}

/**
 * Teammate status chips (plan 0016 P1.2). Sends this player's `planning_status` over the mesh when it
 * changes (checked every 100 ms), and turns the teammates' statuses plus this client's own order rows
 * into chips for the turn plaque. The "Thinking" clock starts when this client first sees the pause.
 */
export function useTeammatePlanningStatus({
    sessionRef,
    playerId,
    players,
    orderContext,
}: UseTeammatePlanningStatusParams): TeammateStatusChip[] {
    const { peerStatesByType, broadcastPeerState } = useWebRtcMesh();

    // --- Outbound ---------------------------------------------------------------------------
    const lastSentRef = useRef<{ status: PlanningStatusPayload | null; atTick: number | null } | null>(null);
    useEffect(() => {
        const interval = setInterval(() => {
            const session = sessionRef.current;
            const ctx = readLocalOrderContext(session);
            const its = session?.interactiveTargeting;
            const uiState = session?.getInteractionManager()?.getUIState();
            const batch = ctx?.waitingForOrders ?? null;
            const status = buildOutboundPlanningStatus({
                waiters: batch?.waiters ?? null,
                playerId,
                activeLocalWaiterUnitId: ctx ? firstOpenLocalWaiter(ctx, playerId) : null,
                itsActive: its?.isActive ?? false,
                itsUnitId: its?.isActive ? its.unitId : null,
                itsAbilityId: its?.isActive ? its.abilityId : null,
                commitInFlight: its?.isCommitInFlight ?? false,
                selectedAbilityId: uiState?.selectedAbility?.id ?? uiState?.nonconfirmedOrder?.abilityId ?? null,
            });
            const next = { status, atTick: status ? batch?.atTick ?? null : null };
            if (hasPlanningStatusChanged(lastSentRef.current, next)) {
                lastSentRef.current = next;
                broadcastPeerState(PLANNING_STATUS_EVENT, next.status, next.atTick);
            }
        }, OUTBOUND_CHECK_MS);
        return () => {
            clearInterval(interval);
            lastSentRef.current = null;
            broadcastPeerState(PLANNING_STATUS_EVENT, null, null);
        };
    }, [sessionRef, playerId, broadcastPeerState]);

    // --- Inbound ----------------------------------------------------------------------------
    const peerStatuses = useMemo(() => {
        const states = peerStatesByType[PLANNING_STATUS_EVENT] ?? {};
        const out: Record<string, PeerPlanningStatus> = {};
        for (const [peerId, s] of Object.entries(states)) {
            out[peerId] = { status: parsePlanningStatusPayload(s.payload), atTick: s.tick };
        }
        return out;
    }, [peerStatesByType]);

    // Receiver-side pause clock: when this client first saw each waiter at this pause plane.
    const batch = orderContext?.waitingForOrders ?? null;
    const planeKey = batch ? batch.planeId ?? String(batch.atTick) : null;
    const pauseStartsRef = useRef<{ planeKey: string | null; byUnit: Record<string, number> }>({
        planeKey: null,
        byUnit: {},
    });
    if (pauseStartsRef.current.planeKey !== planeKey) {
        pauseStartsRef.current = { planeKey, byUnit: {} };
    }
    if (batch) {
        const byUnit = pauseStartsRef.current.byUnit;
        for (const w of batch.waiters) {
            if (byUnit[w.unitId] === undefined) byUnit[w.unitId] = Date.now();
        }
    }

    const hasTeammateWaiter = batch?.waiters.some((w) => w.ownerId !== playerId) === true;
    const [nowMs, setNowMs] = useState(() => Date.now());
    useEffect(() => {
        if (!hasTeammateWaiter) return;
        setNowMs(Date.now());
        const id = setInterval(() => setNowMs(Date.now()), THINKING_REFRESH_MS);
        return () => clearInterval(id);
    }, [hasTeammateWaiter, planeKey]);

    return computeTeammateStatusChips({
        orderContext,
        playerId,
        players,
        peerStatuses,
        pauseStartedAtMs: pauseStartsRef.current.byUnit,
        nowMs: Math.max(nowMs, Date.now()),
        getAbilityName: (abilityId) => getAbility(abilityId)?.name,
    });
}
