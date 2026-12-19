import type { OrderAtTick, WaitingForOrders } from '../../../game/types';
import type { PlayerState } from '../../../../../types';
import type { PlanningStatusPayload } from '../../../game/interaction/planningStatus';

/** Props derived for {@link TurnIndicator} from round/turn state. */
export interface TurnIndicatorProps {
    state: 'playing' | 'your_turn' | 'ally_turn';
    allyName: string | undefined;
}

/**
 * True while the plaque should swap its ITS controls for the "waiting for server" spinner: the
 * local turn's commit is running (awaiting the network) and has not reported a submit failure.
 * A failure drops the spinner at once so the normal controls return beside the error notice.
 */
export function computeAwaitingServerAfterSubmit(args: {
    itsCommitInFlight: boolean;
    orderSubmitFailed: boolean;
}): boolean {
    return args.itsCommitInFlight && !args.orderSubmitFailed;
}

/**
 * Computes the `TurnIndicator` state + ally name from the current pause/turn state.
 * Pulled verbatim out of BattlePhase's JSX ternaries — `allyName` is resolved independently
 * of `state` (it does not gate on `storyPauseActive`/`canUseOrderUi`), matching the original.
 */
export function computeTurnIndicatorProps(args: {
    waitingForOrders: WaitingForOrders | null;
    storyPauseActive: boolean;
    canUseOrderUi: boolean;
    /**
     * Host persist-backlog hold: cards are gated via `canUseOrderUi`, but local waiters remain
     * so the plaque stays **Your Turn** (not gray "playing" / waiting-for-host).
     */
    hostPersistBacklogBlocking?: boolean;
    playerId: string;
    players: Record<string, PlayerState>;
}): TurnIndicatorProps {
    const { waitingForOrders, storyPauseActive, canUseOrderUi, hostPersistBacklogBlocking, playerId, players } = args;

    const localIsWaiter = waitingForOrders?.waiters.some((w) => w.ownerId === playerId) === true;
    const keepYourTurnForPersistHold = hostPersistBacklogBlocking === true && localIsWaiter;

    const state: TurnIndicatorProps['state'] = !waitingForOrders
        ? 'playing'
        : storyPauseActive
          ? 'playing'
          : canUseOrderUi || keepYourTurnForPersistHold
            ? 'your_turn'
            : waitingForOrders.waiters.some((w) => w.ownerId !== playerId)
              ? 'ally_turn'
              : 'playing';

    const allyName =
        waitingForOrders && waitingForOrders.waiters.some((w) => w.ownerId !== playerId)
            ? players[waitingForOrders.waiters.find((w) => w.ownerId !== playerId)!.ownerId]?.name ?? 'Player'
            : undefined;

    return { state, allyName };
}

/** What a teammate's chip beside the plaque says. */
export type TeammateChipKind = 'planning' | 'previewing' | 'locked_in' | 'thinking';

/** One chip per teammate who owns a waiter at the open pause. A hint: order rows stay the truth. */
export interface TeammateStatusChip {
    playerId: string;
    playerName: string;
    kind: TeammateChipKind;
    /** Display name of the ability being planned or previewed (planning / previewing only). */
    abilityName: string | null;
    /** Whole seconds since this pause started on this client (thinking only). */
    thinkingSeconds: number | null;
    /** Chip text, e.g. "Planning Swing Bat…", "Locked in ✓", "Thinking · 12 s". */
    label: string;
}

/** Latest `planning_status` from one peer; `atTick` is the batch tick it was sent for. */
export interface PeerPlanningStatus {
    status: PlanningStatusPayload | null;
    atTick: number | null;
}

/** Chip text for a chip kind (shared by the battle and the Storybook). */
export function teammateChipLabel(
    kind: TeammateChipKind,
    abilityName: string | null,
    thinkingSeconds: number | null,
): string {
    switch (kind) {
        case 'locked_in':
            return 'Locked in ✓';
        case 'planning':
            return abilityName ? `Planning ${abilityName}…` : 'Planning…';
        case 'previewing':
            return abilityName ? `Previewing ${abilityName}…` : 'Previewing…';
        case 'thinking':
            return `Thinking · ${thinkingSeconds ?? 0} s`;
    }
}

function hasConfirmedRowAtBatch(pendingOrders: readonly OrderAtTick[], unitId: string, atTick: number): boolean {
    const row = pendingOrders.find((o) => o.order.unitId === unitId && o.gameTick >= atTick);
    return row?.order.endTurn === true;
}

/**
 * Turns the open pause's waiters, the teammates' `planning_status` peer states and this client's own
 * order state into one chip per teammate who owns a waiter.
 *
 * - Locked in: every waiter of theirs has a confirmed row for the open batch here, or their status says
 *   `locked_in` for it. The row alone is enough, so it works with the mesh down; the mesh only makes it sooner.
 * - Previewing / Planning: their status (for this batch and one of their waiters) names an ability.
 * - Thinking · N s: anything else, N counted on this client from `pauseStartedAtMs` (never a peer's clock).
 *
 * `orderContext` is the plaque's order view (`PlayerTileOrderContext`): the live engine's batch and
 * pending rows, or the ITS mark's batch and rows while a local preview runs.
 */
export function computeTeammateStatusChips(args: {
    orderContext: { waitingForOrders: WaitingForOrders | null; pendingOrders: readonly OrderAtTick[] } | null | undefined;
    playerId: string;
    players: Record<string, PlayerState>;
    peerStatuses: Record<string, PeerPlanningStatus | undefined>;
    /** When each waiter's pause started on this client, by unit id. */
    pauseStartedAtMs: Record<string, number>;
    nowMs: number;
    getAbilityName: (abilityId: string) => string | undefined;
}): TeammateStatusChip[] {
    const { orderContext, playerId, players, peerStatuses, pauseStartedAtMs, nowMs, getAbilityName } = args;
    const batch = orderContext?.waitingForOrders ?? null;
    if (!batch) return [];
    const pendingOrders = orderContext?.pendingOrders ?? [];

    const waitersByOwner = new Map<string, string[]>();
    for (const w of batch.waiters) {
        if (w.ownerId === playerId) continue;
        const list = waitersByOwner.get(w.ownerId) ?? [];
        list.push(w.unitId);
        waitersByOwner.set(w.ownerId, list);
    }

    const chips: TeammateStatusChip[] = [];
    for (const [ownerId, unitIds] of waitersByOwner) {
        const peer = peerStatuses[ownerId];
        const status =
            peer?.status != null && peer.atTick === batch.atTick && unitIds.includes(peer.status.unitId)
                ? peer.status
                : null;

        const open = unitIds.filter(
            (unitId) =>
                !hasConfirmedRowAtBatch(pendingOrders, unitId, batch.atTick)
                && !(status?.phase === 'locked_in' && status.unitId === unitId),
        );

        let kind: TeammateChipKind;
        let abilityName: string | null = null;
        let thinkingSeconds: number | null = null;
        if (open.length === 0) {
            kind = 'locked_in';
        } else if (status != null && status.phase !== 'locked_in' && open.includes(status.unitId) && status.abilityId) {
            kind = status.phase === 'previewing' ? 'previewing' : 'planning';
            abilityName = getAbilityName(status.abilityId) ?? status.abilityId;
        } else if (status?.phase === 'previewing' && open.includes(status.unitId)) {
            kind = 'previewing';
        } else {
            kind = 'thinking';
            const starts = open.map((u) => pauseStartedAtMs[u]).filter((t): t is number => typeof t === 'number');
            const start = starts.length > 0 ? Math.min(...starts) : nowMs;
            thinkingSeconds = Math.max(0, Math.floor((nowMs - start) / 1000));
        }

        chips.push({
            playerId: ownerId,
            playerName: players[ownerId]?.name ?? 'Player',
            kind,
            abilityName,
            thinkingSeconds,
            label: teammateChipLabel(kind, abilityName, thinkingSeconds),
        });
    }
    return chips;
}
