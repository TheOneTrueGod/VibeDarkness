import type { LobbyClient } from '../../../../LobbyClient';
import type { BattleOrder, SerializedGameState, WaitingForOrders } from '../types';
import type { SimTimeline } from '../interaction/simTimeline';
import type { CanonicalToken } from './canonicalToken';
import type { PeerLinkTracker } from './PeerLinkTracker';
import type { AdminCommand, AdminCommandPayload, AdminCommandVerdict } from '../admin/adminCommandTypes';

/**
 * Options for {@link BattleSessionHandle.loadFromSnapshot}. `ordersBakedThroughTick` is required so no caller can
 * load a checkpoint without saying which orders it already contains (the session then refuses to re-apply them).
 */
export type LoadFromSnapshotOpts = {
    /** Highest order `atTick` already applied in this snapshot: checkpoint envelope tick, or -1 for tick-0 state. */
    ordersBakedThroughTick: number;
    checkpointRuntimeFingerprintHex?: string | null;
};

/** One remote order row for {@link BattleSessionHandle.applyRemoteOrders} (wire + optional dedupe fields). */
export type RemoteOrderWireRow = {
    gameTick?: number;
    atTick?: number;
    order: BattleOrder | Record<string, unknown>;
    /** Server row id when present — preferred dedupe key in {@link BattleSession.applyRemoteOrders}. */
    idHash?: string;
    /** Row owner for {@link hashOrderId} fallback when `idHash` is absent. */
    playerId?: string;
};

/** Returned by session {@link BattleSessionHandle.applyRemoteOrders} so {@link BattleNet} can align `appliedOrderIdHashes` with rows the session actually queued. */
export type ApplyRemoteOrdersResult = {
    newlyAppliedKeys: string[];
    skippedKeys: string[];
    /** Non-host: admin command ids whose rows were skipped because their `atTick` already passed (triggers a resync). */
    skippedPastAdminCommandIds?: string[];
};

/** One pending order row on an automatic desync lobby trace (not a full order payload). */
export type LocalSyncPendingOrderRow = {
    gameTick: number;
    unitId: string;
    abilityId: string;
    endTurn: boolean;
};

/**
 * Live engine pause-plane snapshot for host/client desync diagnostics.
 * Kept small so it can POST on every detected episode without dumping `toJSON()`.
 */
export type LocalSyncAnomalyContext = {
    engineTick: number;
    isPaused: boolean;
    storyPauseActive: boolean;
    waitingForTargetInputLabel: string | null;
    waitingForOrdersAtTick: number | null;
    waiterUnitIds: string[];
    itsPreviewActive: boolean;
    pendingOrderCount: number;
    pendingOrdersAtOrAfterTick: LocalSyncPendingOrderRow[];
    runtimeFingerprintHex: string;
    fingerprintTailPaused: boolean;
};

export interface BattleSessionHandle {
    getEngineTick(): number;
    /** Incremental sim hash at the current engine state (matches tick-complete flush / {@link GameEngine.getRuntimeFingerprintHex}). */
    getRuntimeFingerprintHex(): string;
    /** Same `paused` predicate as tick-complete fingerprint rows ({@link GameEngine.getFingerprintTailPaused}). */
    getFingerprintTailPaused(): boolean;
    getLatestFingerprint(): { tick: number; fp: string; paused: boolean } | null;
    getFingerprintRange(from: number, to: number): Array<{ tick: number; fp: string; paused: boolean }>;
    getInitialFingerprint(): string;
    getSerializedSnapshot(): SerializedGameState;
    getSerializedInitialState(): SerializedGameState;
    /** Tick-0 baseline for one-time `initial_state.json`; null when restored from checkpoint-only (no in-memory tick 0 blob). */
    getPayloadForPersistedInitialStateOrNull(): {
        state: SerializedGameState;
        initialFingerprint: string;
    } | null;
    startEngine(): void;
    loadFromSnapshot(state: SerializedGameState, opts: LoadFromSnapshotOpts): void;
    /**
     * Marks server `idHash` keys as already consumed by {@link applyRemoteOrders} without touching the engine.
     * {@link OrderQueueController.seedAppliedHashesForMergedOrdersThroughTick} must call this in lockstep so a
     * later `ordersRecordCount` rescan does not re-`queueOrder` rows already baked into the loaded snapshot
     * (historical `atTick` would clamp to `gameTick` and same-unit pending rows would overwrite each other).
     */
    seedRemoteOrderDedupeKeys(keys: readonly string[]): void;
    applyRemoteOrders(orders: RemoteOrderWireRow[]): ApplyRemoteOrdersResult;
    /**
     * True while the engine holds a parallel player order batch (`GameEngine.waitingForOrders`).
     * Distinct from BattleNet HTTP deferral (`deferredLocalOrders`).
     */
    isPausedForOrderSync(): boolean;
    /** Snapshot of {@link GameEngine.waitingForOrders}; null while the sim is not in that pause. */
    getWaitingForOrdersBatch(): WaitingForOrders | null;
    /** True while debug pause freezes the deterministic sim (`debugPauseMode`). */
    isDebugSimulationFrozen(): boolean;
    /** True while the battle engine loop is running (`GameEngine.start` … `stop`). */
    isEngineSimulationRunning(): boolean;
    /** True while interactive targeting preview (ITS) is simulating ahead locally. */
    isInteractiveTargetingPreviewActive(): boolean;
    /**
     * Compact live pause-plane + pending-order summary for automatic desync lobby traces.
     * Optional on test doubles that do not exercise those traces.
     */
    getLocalSyncAnomalyContext?(): LocalSyncAnomalyContext;
    /** Diagnostics: ITS run/restore state attached to server-bound lobby-log lines. */
    getItsDiagState?(): Record<string, unknown>;
    /** Ownership model for the interactive sequential targeting preview timeline. */
    getTimeline?(): SimTimeline;
    /**
     * Mint a token for persisting snapshots/fingerprints/diagnostics.
     * Returns null if the timeline is not canonical (e.g., during ITS preview).
     */
    mintCanonicalToken?(): CanonicalToken | null;
    /**
     * Mint a token for the in-place commit path during ITS preview.
     * Returns a token only when the timeline is preview with the exact runId;
     * signifies "this order IS the promotion's order".
     * Used to gate persistCommittedOrder POST during preview.
     */
    mintCommitToken?(runId: number): CanonicalToken | null;
    /**
     * Non-host: optional gate on fixed-step simulation relative to heartbeat tail.
     * {@link BattleNet} normally keeps this cleared so optimistic playahead runs until a natural pause.
     */
    setMultiplayerAwaitHostCatchup(blocked: boolean): void;
    /**
     * Co-op Reaction claims (Step 16). Judge a claim request against the live engine: `ok` (would be accepted),
     * `already_claimed` (the unit already claimed this plane) or `rejected`. Optional on test doubles.
     */
    evaluateReactionClaim?(
        planeId: string,
        atTick: number,
        unitId: string,
        claimantPlayerId: string,
    ): ReactionClaimVerdict;
    /** True once this client applied the recorded claim for `planeId` (even if the plane has since closed). */
    hasReactionClaimBeenApplied?(planeId: string, unitId: string): boolean;
    /** Re-run `tryResumeParallel` (host: after an undecided claim request settles and released its hold). */
    retryParallelResume?(): void;
    /** Admin commands: judge a payload against the canonical engine (state-only). Optional on test doubles. */
    evaluateAdminCommand?(payload: AdminCommandPayload): AdminCommandVerdict;
    /** True when the admin command row is queued in `pendingOrders` or was applied on this engine. */
    hasAdminCommand?(commandId: string): boolean;
    /** The pause plane currently open on the canonical timeline (the ITS mark's plane while the host previews). */
    getCanonicalOpenPlane?(): WaitingForOrders | null;
}

/** Outcome of judging a Reaction claim request against the engine (`evaluateReactionClaimRequest`). */
/**
 * Result of {@link BattleNet.persistCommittedOrder}: a synchronous enqueue. `queued` is false only for the
 * synchronous refusals (recovering, awaiting user ack, preview without a commit token); `landed` settles when the
 * save is acked (true) or finally rejected (false), and never blocks the caller.
 */
export interface CommittedOrderPersist {
	queued: boolean;
	landed: Promise<boolean>;
}

export type ReactionClaimVerdict = 'ok' | 'already_claimed' | 'rejected';

/**
 * Co-op Reaction claim hints over the WebRTC mesh. Hints only: the truth is the recorded claim row
 * (Step 15) and the engine's `waitingForOrders.claims`.
 * - request: claimant -> host and peers ("I want to React at this plane"). Changes no state by itself.
 * - result: host -> all, sent only after the claim is durably recorded (accepted) or refused.
 */
export type ReactionClaimMessage =
    | { kind: 'reaction-claim-request'; planeId: string; atTick: number; unitId: string }
    | { kind: 'reaction-claim-result'; planeId: string; atTick: number; unitId: string; accepted: boolean };

export type ReactionClaimState = 'pending' | 'accepted' | 'rejected';

/** One tracked claim for a pause plane (own claims and other players' pending claims). */
export interface ReactionClaimEntry {
    planeId: string;
    atTick: number;
    unitId: string;
    /** The claimant player ('' when only a result was heard). */
    playerId: string;
    state: ReactionClaimState;
    /** True for this client's own claim. */
    own: boolean;
}

/**
 * Admin command hints over the WebRTC mesh. Hints only: the truth is the recorded admin row in the order stream.
 * - request: issuer -> all (issuer = mesh `fromPlayerId`).
 * - result: host -> all, after the row is durably recorded (accepted, with its `atTick`) or refused.
 */
export type AdminCommandMessage =
    | { kind: 'admin-command-request'; commandId: string; command: AdminCommand }
    | { kind: 'admin-command-result'; commandId: string; accepted: boolean; atTick: number | null; reason?: string };

export type AdminCommandStatus = 'pending' | 'scheduled' | 'applied' | 'rejected' | 'failed';

/** One tracked admin command (own commands and ones heard from other players). */
export interface AdminCommandEntry {
    commandId: string;
    issuerPlayerId: string;
    command: AdminCommand | null;
    status: AdminCommandStatus;
    atTick: number | null;
    reason?: string;
    /** True for a command this client issued. */
    own: boolean;
    updatedAtMs: number;
}

export type BattleNetSyncTerminalStatus =
    | 'synced'
    /** Non-host: local sim is past heartbeat `hostTick` but not yet at a parallel-order pause (benign optimistic playahead). */
    | 'optimistic_client_playahead'
    | 'waiting_for_host'
    | 'resyncing'
    | 'failed'
    | 'synced_pending_ack';

export type BattleNetEventMap = {
    /** Admin command list changed (`commandId` null when several changed at once). */
    'admin-commands-changed': { commandId: string | null };
    'sync-status': BattleNetSyncTerminalStatus;
    /** Optional human-readable sync detail shown in Battle UI while recovering. */
    'sync-details': string | null;
    /** Recovery finished without blocking the sim; battle UI may show a short informational banner. */
    'post-resync-inform': { reason: string };
    /** Non-host: stuck waiting for host to advance past anchor tick (wall-clock gated UX + resync). */
    'host-anchor-wait': { phase: 'idle' | 'waiting_ui' | 'forcing_resync'; elapsedMs: number };
    /** Non-host: cannot submit parallel orders until host pause plane aligns (pause-ahead desync prevention). */
    'blocking-host-pause-plane': { blocking: boolean };
    /** Non-host: local simulation is behind the server's completed tick. */
    'falling-behind': { active: boolean; ticksBehind: number };
    heartbeat: {
        hostTick: number;
        hostFingerprint: string | null;
        hostPaused: boolean;
        ordersTipTick: number;
        ordersRecordCount: number | null;
        orderBatchAtTick: number | null;
        pausedAtTick: number | null;
        expectingFromPlayerIds: string[] | null;
        initialFingerprint: string | null;
        heartbeatSeq: number;
        pendingOrders?: Array<Record<string, unknown>>;
        appliedOrdersAtTick?: { atTick: number | null; orders: Array<Record<string, unknown>> };
        latestServerGameTick?: number | null;
        latestServerGameHash?: string | null;
        gameTick?: number | null;
        gameHash?: string | null;
        /** Dual fingerprint echo: row for the `?gameTick=N` the client sent (null when sentinel / no row). */
        requestedGameTick?: number | null;
        requestedGameHash?: string | null;
        requestedGamePaused?: boolean | null;
        /** Max tick in `fingerprints.jsonl` (unclamped); optional until server ships tail fields. */
        fingerprintTailTick: number | null;
        fingerprintTailFingerprint: string | null;
        pastAppliedActions?: Array<Record<string, unknown>> | null;
    };
    'orders-applied': { count: number; source: 'poll' | 'submit' };
    'host-catchup-wait': {
        /** Deferred queue non-empty — block further local submits until flushed. */
        blocking: boolean;
        /** Heartbeat polls spent waiting while paused with a deferred POST. */
        stuckHeartbeats: number;
        hostTick: number;
        targetTick: number | null;
        queuedCount: number;
    };
    /**
     * Host: local sim is 10s+ ahead of the last acknowledged completed tick and paused for
     * parallel orders — hold new orders until persist ACK catches up (plaque stays Your Turn).
     */
    'host-persist-backlog': {
        blocking: boolean;
        acknowledgedCompletedTick: number;
        engineTick: number;
    };
    /**
     * Host: save queue state (unacked order rows + pending pause snapshots, queued and in flight).
     * Re-emitted every `HOST_PERSIST_QUEUE_REEMIT_MS` while `depth > 0` so age-based UI can update.
     */
    'host-persist-queue': {
        depth: number;
        oldestUnackedAgeMs: number;
    };
    /** Non-host: polls while paused for orders and `waiting_for_host` (battle UI gating + stall resync). */
    'waiting-for-host-poll-streak': { streak: number };
    /**
     * Reaction claim bookkeeping changed (a claim sent, heard, accepted, rejected or given up on) or the mesh link
     * to the host went up/down. `planeId` is null for a link change. Re-read the getters, do not trust the payload.
     */
    'reaction-claims-changed': { planeId: string | null };
};

export type BattleNetListener<K extends keyof BattleNetEventMap> = (payload: BattleNetEventMap[K]) => void;
export type BattleNetUnsub = () => void;

/** Options for {@link BattleNet.submitOrder}. */
export type SubmitOrderOptions = {
    /** Non-host in-place ITS commit: engine already reflects the order; POST/defer only. */
    skipLocalApply?: boolean;
    /** Optional commit token for in-place commit path during preview. */
    token?: CanonicalToken | null;
};

export type PersistHostCyclesSnapshot = {
    tick: number;
    state: SerializedGameState;
    checkpointFingerprint?: string;
    checkpointFingerprintPaused?: boolean;
};

export type PersistHostCyclesOrder = {
    atTick: number;
    order: BattleOrder;
    idHash?: string;
    finalized?: boolean;
    /** Player the row belongs to when the host relays a joiner's order; omitted means the host. */
    playerId?: string;
};

export type PersistHostCyclesBody = {
    playerId: string;
    snapshot?: PersistHostCyclesSnapshot;
    orders: PersistHostCyclesOrder[];
    mergeBatchTicks: number[];
};

export type PersistHostCyclesResult = {
    accepted: boolean;
    acceptedIdHashes: string[];
    rejectedReason?: string;
    rejectedIdHash?: string;
    maxAllowedTick?: number;
    minAllowedTick?: number;
    hostTick?: number;
    hostFingerprint?: string | null;
    snapshotTick?: number;
    mergedTicks?: number[];
};

export interface BattleApi {
    appendBattleOrder(
        lobbyId: string,
        gameId: string,
        body: { playerId: string; atTick: number; order: BattleOrder; idHash?: string; finalized?: boolean },
    ): Promise<{
        accepted: boolean;
        idHash: string;
        rejectedReason?: string;
        maxAllowedTick?: number;
        minAllowedTick?: number;
        hostTick?: number;
        hostFingerprint?: string | null;
    }>;
    /** Host-only claim record (Step 15). Optional so partial API stubs keep compiling; BattleNet treats missing as failure. */
    appendReactionClaim?(
        lobbyId: string,
        gameId: string,
        body: { hostPlayerId: string; playerId: string; atTick: number; planeId: string; unitId: string },
    ): Promise<{ success: boolean; idHash: string | null; rejectedReason?: string }>;
    /** Host-only admin command record. Optional so partial API stubs keep compiling; BattleNet treats missing as failure. */
    appendAdminCommand?(
        lobbyId: string,
        gameId: string,
        body: { hostPlayerId: string; issuerPlayerId: string; commandId: string; atTick: number; command: AdminCommand },
    ): Promise<{
        success: boolean;
        idHash: string | null;
        atTick: number | null;
        alreadyRecorded?: boolean;
        rejectedReason?: string;
    }>;
    persistHostCycles(
        lobbyId: string,
        gameId: string,
        body: PersistHostCyclesBody,
    ): Promise<PersistHostCyclesResult>;
    getBattleOrdersRange(
        lobbyId: string,
        gameId: string,
        params: { playerId: string; sinceTick?: number; untilTick?: number },
    ): Promise<{ orders: Array<{ atTick: number; playerId: string; order: BattleOrder; idHash: string }> }>;
    getBattleSnapshot(
        lobbyId: string,
        gameId: string,
        params: { playerId: string; atTick?: number },
    ): Promise<{ tick: number; state: SerializedGameState; synchash: string | null } | null>;
    getBattleHeartbeat(
        lobbyId: string,
        gameId: string,
        playerId: string,
        opts?: { gameTick?: number; includePastApplied?: boolean },
    ): Promise<{
        hostTick: number | null;
        hostFingerprint: string | null;
        latestServerGameTick?: number | null;
        latestServerGameHash?: string | null;
        gameTick?: number | null;
        gameHash?: string | null;
        /** Dual fingerprint echo (preferred): row for the `?gameTick=N` the client sent. */
        requestedGameTick?: number | null;
        requestedGameHash?: string | null;
        requestedGamePaused?: boolean | null;
        pendingOrders?: Array<Record<string, unknown>>;
        appliedOrdersAtTick?: { atTick: number | null; orders: Array<Record<string, unknown>> };
        /** Same rows as `appliedOrders` on GET /orders for `sinceTick = gameTick + 1` when behind-host slice is enabled. */
        pastAppliedActions?: Array<Record<string, unknown>> | null;
        ordersTipTick: number | null;
        ordersRecordCount?: number | null;
        /** Parallel order batch tick when paused; legacy alias for some payloads: {@link pausedAtTick}. */
        orderBatchAtTick?: number | null;
        pausedAtTick: number | null;
        expectingFromPlayerIds: string[] | null;
        initialFingerprint: string | null;
        heartbeatSeq?: number | null;
        hostPaused?: boolean | null;
        fingerprintTailTick?: number | null;
        fingerprintTailFingerprint?: string | null;
    }>;
    mergeBattleAppliedOrders(
        lobbyId: string,
        gameId: string,
        body: { playerId: string; batchAtTick: number },
    ): Promise<{ success: boolean; merged: number }>;
    saveBattleInitialState(
        lobbyId: string,
        gameId: string,
        body: { playerId: string; state: SerializedGameState; initialFingerprint: string },
    ): Promise<void>;
    getBattleInitialState(
        lobbyId: string,
        gameId: string,
        playerId: string,
    ): Promise<{ state: SerializedGameState; initialFingerprint: string } | null>;
    saveBattleSnapshot(
        lobbyId: string,
        gameId: string,
        body: {
            playerId: string;
            tick: number;
            state: SerializedGameState;
            checkpointFingerprint?: string;
            /** Paired with `checkpointFingerprint` for the co-appended `fingerprints.jsonl` row. */
            checkpointFingerprintPaused?: boolean;
        },
    ): Promise<void | {
        tick?: number;
        hostTick?: number;
        hostFingerprint?: string | null;
        orderBatchAtTick?: number | null;
    }>;
    appendBattleFingerprints(
        lobbyId: string,
        gameId: string,
        body: { playerId: string; records: Array<{ tick: number; fp: string; paused: boolean }> },
    ): Promise<{ appended: number }>;
    getBattleFingerprintsRange(
        lobbyId: string,
        gameId: string,
        params: { playerId: string; fromTick: number; toTick: number },
    ): Promise<{ records: Array<{ tick: number; fp: string; paused: boolean }> }>;
}

export interface BattleNetArgs {
    api: LobbyClient;
    session: BattleSessionHandle;
    isHost: boolean;
    lobbyId: string;
    gameId: string;
    playerId: string;
    /**
     * Optional fast path to peers (WebRTC mesh). Fired after the server accepts one of our orders
     * or (host) merges a batch to applied, so peers poll now instead of on their next timer tick.
     * Only a wake-up hint: orders still come exclusively from the server.
     */
    sendSyncNudge?: (nudge: BattleSyncNudge) => void;
    /**
     * Optional WebRTC link state for the lobby's other players. With every link unbroken since our
     * last completed poll and no nudge since, an ITS pre-action refresh poll is skipped.
     */
    peerLinks?: PeerLinkTracker;
    /** Lobby host's player id (for "is the mesh link to the host up" and to trust only the host's results). */
    hostPlayerId?: string;
    /** Broadcast a Reaction claim hint over the WebRTC mesh (see {@link ReactionClaimMessage}). Must be stable. */
    sendReactionClaimMessage?: (message: ReactionClaimMessage) => void;
    /** Broadcast an admin command hint over the WebRTC mesh (see {@link AdminCommandMessage}). Must be stable. */
    sendAdminCommandMessage?: (message: AdminCommandMessage) => void;
    /**
     * Broadcast an order-sequencing message over the WebRTC mesh (see {@link BattleOrderMeshMessage}).
     * Must be stable. Hints plus the host's sequencing; the server rows stay the durable record.
     */
    sendBattleOrderMessage?: (message: BattleOrderMeshMessage) => void;
    /**
     * Lobby setting "Direct orders" (default true): whether a joiner sends its orders to the host over the mesh.
     * Change it later with `BattleNet.setMeshOrdersEnabled`. The host speaks both paths whatever the value.
     */
    meshOrdersEnabled?: boolean;
}

/** One order row of a closed batch, as the host applied it. */
export type MeshOrderRow = { atTick: number; playerId: string; idHash: string; order: BattleOrder; finalized: boolean };
export const MESH_ORDER_REJECT_REASONS = ['bad_id_hash', 'not_open_yet', 'tick_in_past', 'not_waiter', 'not_unit_owner'] as const;
export type MeshOrderRejectReason = (typeof MESH_ORDER_REJECT_REASONS)[number];
/** Mesh event `battle_order`: joiner orders to the host, the host's verdicts, and its batch-closed broadcasts. */
export type BattleOrderMeshMessage =
    | { kind: 'battle-order'; atTick: number; idHash: string; order: BattleOrder; finalized: boolean }
    | { kind: 'battle-order-result'; idHash: string; atTick: number; accepted: boolean; reason?: MeshOrderRejectReason }
    | { kind: 'battle-batch-closed'; atTick: number; rows: MeshOrderRow[]; fingerprintTick: number; fingerprint: string | null };

/**
 * Peer-to-peer "poll the server now" hint. Carries no order data. Sent after every server change a
 * peer causes: an accepted order, a host merge, or a host pause checkpoint (new pause plane).
 */
export type BattleSyncNudge = {
    kind: BattleSyncNudgeKind;
    atTick: number;
};

export const BATTLE_SYNC_NUDGE_KINDS = ['order-appended', 'batch-merged', 'checkpoint-saved'] as const;
export type BattleSyncNudgeKind = (typeof BATTLE_SYNC_NUDGE_KINDS)[number];

export type BattleNetPollOnceOptions = {
    /**
     * When true (default false), bypass debug-freeze suppression for heartbeat HTTP and the
     * minimum spacing between heartbeat GETs (diagnostics only).
     */
    forceHttp?: boolean;
    /** Who invoked `BattleNet.pollOnce` (poll loop timer vs `visibilitychange` vs ITS pre-action). */
    pollSource?: 'timer' | 'visibility' | 'its-refresh' | 'peer-nudge';
    /** Skip the minimum spacing between heartbeat GETs (peer nudges; coalesced by {@link PollLoop}). */
    bypassThrottle?: boolean;
};

export type BattleHeartbeatApiResult = Awaited<ReturnType<BattleApi['getBattleHeartbeat']>>;

/** Non-host: fields derived from heartbeat that define the server "pause plane" for transition detection. */
export type NonHostHbPausePlaneSnap = {
    hostPaused: boolean;
    hostTick: number;
    hostFingerprint: string | null;
    orderBatchAtTick: number | null;
    expectingFromPlayerIds: string[] | null;
};

export type BattleNetFactoryArgs = Omit<BattleNetArgs, 'isHost'>;
