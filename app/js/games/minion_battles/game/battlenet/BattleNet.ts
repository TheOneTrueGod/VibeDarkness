import type { LobbyClient } from '../../../../LobbyClient';
import { traceBattleHeartbeatLine } from '../../../../battleHeartbeatTrace';
import { logToLobbyLog, logToLobbyLogBattleSync } from '../../../../lobbyLog';
import type { BattleOrder, SerializedGameState } from '../types';
import type { CanonicalToken } from './canonicalToken';
import { isCanonicalTokenCurrent } from './canonicalToken';
import { hashOrderId } from './helpers/orderHashing';
import { summarizeRemoteWireRowsForLog } from './helpers/orderWireLogSummary';
import { assertNever, getTimelineKind } from '../interaction/simTimeline';
import { BattleEventBus } from './BattleEventBus';
import { SyncStatusController } from './SyncStatusController';
import { HeartbeatHttp } from './HeartbeatHttp';
import { HeartbeatState } from './HeartbeatState';
import { FingerprintBatcher } from './FingerprintBatcher';
import { SnapshotPersistence } from './SnapshotPersistence';
import { HostPersistQueue } from './HostPersistQueue';
import { setUserStateUploadHold } from './userStateBatchQueue';
import type { HostPersistEnvelope, HostPersistSendResult, HostPersistWindow } from './HostPersistQueue';
import { OrderQueueController } from './OrderQueueController';
import { SyncReconciler } from './SyncReconciler';
import { HeartbeatTerminalReconciler } from './HeartbeatTerminalReconciler';
import { HostAnchorWaitController } from './HostAnchorWaitController';
import { RecoveryCoordinator } from './RecoveryCoordinator';
import { PollLoop } from './PollLoop';
import type { BattleNetContext } from './BattleNetContext';
import {
	BATTLE_NET_WAITING_HOST_PAUSED_STALL_MS,
	BATTLE_NET_BEHIND_HOST_TICKS_THRESHOLD,
	BATTLE_NET_DEFERRED_FORCE_FLUSH_POLLS,
	BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_GAP,
	BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_POLLS,
	BATTLE_NET_STUCK_PAUSED_RESYNC_POLLS,
	ITS_PRE_ACTION_POLL_TIMEOUT_MS,
	ITS_REFRESH_SKIP_MAX_POLL_AGE_MS,
	BATTLE_NET_STRUCTURAL_DIVERGENCE_GRACE_MS,
	BATTLE_NET_MAX_DEFERRED_ORDERS,
	HOST_PERSIST_QUEUE_REEMIT_MS,
} from './constants';
import type { PeerLinkTracker } from './PeerLinkTracker';
import { isAppendAtTickAccepted, isHostPlayaheadOverCap, maxAllowedAppendTick } from './hostPersistWindow';
import { buildReactionClaimOrder } from '../reactions/claimOrder';
import { ReactionClaimController } from './ReactionClaimController';
import { AdminCommandController, type AdminCommandRecordOutcome } from './AdminCommandController';
import { MeshOrderSequencer } from './MeshOrderSequencer';
import { MeshOrderFollower } from './MeshOrderFollower';
import { buildAdminCommandOrder } from '../admin/adminCommandTypes';
import type { AdminCommand } from '../admin/adminCommandTypes';
import type { WaitingForOrders } from '../types';
import type {
	ApplyRemoteOrdersResult,
	BattleSessionHandle,
	BattleNetEventMap,
	BattleNetListener as Listener,
	BattleNetUnsub as Unsub,
	BattleApi,
	BattleNetArgs,
	BattleNetPollOnceOptions,
	BattleSyncNudge,
	ReactionClaimEntry,
	ReactionClaimMessage,
	ReactionClaimState,
	AdminCommandEntry,
	AdminCommandMessage,
	BattleOrderMeshMessage,
	MeshOrderRow,
	RemoteOrderWireRow,
	BattleHeartbeatApiResult,
	BattleNetFactoryArgs,
	SubmitOrderOptions,
	PersistHostCyclesSnapshot,
	PersistHostCyclesResult,
	CommittedOrderPersist,
} from './types';

export {
	BATTLE_NET_T1_WAITING_POLLS,
	BATTLE_NET_T2_RESYNC_POLLS,
	BATTLE_NET_WAITING_HOST_UI_SHOW_POLLS,
	BATTLE_NET_WAITING_HOST_UI_FORCE_RESYNC_POLLS,
	BATTLE_NET_WAITING_HOST_PAUSED_STALL_MS,
	HOST_ANCHOR_WAIT_SHOW_MS,
	HOST_ANCHOR_RESYNC_MS,
	BATTLE_NET_BEHIND_HOST_TICKS_THRESHOLD,
	BATTLE_NET_MAX_DEFERRED_ORDERS,
	BATTLE_NET_DEFERRED_FORCE_FLUSH_POLLS,
	BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_GAP,
	BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_POLLS,
	BATTLE_NET_STUCK_PAUSED_RESYNC_POLLS,
	BATTLE_NET_STRUCTURAL_DIVERGENCE_GRACE_MS,
} from './constants';
export type {
	ApplyRemoteOrdersResult,
	BattleSessionHandle,
	BattleNetSyncTerminalStatus,
	BattleNetPollOnceOptions,
	BattleNetFactoryArgs,
	BattleSyncNudge,
	ReactionClaimEntry,
	ReactionClaimMessage,
	ReactionClaimState,
	AdminCommandEntry,
	AdminCommandMessage,
	AdminCommandStatus,
	LoadFromSnapshotOpts,
	LocalSyncAnomalyContext,
	RemoteOrderWireRow,
	SubmitOrderOptions,
} from './types';

/** Monotonic id for `traceBattleHeartbeatLine` (`heartbeatTraceInstanceId`). */
let battleHeartbeatTraceInstanceSeq = 0;

export class BattleNet implements BattleNetContext {
	readonly api: BattleApi;
	readonly session: BattleSessionHandle;
	readonly isHost: boolean;
	readonly lobbyId: string;
	readonly gameId: string;
	readonly playerId: string;
	/** Correlates all `traceBattleHeartbeatLine` rows for this `BattleNet` instance. */
	readonly heartbeatTraceInstanceId = ++battleHeartbeatTraceInstanceSeq;

	readonly events: BattleEventBus = new BattleEventBus();
	private readonly syncStatusController: SyncStatusController = new SyncStatusController(this.events);
	readonly heartbeatState: HeartbeatState = new HeartbeatState();
	readonly heartbeatHttp: HeartbeatHttp;
	readonly fingerprintBatcher: FingerprintBatcher;
	readonly snapshotPersistence: SnapshotPersistence;
	readonly orderQueue: OrderQueueController;
	readonly syncReconciler: SyncReconciler;
	private readonly heartbeatTerminalReconciler: HeartbeatTerminalReconciler;
	readonly hostAnchorWait: HostAnchorWaitController;
	readonly recovery: RecoveryCoordinator;
	readonly pollLoop: PollLoop;

	/** Host appends not yet accepted for this `atTick` (idHash → batch tick). Merge no-ops until empty. */
	private readonly hostUnackedAppends = new Map<string, number>();
	/**
	 * Host: the single save pipe (order rows + pause snapshots). One HTTP save in flight, deduped by idHash,
	 * causal tick order. Null for guests. {@link hostUnackedAppends} and the deferred rows stay the source for
	 * merge gating; they are kept in sync by the send handler ({@link sendHostPersistEnvelope}) rather than
	 * derived from the queue.
	 */
	private readonly hostPersistQueue: HostPersistQueue<
		BattleOrder,
		PersistHostCyclesSnapshot,
		CanonicalToken | null | undefined
	> | null;
	/** idHashes currently queued or in flight in {@link hostPersistQueue} (flush skips them). */
	private readonly hostQueuedRowKeys = new Set<string>();
	private hostPersistQueueTimer: ReturnType<typeof setInterval> | null = null;
	/** Parallel-batch ticks whose merge was skipped until appends land. */
	private readonly pendingMergeTicks = new Set<number>();
	/** Optional peer fast path (see {@link BattleNetArgs.sendSyncNudge}). */
	private readonly sendSyncNudgeFn: ((nudge: BattleSyncNudge) => void) | null;
	/** Optional peer WebRTC link state (see {@link BattleNetArgs.peerLinks}). */
	private readonly peerLinks: PeerLinkTracker | null;
	/** Lobby host's player id, when known (see {@link BattleNetArgs.hostPlayerId}). */
	private readonly hostPlayerId: string | null;
	/** Co-op Reaction claim hints and state (Step 16). */
	private readonly reactionClaims: ReactionClaimController;
	/** Admin command hints, host decisions and plane holds (Design D3, `AdminCommandController`). */
	private readonly adminCommands: AdminCommandController;
	/** Optional mesh sender for `battle_order` messages (see {@link BattleNetArgs.sendBattleOrderMessage}). */
	private readonly sendBattleOrderFn: ((message: BattleOrderMeshMessage) => void) | null;
	/**
	 * Mesh orders, host side (plan `docs/plans/mesh-orders-host-sequencer.md`): judges joiners' mesh orders and
	 * broadcasts batch-closed. Null on joiners.
	 */
	private readonly meshSequencer: MeshOrderSequencer | null;
	/** Mesh orders, joiner side: sends orders to the host and holds pauses for its batch-closed. Null on the host. */
	private readonly meshFollower: MeshOrderFollower | null;
	/** Lobby setting "Direct orders" (see {@link setMeshOrdersEnabled}). */
	private meshOrdersEnabled: boolean;
	/** Last {@link isHostLinkUsableForOrders} reported to {@link meshFollower} (peer-link callbacks fire for every peer). */
	private lastHostOrderLinkUp = false;
	/**
	 * Joiner: idHashes of mesh rows re-sent over HTTP that the server has not settled yet. The host may already hold
	 * them, so whichever path posts them (first POST, deferred flush, watchdog retry), `tick_in_past` is only logged.
	 */
	private readonly unsettledMeshResends = new Set<string>();
	/** Joiner: ITS preview state seen last, so {@link MeshOrderFollower.handlePreviewEnded} runs once per preview. */
	private meshPreviewWasActive = false;
	/** `orders-applied` source while the follower applies the joiner's own submit. */
	private meshApplySource: 'poll' | 'submit' = 'poll';

	/** {@link BattleNetContext} requires the controllers as a public surface for siblings. */
	get syncStatus(): SyncStatusController {
		return this.syncStatusController;
	}

	get isRecovering(): boolean {
		return this.recovery.isRecovering;
	}

	// PollLoop bridge accessors for legacy in-class callers (pollOnce body, watchdog branches).
	private get heartbeatPollSeq(): number {
		return this.pollLoop.heartbeatPollSeq;
	}
	private set heartbeatPollSeq(v: number) {
		this.pollLoop.heartbeatPollSeq = v;
	}
	private get isPolling(): boolean {
		return this.pollLoop.isPolling;
	}
	private set isPolling(v: boolean) {
		this.pollLoop.isPolling = v;
	}
	private get waitingForHostUiPollStreak(): number {
		return this.pollLoop.waitingForHostUiPollStreak;
	}
	private set waitingForHostUiPollStreak(v: number) {
		this.pollLoop.waitingForHostUiPollStreak = v;
	}
	// HostAnchorWaitController bridge accessors for legacy in-class callers.
	private get previouslySyncedAtTick(): number | null {
		return this.hostAnchorWait.getPreviouslySyncedAtTick();
	}
	private set previouslySyncedAtTick(v: number | null) {
		this.hostAnchorWait.setPreviouslySyncedAtTick(v);
	}
	private get hostAnchorWaitStartedAtMs(): number | null {
		return this.hostAnchorWait.getHostAnchorWaitStartedAtMs();
	}
	private set hostAnchorWaitStartedAtMs(v: number | null) {
		this.hostAnchorWait.setHostAnchorWaitStartedAtMs(v);
	}
	private get hostAnchorResyncEmittedForCurrentStall(): boolean {
		return this.hostAnchorWait.getHostAnchorResyncEmittedForCurrentStall();
	}
	private set hostAnchorResyncEmittedForCurrentStall(v: boolean) {
		this.hostAnchorWait.setHostAnchorResyncEmittedForCurrentStall(v);
	}
	constructor(args: BattleNetArgs) {
		this.api = args.api as unknown as BattleApi;
		this.session = args.session;
		this.isHost = args.isHost;
		this.lobbyId = args.lobbyId;
		this.gameId = args.gameId;
		this.playerId = args.playerId;
		this.sendSyncNudgeFn = args.sendSyncNudge ?? null;
		this.peerLinks = args.peerLinks ?? null;
		this.hostPlayerId = args.hostPlayerId ?? null;
		this.reactionClaims = new ReactionClaimController({
			isHost: this.isHost,
			playerId: this.playerId,
			hostPlayerId: this.hostPlayerId,
			session: this.session,
			send: args.sendReactionClaimMessage ?? null,
			isHostLinkUp: () => this.isHostLinkUp(),
			recordClaim: (claim) => this.recordReactionClaim(claim),
			requestResync: (reason) => this.requestResync(reason),
			onChanged: (planeId) => this.emit('reaction-claims-changed', { planeId }),
		});
		this.adminCommands = new AdminCommandController({
			isHost: this.isHost,
			playerId: this.playerId,
			hostPlayerId: this.hostPlayerId,
			session: this.session,
			send: args.sendAdminCommandMessage ?? null,
			isHostLinkUp: () => this.isHostLinkUp(),
			recordCommand: (req) => this.recordAdminCommand(req),
			requestResync: (reason) => this.requestResync(reason),
			onChanged: (commandId) => this.emit('admin-commands-changed', { commandId }),
		});
		this.sendBattleOrderFn = args.sendBattleOrderMessage ?? null;
		this.meshOrdersEnabled = args.meshOrdersEnabled ?? true;
		this.meshSequencer = this.isHost
			? new MeshOrderSequencer({
					playerId: this.playerId,
					session: this.session,
					send: this.sendBattleOrderFn,
					isAlreadyApplied: (idHash) => this.appliedOrderIdHashes.has(idHash),
					applyRow: (row) => this.applyRelayedMeshRow(row),
					persistRelayedRow: (row) => this.persistRelayedMeshRow(row),
					log: (message, context) => this.logMeshLine(message, context),
				})
			: null;
		this.meshFollower = !this.isHost
			? new MeshOrderFollower({
					playerId: this.playerId,
					hostPlayerId: this.hostPlayerId,
					session: this.session,
					send: this.sendBattleOrderFn,
					isSequenced: () => this.isMeshSequenced(),
					applyRows: (rows) => this.applyMeshRowsOnFollower(rows),
					isApplied: (idHash) => this.appliedOrderIdHashes.has(idHash),
					postViaHttp: (row, opts) => this.postMeshRowViaHttp(row, opts.resend),
					forcePoll: () => this.forceMeshFallbackPoll(),
					requestResync: (reason) => this.requestResync(reason),
					log: (message, context) => this.logMeshLine(message, context),
				})
			: null;
		this.meshFollower?.setOrdersEnabled(this.meshOrdersEnabled);
		this.peerLinks?.subscribe(() => {
			this.emit('reaction-claims-changed', { planeId: null });
			// The host link gates canIssueAdminCommands().
			this.emit('admin-commands-changed', { commandId: null });
			// Mesh orders: a joiner falls back to HTTP the moment the host link drops.
			this.noteHostLinkMaybeChanged();
		});
		this.heartbeatState.setHostTickChangeListener((prev, next) => this.logHostTailChange(prev, next));
		this.heartbeatHttp = new HeartbeatHttp({
			api: this.api,
			lobbyId: this.lobbyId,
			gameId: this.gameId,
			playerId: this.playerId,
			heartbeatTraceInstanceId: this.heartbeatTraceInstanceId,
		});
		this.fingerprintBatcher = new FingerprintBatcher({
			api: this.api,
			isHost: this.isHost,
			lobbyId: this.lobbyId,
			gameId: this.gameId,
			playerId: this.playerId,
			// Without this the batcher compared every token to epoch 0, so after the first ITS
			// restore bumped the epoch the host dropped every running-tick fingerprint (lobby DA8A43).
			getCurrentEngineEpoch: () => this.session.getTimeline?.()?.engineEpoch ?? 0,
		});
		this.snapshotPersistence = new SnapshotPersistence({
			api: this.api,
			session: this.session,
			isHost: this.isHost,
			lobbyId: this.lobbyId,
			gameId: this.gameId,
			playerId: this.playerId,
			requestResync: (reason) => this.requestResync(reason),
			onPauseSnapshotAck: (info) => {
				if (typeof info.hostTick === 'number' && !Number.isNaN(info.hostTick)) {
					this.heartbeatState.updateHeartbeatFromAppendResponse({
						hostTick: info.hostTick,
						hostFingerprint: info.hostFingerprint,
						orderBatchAtTick: info.orderBatchAtTick,
					});
				}
				// New pause plane on the server: peers poll now (and know their next refresh may be skipped).
				this.sendSyncNudge('checkpoint-saved', info.tick);
				this.emitHostPersistBacklogState();
				this.hostPersistQueue?.notifyWindowChanged();
			},
			enqueueSnapshot: this.isHost
				? (item): Promise<boolean> =>
						this.hostPersistQueue?.enqueueSnapshot({
							tick: item.tick,
							payload: item.payload,
							token: item.token,
							orderBatchAtTick: item.orderBatchAtTick,
						}) ?? Promise.resolve(false)
				: undefined,
		});
		if (this.isHost) {
			this.hostPersistQueue = new HostPersistQueue({
				send: (envelope) => this.sendHostPersistEnvelope(envelope),
				getWindow: () => this.getHostQueueWindow(),
			});
			this.hostPersistQueue.onChange(() => this.emitHostPersistQueueState());
			// Debug user-state uploads yield to game saves while the host queue is non-empty.
			const queue = this.hostPersistQueue;
			this.unregisterUserStateHold = setUserStateUploadHold(() => queue.getDepth() > 0);
		} else {
			this.hostPersistQueue = null;
		}
		this.syncReconciler = new SyncReconciler(this as unknown as BattleNetContext);
		this.heartbeatTerminalReconciler = new HeartbeatTerminalReconciler(this);
		this.orderQueue = new OrderQueueController(this);
		this.orderQueue.setApplyRemoteRows((rows) => this.applyRemoteRows(rows));
		this.hostAnchorWait = new HostAnchorWaitController(this);
		this.hostAnchorWait.bindSiblings({
			orderQueue: this.orderQueue,
			syncReconciler: this.syncReconciler,
		});
		this.recovery = new RecoveryCoordinator(this);
		this.recovery.bindSiblings({
			orderQueue: this.orderQueue,
			syncReconciler: this.syncReconciler,
		});
		this.pollLoop = new PollLoop(this);
		this.pollLoop.bindSiblings({
			orderQueue: this.orderQueue,
			syncReconciler: this.syncReconciler,
			pollOnce: (opts) => this.pollOnce(opts),
		});
		this.lastHostOrderLinkUp = this.isHostLinkUsableForOrders();
	}

	start(): void {
		this.pollLoop.start();
	}

	private unregisterUserStateHold: (() => void) | null = null;

	stop(): void {
		this.pollLoop.stop();
		this.adminCommands.dispose();
		// Mesh orders: drop the follower's result timers so a stopped battle never falls back to an HTTP POST.
		this.meshFollower?.resetForRecovery();
		this.unregisterUserStateHold?.();
		this.unregisterUserStateHold = null;
		if (this.hostPersistQueueTimer != null) {
			clearInterval(this.hostPersistQueueTimer);
			this.hostPersistQueueTimer = null;
		}
	}

	/**
	 * A peer told us the server just accepted an order or merged a batch: poll now. The poll is the
	 * only thing a nudge does, so a lost, duplicated or forged nudge costs at most one heartbeat GET.
	 */
	handlePeerSyncNudge(fromPlayerId: string, nudge: BattleSyncNudge): void {
		if (fromPlayerId === this.playerId) {
			return;
		}
		traceBattleHeartbeatLine('peer sync nudge received', {
			traceInstanceId: this.heartbeatTraceInstanceId,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			fromPlayerId,
			kind: nudge.kind,
			atTick: nudge.atTick,
		});
		this.pollLoop.notePeerNudge();
		this.pollLoop.requestNudgePoll();
	}

	/**
	 * True when a forced pre-action poll cannot learn anything: every peer's link has been unbroken
	 * since a recent completed poll started, and no peer has nudged since. Peers nudge after every
	 * server change they cause, so that poll already saw the server as it is now.
	 */
	private canSkipTargetingPreviewRefresh(nowMs: number = Date.now()): boolean {
		if (this.peerLinks == null || this.isRecovering) {
			return false;
		}
		const { allNudgesPolled, pollStartedAtMs } = this.pollLoop.getNudgeCoverage();
		if (!allNudgesPolled || pollStartedAtMs == null) {
			return false;
		}
		if (nowMs - pollStartedAtMs > ITS_REFRESH_SKIP_MAX_POLL_AGE_MS) {
			return false;
		}
		return this.peerLinks.allLinkedSince(pollStartedAtMs);
	}

	private sendSyncNudge(kind: BattleSyncNudge['kind'], atTick: number): void {
		if (this.sendSyncNudgeFn == null) {
			return;
		}
		try {
			this.sendSyncNudgeFn({ kind, atTick });
		} catch (err) {
			console.warn('[BattleNet] sendSyncNudge failed', err);
		}
	}

	on<K extends keyof BattleNetEventMap>(event: K, cb: Listener<K>): Unsub {
		return this.events.on(event, cb);
	}

	off<K extends keyof BattleNetEventMap>(event: K, cb: Listener<K>): void {
		this.events.off(event, cb);
	}

	/**
	 * Local player order sync pipeline (optimistic submit vs server `orders.jsonl`).
	 * Delegates to {@link OrderQueueController.getOrderSyncSummary}.
	 */
	getOrderSyncSummary(): { queued: number; sending: number } {
		return this.orderQueue.getOrderSyncSummary();
	}

	hasDeferredOrderFor(unitId: string, atTick: number): boolean {
		return this.orderQueue.hasDeferredOrderFor(unitId, atTick);
	}

	// Accessors that bridge legacy field-style access from the bigger order-flow methods
	// (submitOrder/persistOrder/flushDeferredOrdersUpTo/...) to the controller until those
	// methods are themselves moved in `slim_and_cleanup`.
	private get deferredLocalOrders() {
		return this.orderQueue.getDeferredLocalOrders();
	}
	private set deferredLocalOrders(next: ReturnType<OrderQueueController['getDeferredLocalOrders']>) {
		this.orderQueue.replaceDeferredLocalOrders(next);
	}
	private get appliedOrderIdHashes() {
		return this.orderQueue.getAppliedOrderIdHashes();
	}
	private get ourOrdersAwaitingServerRange() {
		return this.orderQueue.getOurOrdersAwaitingServerRange();
	}
	private get serverRangeConfirmedOurOrderHashes() {
		return this.orderQueue.getServerRangeConfirmedOurOrderHashes();
	}
	private get lastOrderFetchSince(): number {
		return this.orderQueue.getLastOrderFetchSince();
	}
	private set lastOrderFetchSince(v: number) {
		this.orderQueue.setLastOrderFetchSince(v);
	}
	private get lastSeenOrdersRecordCount(): number {
		return this.orderQueue.getLastSeenOrdersRecordCount();
	}
	private set lastSeenOrdersRecordCount(v: number) {
		this.orderQueue.setLastSeenOrdersRecordCount(v);
	}
	private get hostCatchupHeartbeatStreak(): number {
		return this.orderQueue.getHostCatchupHeartbeatStreak();
	}
	private set hostCatchupHeartbeatStreak(v: number) {
		this.orderQueue.setHostCatchupHeartbeatStreak(v);
	}

	/**
	 * Non-host: first `(hostTick, localTick)` snapshot when `localTick > hostTick` (optimistic playahead window),
	 * plus wall time when that window opened (structural-divergence grace).
	 * Cleared when the tail catches up, alignment is proved, or desync recovery runs.
	 */
	private nonHostOptimisticPlayaheadAnchor: {
		hostTick: number;
		localTick: number;
		startedAtMs: number;
	} | null = null;
	/** Reentrancy guard for {@link flushDeferredOrdersUpTo} (poll vs pause-snapshot ACK). */
	private isFlushingDeferredOrders = false;
	/** Non-host: wall-clock stall detection while `waiting_for_host` + paused for parallel orders. */
	private waitingForHostPausedStallSinceMs: number | null = null;
	private waitingForHostPausedStallMaterialKey: string | null = null;
	/** One-shot dedup for {@link maybeImmediateAlignWhenHostExpectsLocalPlayer} skip logs (500 ms poll loop). */
	private immediateAlignSkipLogKey: string | null = null;
	/**
	 * One-shot dedup for {@link maybeLogPausePlaneStructuralDivergence}: the host `orderBatchAtTick`
	 * already logged for, so an unchanged pause plane does not re-log every poll. Cleared on recovery entry.
	 */
	private structuralDivergenceLoggedForBatch: number | null = null;

	/**
	 * Non-host: consecutive polls where the host advanced (material change or new order records)
	 * while we're paused for parallel orders AND `hostTick - engineTick` exceeds
	 * {@link BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_GAP}. When this reaches
	 * {@link BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_POLLS}, a full order rescan is forced. After the
	 * rescan, if the streak keeps growing for {@link BATTLE_NET_STUCK_PAUSED_RESYNC_POLLS} more
	 * polls without local engine progress, escalate to `requestResync('stuck-paused-host-ahead')`.
	 */
	private stuckPausedHostAheadPollStreak = 0;
	/** Last engineTick observed by the stuck-paused detector (reset when the streak resets). */
	private stuckPausedHostAheadPrevEngineTick: number | null = null;
	/** True once we've forced a catch-up rescan for the current stall (latched until streak resets). */
	private stuckPausedHostAheadRescanDone = false;
	/** Polls observed after rescan still meeting the stuck conditions (drives resync escalation). */
	private stuckPausedHostAheadPostRescanPolls = 0;
	/**
	 * Non-host: after observing post-merge `engineTick < hostTick` while paused for parallel orders,
	 * keep `includePastApplied` on subsequent heartbeats until catch-up / recovery clears this.
	 */
	private nonHostPastAppliedHeartbeatLatch = false;

	/**
	 * Session {@link BattleSessionHandle.applyRemoteOrders} is authoritative for dedupe; merge its
	 * outcome into {@link appliedOrderIdHashes} so we never orphan hashes for rows the session skipped.
	 */
	private registerAppliedOrderHashesFromRemoteApplyResult(result: ApplyRemoteOrdersResult): void {
		for (const k of result.newlyAppliedKeys) {
			this.appliedOrderIdHashes.add(k);
		}
		for (const k of result.skippedKeys) {
			this.appliedOrderIdHashes.add(k);
		}
	}

	/**
	 * True when {@link submitOrder} is not blocked by recovery or post-resync ack gates.
	 * Shared with interactive targeting in-place commit (`wouldCommitInPlace`).
	 */
	isOrderSubmitPathAvailable(): boolean {
		return !this.isRecovering && !this.syncStatusController.isAwaitingUserAck();
	}

	/**
	 * True when `atTick` is still a valid server order batch (strictly after host last-completed,
	 * and not behind heartbeat `orderBatchAtTick` when known). Lobby F6E500.
	 */
	isOrderBatchTickSubmittable(atTick: number): boolean {
		const hostTick = this.latestHeartbeatHostTick;
		if (hostTick >= 0 && atTick <= hostTick) {
			return false;
		}
		const orderBatch = this.latestHeartbeatPausedAtTick;
		if (orderBatch != null && atTick < orderBatch) {
			return false;
		}
		return true;
	}

	/** Heartbeat parallel order batch (`orderBatchAtTick` / `pausedAtTick` when host paused). */
	getHeartbeatOrderBatchAtTick(): number | null {
		const batch = this.latestHeartbeatPausedAtTick;
		return batch != null && !Number.isNaN(batch) ? batch : null;
	}

	/** Latest heartbeat host completed tick (non-host catch-up / order-apply gates). */
	getLatestHeartbeatHostTick(): number {
		return this.latestHeartbeatHostTick;
	}

	/**
	 * True when heartbeat does not list waiters, or lists this player.
	 * When the host pause plane only expects other players, local submit/ITS must not start.
	 */
	isLocalPlayerExpectedToAct(): boolean {
		const expecting = this.heartbeatState.getLatestExpectingFromPlayerIds();
		if (!Array.isArray(expecting) || expecting.length === 0) {
			return true;
		}
		return expecting.includes(this.playerId);
	}

	private registerSkipLocalApplyDedupe(idHash: string): void {
		if (this.appliedOrderIdHashes.has(idHash)) {
			return;
		}
		this.appliedOrderIdHashes.add(idHash);
		this.session.seedRemoteOrderDedupeKeys([idHash]);
	}

	async submitOrder(order: BattleOrder, atTick: number, opts?: SubmitOrderOptions): Promise<void> {
		const skipLocalApply = opts?.skipLocalApply === true;
		const token = opts?.token ?? undefined;

		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: atTick,
			severity: 'info',
			gameId: this.gameId,
			message: 'diag: submitOrder entry',
			context: {
				idHash: hashOrderId(this.playerId, atTick, order),
				atTick,
				abilityId: order.abilityId,
				unitId: order.unitId,
				endTurn: order.endTurn === true,
				skipLocalApply,
				isHost: this.isHost,
				isRecovering: this.isRecovering,
				engineTick: this.session.getEngineTick(),
				heartbeatHostTick: this.latestHeartbeatHostTick,
				heartbeatPausedAtTick: this.latestHeartbeatPausedAtTick,
				deferredAtTicks: this.deferredLocalOrders.map((row) => row.atTick),
				meshSequenced: this.isMeshSequenced(),
				its: this.itsDiag(),
			},
		});

		// Check if we're in preview and have no commit token — drop without POST
		const timeline = this.session.getTimeline?.();
		if (timeline?.kind === 'preview' && !token) {
			const idHash = hashOrderId(this.playerId, atTick, order);
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				gameId: this.gameId,
				message: 'diag: submitOrder dropped (preview timeline without commit token)',
				context: {
					idHash,
					atTick,
					abilityId: order.abilityId,
					unitId: order.unitId,
					engineTick: this.session.getEngineTick(),
					its: this.itsDiag(),
				},
			});
			return;
		}

		if (this.isRecovering) {
			const idHash = hashOrderId(this.playerId, atTick, order);
			const whyImmediateSubmitSkipped =
				'submitOrder deferred while recovery active (no immediate POST)';
			if (!this.appliedOrderIdHashes.has(idHash)) {
				if (!this.deferredLocalOrders.some((r) => r.idHash === idHash)) {
					if (skipLocalApply) {
						this.registerSkipLocalApplyDedupe(idHash);
					}
					this.deferLocalOrder(idHash, atTick, order, skipLocalApply);
				}
			}
			this.emitHostCatchupWaitState();
			console.warn('[BattleNet] submitOrder deferred while recovery active', {
				why: whyImmediateSubmitSkipped,
				lobbyId: this.lobbyId,
				gameId: this.gameId,
				atTick,
				unitId: order.unitId,
				abilityId: order.abilityId,
				idHash,
				skipLocalApply,
				queuedDeferredAfter: this.deferredLocalOrders.length,
			});
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				logType: 'desync',
				gameId: this.gameId,
				message: 'submitOrder deferred while recovery active (no immediate POST)',
				context: {
					whyImmediateSubmitSkipped,
					idHash,
					skipLocalApply,
					isHost: this.isHost,
					abilityId: order.abilityId,
					unitId: order.unitId,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					localEngineTick: this.session.getEngineTick(),
					localLatestFingerprintTick: this.session.getLatestFingerprint()?.tick ?? null,
					isPausedForOrderSync: this.session.isPausedForOrderSync(),
					queuedDeferredBeforeSubmit: this.deferredLocalOrders.length,
				},
			});
			logToLobbyLog({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				logType: 'desync',
				gameId: this.gameId,
				message: 'submitOrder deferred while recovery active (no immediate POST)',
				context: {
					why: whyImmediateSubmitSkipped,
					idHash,
					unitId: order.unitId,
					abilityId: order.abilityId,
				},
			});
			return;
		}
		if (this.syncStatusController.isAwaitingUserAck()) {
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'info',
				gameId: this.gameId,
				message: 'submitOrder skipped until user acknowledges post-resync continue',
				context: { abilityId: order.abilityId, unitId: order.unitId },
			});
			return;
		}

		// Mesh orders (joiner, host link up): the order goes to the host over the data channel. This runs before
		// every HTTP gate below (stale batch, expected waiter, ahead-of-heartbeat deferral): a sequenced joiner is
		// routinely ahead of the persisted heartbeat tail, and the host judges the order against its own open plane.
		if (!this.isHost && this.meshFollower != null && this.isMeshSequenced()) {
			this.submitOrderViaMesh(this.meshFollower, order, atTick, skipLocalApply);
			return;
		}

		// Stale pause-plane gate (lobby F6E500): never optimistically apply or POST an order
		// for a batch the host has already completed, or when we are not an expected waiter.
		if (!this.isHost && !this.isOrderBatchTickSubmittable(atTick)) {
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				logType: 'desync',
				gameId: this.gameId,
				message: 'submitOrder blocked: atTick stale vs host pause plane (no local apply / POST)',
				context: {
					atTick,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					latestHeartbeatPausedAtTick: this.latestHeartbeatPausedAtTick,
					abilityId: order.abilityId,
					unitId: order.unitId,
				},
			});
			this.emitRejectedOrderSyncDetail('tick_in_past');
			void this.softAlignAfterStaleOrderBatch('stale-order-batch');
			return;
		}
		if (!this.isHost && !this.isLocalPlayerExpectedToAct()) {
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'info',
				gameId: this.gameId,
				message: 'submitOrder blocked: local player not in heartbeat expectingFromPlayerIds',
				context: {
					atTick,
					expectingFromPlayerIds: this.heartbeatState.getLatestExpectingFromPlayerIds(),
					abilityId: order.abilityId,
					unitId: order.unitId,
				},
			});
			return;
		}

		this.noteEngineTickForDiag('submitOrder');
		const idHash = hashOrderId(this.playerId, atTick, order);
		const localEngineTick = this.session.getEngineTick();
		const localLatestFingerprint = this.session.getLatestFingerprint();
		const localLatestFingerprintTick = localLatestFingerprint?.tick ?? null;
		const effectiveHostTickCandidate =
			this.isHost && localLatestFingerprintTick != null
				? Math.max(this.latestHeartbeatHostTick, localLatestFingerprintTick)
				: null;

		if (!this.isHost && localEngineTick > this.latestHeartbeatHostTick) {
			const heartbeatHostTick = this.latestHeartbeatHostTick;
			const orderBatchHeartbeat = this.latestHeartbeatPausedAtTick;
			const isPausedForOrderSync = this.session.isPausedForOrderSync();
			const pausedAtGate = orderBatchHeartbeat != null && atTick <= orderBatchHeartbeat;
			const hostSlackGate = atTick <= heartbeatHostTick + 2;
			// In-place ITS commit: engine is intentionally ahead of hostTick, but atTick is still the
			// mark batch (hostTick+1 / orderBatchAtTick) and must POST immediately — not queue behind
			// flushDeferredOrdersUpTo while the preview sim unpause runs (lobby 04B5B8).
			const inPlaceMarkBatchPost =
				skipLocalApply &&
				atTick <= heartbeatHostTick + 1 &&
				(pausedAtGate || (isPausedForOrderSync && hostSlackGate));
			if (!inPlaceMarkBatchPost) {
			if (this.appliedOrderIdHashes.has(idHash)) {
				return;
			}
			if (!this.deferredLocalOrders.some((r) => r.idHash === idHash)) {
				if (skipLocalApply) {
					this.registerSkipLocalApplyDedupe(idHash);
				}
				this.deferLocalOrder(idHash, atTick, order, skipLocalApply);
			}
			this.syncStatusController.presentWaitingForHostLocalAheadOfHeartbeat();
			this.emitHostCatchupWaitState();
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'info',
				gameId: this.gameId,
				message: 'submitOrder deferred local apply — client ahead of heartbeat hostTick',
				context: {
					idHash,
					abilityId: order.abilityId,
					unitId: order.unitId,
					atTick,
					localEngineTick,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					queuedDeferredAfter: this.deferredLocalOrders.length,
				},
			});
			return;
			}
		}

		this.ourOrdersAwaitingServerRange.add(idHash);

		// Optimistic local apply *before* POST deferral gates (deferred submits must still
		// queue locally). Host apply-first lives in the host branch after these non-host gates.
		// In-place ITS commit passes skipLocalApply — engine already ran the turn during preview.
		if (!skipLocalApply && !this.appliedOrderIdHashes.has(idHash) && !this.isHost) {
			const applyResult = this.applyRemoteRows([
				{ atTick, order, idHash, playerId: this.playerId },
			]);
			this.registerAppliedOrderHashesFromRemoteApplyResult(applyResult);
			this.appliedOrderIdHashes.add(idHash);
			this.emit('orders-applied', { count: applyResult.newlyAppliedKeys.length, source: 'submit' });
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'info',
				gameId: this.gameId,
				message: 'optimistic local order applied before server confirmation',
				context: {
					idHash,
					abilityId: order.abilityId,
					unitId: order.unitId,
					order,
					isHost: this.isHost,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					localEngineTick,
					localLatestFingerprintTick,
					effectiveHostTickCandidate,
					isPausedForOrderSync: this.session.isPausedForOrderSync(),
					queuedDeferredBeforeSubmit: this.deferredLocalOrders.length,
				},
			});
		}

		if (skipLocalApply && !this.isHost) {
			this.registerSkipLocalApplyDedupe(idHash);
		}

		// Defer only when more than one tick ahead of the host's last completed tick.
		// Orders for `hostTick + 1` (same as current `orderBatchAtTick` when paused) must POST while paused.
		const isPausedForOrderSync = this.session.isPausedForOrderSync();
		const orderBatchHeartbeat = this.latestHeartbeatPausedAtTick;
		const heartbeatHostTick = this.latestHeartbeatHostTick;
		const pausedAtGate = orderBatchHeartbeat != null && atTick <= orderBatchHeartbeat;
		const hostSlackGate = atTick <= heartbeatHostTick + 2;
		const allowImmediatePostForCurrentPauseBatch =
			!this.isHost &&
			isPausedForOrderSync &&
			// Heartbeats can lag while both peers are paused; allow hostTick+2 slack for POST.
			(pausedAtGate || hostSlackGate);
		if (!this.isHost && atTick > heartbeatHostTick + 1 && !allowImmediatePostForCurrentPauseBatch) {
			const tailPlusOne = heartbeatHostTick + 1;
			let whyImmediateSubmitSkipped: string;
			if (!isPausedForOrderSync) {
				whyImmediateSubmitSkipped =
					`atTick=${atTick} > hostTick+1 (${tailPlusOne}) and engine not paused for order sync — POST slack only applies while paused waiting for parallel orders`;
			} else if (orderBatchHeartbeat === null) {
				whyImmediateSubmitSkipped =
					`atTick=${atTick} > hostTick+2 (${heartbeatHostTick + 2}); paused locally but heartbeat has no orderBatch/pausedAtTick (hostTick+2 slack exhausted)`;
			} else {
				whyImmediateSubmitSkipped =
					`atTick=${atTick} outside immediate-post windows: need atTick<=${orderBatchHeartbeat} (order batch) or atTick<=${heartbeatHostTick + 2} (hostTick+2)`;
			}
			this.deferLocalOrder(idHash, atTick, order, true);
			if (isPausedForOrderSync) {
				this.syncStatusController.presentWaitingForHostOptimisticQueued();
			}
			this.emitHostCatchupWaitState();
			console.info('[BattleNet] immediate submit skipped — order queued deferred', {
				why: whyImmediateSubmitSkipped,
				lobbyId: this.lobbyId,
				gameId: this.gameId,
				idHash,
				atTick,
				heartbeatHostTick,
				heartbeatPausedAtTick: orderBatchHeartbeat,
				isPausedForOrderSync,
				pausedAtGate,
				hostSlackGate,
				queuedDeferredAfter: this.deferredLocalOrders.length,
			});
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'info',
				gameId: this.gameId,
				message: 'submitOrder early exit: deferred before POST because order tick is ahead of host',
				context: {
					whyImmediateSubmitSkipped,
					isHost: false,
					idHash,
					abilityId: order.abilityId,
					unitId: order.unitId,
					atTick,
					lastSeenHeartbeatHostTick: heartbeatHostTick,
					maxImmediatePostTick: heartbeatHostTick + 1,
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					localEngineTick,
					localLatestFingerprintTick,
					latestHeartbeatPausedAtTick: orderBatchHeartbeat,
					isPausedForOrderSync,
					pausedAtGate,
					hostSlackGate,
					queuedDeferredAfter: this.deferredLocalOrders.length,
				},
			});
			logToLobbyLog({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'info',
				logType: 'debug',
				gameId: this.gameId,
				message: 'submitOrder deferred until host tick catches up',
				context: {
					isHost: false,
					whyImmediateSubmitSkipped,
					lastSeenHeartbeatHostTick: heartbeatHostTick,
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					queuedAfter: this.deferredLocalOrders.length,
				},
			});
			return;
		}

		// Host: apply locally first so `tryResumeParallel` can unpause without waiting on persist
		// HTTP. Persist asynchronously when the last-seen append window allows; otherwise defer.
		// In-place ITS commit passes skipLocalApply — engine already ran the turn during preview.
		if (this.isHost) {
			this.hostUnackedAppends.set(idHash, atTick);
			if (!skipLocalApply && !this.appliedOrderIdHashes.has(idHash)) {
				this.applyLocalHostSubmitOrder(order, atTick, idHash, {
					localEngineTick,
					localLatestFingerprintTick,
					effectiveHostTickCandidate,
				});
			} else if (skipLocalApply) {
				// The engine already ran this row (no funnel apply): record it for the mesh batch-closed directly.
				this.noteOwnRowInMeshLedger(order, atTick, idHash);
				this.registerSkipLocalApplyDedupe(idHash);
			}
			const appendWindow = this.getHostEnvelopeWindow(this.latestHeartbeatHostTick);
			if (!isAppendAtTickAccepted(atTick, appendWindow.hostTick, appendWindow.orderBatchAtTick)) {
				this.deferLocalOrder(idHash, atTick, order, true);
				this.emitHostCatchupWaitState();
				logToLobbyLogBattleSync({
					lobbyClient: this.api as unknown as LobbyClient,
					lobbyId: this.lobbyId,
					playerId: this.playerId,
					tick: atTick,
					severity: 'info',
					gameId: this.gameId,
					message: 'host submitOrder deferred POST — atTick outside last-seen append window',
					context: {
					its: this.itsDiag(),
						idHash,
						abilityId: order.abilityId,
						unitId: order.unitId,
						atTick,
						lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
						latestHeartbeatPausedAtTick: this.latestHeartbeatPausedAtTick,
						windowHostTick: appendWindow.hostTick,
						windowOrderBatchAtTick: appendWindow.orderBatchAtTick,
						windowSnapshotTick: appendWindow.snapshot?.tick ?? null,
						skipLocalApply,
						queuedDeferredAfter: this.deferredLocalOrders.length,
					},
				});
				return;
			}
			await this.persistOrder(order, atTick, idHash, true);
			return;
		}

		await this.persistOrder(order, atTick, idHash, true);
	}

	async saveInitialState(): Promise<void> {
		return this.snapshotPersistence.saveInitialState();
	}

	async getBattleInitialState(): Promise<{ state: SerializedGameState; initialFingerprint: string } | null> {
		return this.snapshotPersistence.getBattleInitialState();
	}

	requestResync(_reason: string): void {
		if (this.isRecovering) {
			return;
		}
		void this.runDesyncRecovery(_reason);
	}

	/** {@link BattleNetContext.softAlignToHostPausePlane} */
	softAlignToHostPausePlane(reason: string): void {
		void this.softAlignAfterStaleOrderBatch(reason);
	}

	/**
	 * Soft recovery for a stale local order batch (lobby F6E500): reload the latest host
	 * checkpoint and replay orders without the full desync-recovery UI path, when the local
	 * sim still agrees with the host at `hostTick`. Falls back to {@link requestResync} if
	 * bootstrap fails or fingerprints still disagree.
	 */
	private async softAlignAfterStaleOrderBatch(reason: string): Promise<void> {
		if (this.isRecovering) {
			return;
		}
		this.recovery.setIsRecovering(true);
		try {
			const hostTick = this.latestHeartbeatHostTick;
			const hostFp = this.heartbeatState.getLatestHostFingerprint();
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: this.session.getEngineTick(),
				severity: 'info',
				logType: 'desync',
				gameId: this.gameId,
				message: 'softAlignAfterStaleOrderBatch: bootstrap from latest checkpoint',
				context: {
					its: this.itsDiag(),
					reason,
					hostTick,
					hostFingerprintHead: hostFp?.slice(0, 12) ?? null,
					orderBatchAtTick: this.latestHeartbeatPausedAtTick,
					expectingFromPlayerIds: this.heartbeatState.getLatestExpectingFromPlayerIds(),
				},
			});
			const ok = await this.tryBootstrapFromLatestCheckpoint();
			if (!ok) {
				this.recovery.setIsRecovering(false);
				this.requestResync(reason);
				return;
			}
			await this.forceCatchupOrderRescan(hostTick, null);
			const row =
				hostTick >= 0 ? this.session.getFingerprintRange(hostTick, hostTick)[0] : null;
			if (hostFp != null && row != null && row.fp !== hostFp) {
				this.recovery.setIsRecovering(false);
				this.requestResync(reason);
				return;
			}
			if (this.session.isPausedForOrderSync()) {
				this.syncStatusController.setStatus(
					'waiting_for_host',
					'Local order batch was stale; aligned to host pause plane.',
				);
			} else {
				this.syncStatusController.setStatus('synced');
			}
			this.emitHostCatchupWaitState();
			this.emitBlockingHostPausePlane(false);
		} catch (err) {
			console.error('[BattleNet] softAlignAfterStaleOrderBatch failed', err);
			this.recovery.setIsRecovering(false);
			this.requestResync(reason);
			return;
		}
		this.recovery.setIsRecovering(false);
	}

	queueFingerprint(tick: number, fp: string, paused: boolean, token?: CanonicalToken | null): void {
		this.fingerprintBatcher.queueFingerprint(tick, fp, paused, token);
	}

	async saveSnapshotOnPause(tick: number, state: SerializedGameState, token: CanonicalToken | null | undefined): Promise<void> {
		this.emitHostPersistBacklogState();
		await this.snapshotPersistence.saveSnapshotOnPause(tick, state, token);
		// The checkpoint opens the append window for rows deferred against an older heartbeat; POST
		// them now rather than on the next poll, which may land after the host's next pause (9CA938).
		if (this.isHost && this.deferredLocalOrders.length > 0 && !this.isRecovering) {
			await this.flushDeferredOrdersUpTo(this.latestHeartbeatHostTick, { awaitHostSettled: true });
		}
	}

	/**
	 * Engine hook (host, canonical timeline; also the ITS promotion flush): the batch at `batchAtTick` resolved.
	 * Mesh orders first: the sequencer broadcasts `battle-batch-closed` for it at once (before the unacked-append
	 * gate, so joiners never wait on the server). Then {@link mergeAppliedOrdersForBatchOnServer}.
	 *
	 * Internal merge retries (after an append lands) call {@link mergeAppliedOrdersForBatchOnServer} directly: they
	 * can run for a batch that has not resolved yet, which must not close it on the mesh.
	 */
	async mergeAppliedOrdersForBatch(batchAtTick: number): Promise<boolean> {
		if (this.isHost) {
			this.closeMeshBatch(batchAtTick);
		}
		return this.mergeAppliedOrdersForBatchOnServer(batchAtTick);
	}

	/**
	 * Host-only: after local parallel batch orders are satisfied, persist pending → applied on the server.
	 * No-ops (resolves true) while this batch still has an unacked host append; the persist-accept
	 * path invokes the retry loop once those rows land. Does not stall `tryResumeParallel`.
	 */
	private async mergeAppliedOrdersForBatchOnServer(batchAtTick: number): Promise<boolean> {
		if (this.isHost && this.hasUnackedHostAppendForBatch(batchAtTick)) {
			this.pendingMergeTicks.add(batchAtTick);
			return true;
		}
		this.pendingMergeTicks.delete(batchAtTick);
		const merged = await this.snapshotPersistence.mergeAppliedOrdersForBatch(batchAtTick);
		if (merged && this.isHost) {
			this.sendSyncNudge('batch-merged', batchAtTick);
		}
		return merged;
	}

	/**
	 * Host-only: persist an order that already ran locally (in-place sequential targeting commit).
	 * Appends to `pending_orders` and merges to applied after accept without local re-apply
	 * — the engine state already reflects the turn.
	 *
	 * Synchronous enqueue: it does NOT wait for the POST. `queued` is false only for the synchronous refusals
	 * (not host, recovering, awaiting user ack, preview without a commit token); a row deferred past the accept
	 * window counts as queued (the heartbeat flush retries it). `landed` resolves on ack / final rejection.
	 */
	persistCommittedOrder(order: BattleOrder, atTick: number, token?: CanonicalToken | null): CommittedOrderPersist {
		const refused: CommittedOrderPersist = { queued: false, landed: Promise.resolve(false) };
		if (!this.isHost) return refused;
		if (this.isRecovering) return refused;
		if (this.syncStatusController.isAwaitingUserAck()) return refused;

		const idHash = hashOrderId(this.playerId, atTick, order);

		// Check if we're in preview and have no commit token — drop without POST
		const timeline = this.session.getTimeline?.();
		if (timeline?.kind === 'preview' && !token) {
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				gameId: this.gameId,
				message: 'diag: persistCommittedOrder dropped (preview timeline without commit token)',
				context: {
					idHash,
					atTick,
					abilityId: order.abilityId,
					unitId: order.unitId,
					engineTick: this.session.getEngineTick(),
					its: this.itsDiag(),
				},
			});
			return refused;
		}

		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: atTick,
			severity: 'info',
			gameId: this.gameId,
			message: 'diag: persistCommittedOrder (ITS in-place commit persist)',
			context: {
				idHash,
				atTick,
				abilityId: order.abilityId,
				unitId: order.unitId,
				engineTick: this.session.getEngineTick(),
				heartbeatHostTick: this.latestHeartbeatHostTick,
				heartbeatPausedAtTick: this.latestHeartbeatPausedAtTick,
				deferredAtTicks: this.deferredLocalOrders.map((row) => row.atTick),
				its: this.itsDiag(),
			},
		});
		// The engine already ran this turn (no funnel apply). Record it for the mesh batch-closed now: the ITS
		// promotion that follows flushes this batch's resolution, which broadcasts it.
		this.noteOwnRowInMeshLedger(order, atTick, idHash);
		this.hostUnackedAppends.set(idHash, atTick);
		// persistOrder's host branch has no await: the row is queued (or deferred) before it returns.
		const appended = this.persistOrder(order, atTick, idHash, true);
		const queued = this.hostQueuedRowKeys.has(idHash) || this.deferredLocalOrders.some((row) => row.idHash === idHash);
		const landed = appended.then(
			(ok) => ok || this.deferredLocalOrders.some((row) => row.idHash === idHash),
			(err: unknown) => {
				console.warn('[BattleNet] persistCommittedOrder failed', err);
				return false;
			},
		);
		return { queued, landed };
	}

	/**
	 * Host-only: record an ACCEPTED co-op Reaction claim in the replayed order stream and apply it to the host
	 * engine. Step 16 calls this after validating the request with `canClaimReaction`, and sends "accepted" to the
	 * claimant only when this resolves `true`; `false` (not host, endpoint failure, row not durably recorded) must
	 * be answered as a rejection.
	 *
	 * Architecture (full rationale in `AppendReactionClaimHandler.php`): the claim is an order row in the
	 * pending -> applied stream, so replays, late joiners, resyncs and checkpoint fingerprints include it. It is NOT
	 * {@link submitOrder}: none of that method's early returns (recovering, awaiting ack, ahead of host heartbeat,
	 * deferral) apply, and a failed POST is never queued for later (a deferred claim could land after the plane
	 * closed). Local apply goes through `session.applyRemoteOrders`, the same path every other client uses to
	 * replay the row, so it cannot diverge from a replay.
	 *
	 * While the POST is in flight the batch merge for `atTick` is held ({@link hostUnackedAppends}), so a merge
	 * cannot run between "claim accepted" and "claim row in pending".
	 */
	async recordReactionClaim(claim: {
		planeId: string;
		atTick: number;
		unitId: string;
		/** The claimant: owner of `unitId`. */
		playerId: string;
	}): Promise<boolean> {
		if (!this.isHost || !this.api.appendReactionClaim) return false;
		const unackedKey = `reaction_claim|${claim.planeId}|${claim.unitId}`;
		this.hostUnackedAppends.set(unackedKey, claim.atTick);
		try {
			const res = await this.api.appendReactionClaim(this.lobbyId, this.gameId, {
				hostPlayerId: this.playerId,
				playerId: claim.playerId,
				atTick: claim.atTick,
				planeId: claim.planeId,
				unitId: claim.unitId,
			});
			if (!res.success || !res.idHash) return false;
			const idHash = res.idHash;
			if (!this.appliedOrderIdHashes.has(idHash)) {
				// Funnel first (the mesh ledger skips rows already registered as applied), then register.
				this.applyRemoteRows([
					{
						atTick: claim.atTick,
						playerId: claim.playerId,
						idHash,
						order: buildReactionClaimOrder(claim.planeId, claim.unitId),
					},
				]);
				this.appliedOrderIdHashes.add(idHash);
			}
			this.sendSyncNudge('order-appended', claim.atTick);
			return true;
		} catch (err) {
			console.warn('[BattleNet] recordReactionClaim failed', err);
			return false;
		} finally {
			this.hostUnackedAppends.delete(unackedKey);
			void this.flushPendingHostMerges();
		}
	}

	// ---------------------------------------------------------------------------------------------
	// Co-op Reaction claims (Step 16). Client API for the claim button / plane HUD (Step 17):
	//   requestReactionClaim(unitId)            -> send a claim for the open plane (false = nothing sent)
	//   getReactionClaimState(planeId, unitId)  -> 'pending' | 'accepted' | 'rejected' | null
	//   getReactionClaims(planeId)              -> every tracked claim (own and other players'), any state
	//   getPendingReactionClaims(planeId)       -> claims still waiting for the host (for the plane HUD)
	//   isHostLinkUp()                          -> mesh link to the host is up (always true on the host)
	//   on('reaction-claims-changed', cb)       -> subscribe; also fires when the host link goes up/down
	// ---------------------------------------------------------------------------------------------

	/** Ask to React with `unitId` at the open pause plane. See {@link ReactionClaimController.requestClaim}. */
	requestReactionClaim(unitId: string): boolean {
		return this.reactionClaims.requestClaim(unitId);
	}

	getReactionClaimState(planeId: string, unitId: string): ReactionClaimState | null {
		return this.reactionClaims.getState(planeId, unitId);
	}

	getReactionClaims(planeId: string): readonly ReactionClaimEntry[] {
		return this.reactionClaims.getClaims(planeId);
	}

	getPendingReactionClaims(planeId: string): readonly ReactionClaimEntry[] {
		return this.reactionClaims.getPendingClaims(planeId);
	}

	/**
	 * True while the WebRTC link to the lobby host is up. The host itself has no hop, so always true there.
	 * False when the mesh is not wired in (no `peerLinks` / `hostPlayerId`): the claim button stays disabled.
	 */
	isHostLinkUp(): boolean {
		if (this.isHost) return true;
		return this.hostPlayerId != null && this.peerLinks?.isLinked(this.hostPlayerId) === true;
	}

	/** Mesh -> here: a peer's `reaction-claim-request` / `reaction-claim-result` hint. */
	handleReactionClaimMessage(fromPlayerId: string, message: ReactionClaimMessage): void {
		this.reactionClaims.handleMessage(fromPlayerId, message);
	}

	/** Host: true while a claim request for `planeId` is undecided (`GameEngine.parallelResumeHold`). */
	isReactionClaimUndecidedFor(planeId: string | undefined): boolean {
		return this.reactionClaims.isUndecidedFor(planeId);
	}

	/** `GameEngine.onParallelPlaneClosed`: claimants give up on the plane with this id; admin commands land. */
	handleParallelPlaneClosed(planeId: string): void {
		this.reactionClaims.handlePlaneClosed(planeId);
		this.adminCommands.handlePlaneClosed(planeId);
	}

	/**
	 * Host-only: record an admin command row for `atTick` (the open canonical plane's tick) and apply it locally.
	 * Called by {@link AdminCommandController} after it judged the payload; the result it broadcasts follows this.
	 *
	 * Same shape as {@link recordReactionClaim}: a dedicated endpoint (not {@link submitOrder}, so none of its
	 * early returns or deferrals apply and a failed POST is never retried later), the batch merge for `atTick` is
	 * held while the POST is in flight ({@link hostUnackedAppends}), and the local apply goes through
	 * `session.applyRemoteOrders` with the server's idHash, the same path peers and replays use. If the server
	 * already had the row (the host refreshed mid-flow) its `atTick` wins.
	 */
	async recordAdminCommand(req: {
		commandId: string;
		issuerPlayerId: string;
		atTick: number;
		command: AdminCommand;
	}): Promise<AdminCommandRecordOutcome> {
		if (!this.isHost || !this.api.appendAdminCommand) {
			return { accepted: false, atTick: null, reason: 'record_failed' };
		}
		const unackedKey = `admin_command|${req.commandId}`;
		this.hostUnackedAppends.set(unackedKey, req.atTick);
		try {
			const res = await this.api.appendAdminCommand(this.lobbyId, this.gameId, {
				hostPlayerId: this.playerId,
				issuerPlayerId: req.issuerPlayerId,
				commandId: req.commandId,
				atTick: req.atTick,
				command: req.command,
			});
			if (!res.success || !res.idHash) {
				return { accepted: false, atTick: null, reason: res.rejectedReason ?? 'record_failed' };
			}
			const atTick = res.alreadyRecorded === true && typeof res.atTick === 'number' ? res.atTick : req.atTick;
			const idHash = res.idHash;
			if (!this.appliedOrderIdHashes.has(idHash)) {
				const applyResult = this.applyRemoteRows([
					{
						atTick,
						playerId: req.issuerPlayerId,
						idHash,
						order: buildAdminCommandOrder({
							commandId: req.commandId,
							issuerPlayerId: req.issuerPlayerId,
							command: req.command,
						}),
					},
				]);
				this.registerAppliedOrderHashesFromRemoteApplyResult(applyResult);
				this.appliedOrderIdHashes.add(idHash);
			}
			this.sendSyncNudge('order-appended', atTick);
			return { accepted: true, atTick };
		} catch (err) {
			console.warn('[BattleNet] recordAdminCommand failed', err);
			return { accepted: false, atTick: null, reason: 'record_failed' };
		} finally {
			this.hostUnackedAppends.delete(unackedKey);
			void this.flushPendingHostMerges();
		}
	}

	// ---------------------------------------------------------------------------------------------
	// Admin commands (Design D3). Client API for the debug bridge / admin panel:
	//   issueAdminCommand(command)        -> command id, or null when nothing was sent
	//   getAdminCommands()                -> tracked commands (own and heard), with status
	//   canIssueAdminCommands()           -> host, or the mesh link to the host is up
	//   on('admin-commands-changed', cb)  -> subscribe; also fires when the host link goes up/down
	// ---------------------------------------------------------------------------------------------

	/** Issue an admin command as this player (any role). See {@link AdminCommandController.issue}. */
	issueAdminCommand(command: AdminCommand): string | null {
		return this.adminCommands.issue(command);
	}

	getAdminCommands(): readonly AdminCommandEntry[] {
		return this.adminCommands.getEntries();
	}

	/** Host, or the mesh link to the host is up (and a mesh is wired in). */
	canIssueAdminCommands(): boolean {
		return this.adminCommands.canIssue();
	}

	/** Mesh -> here: an `admin-command-request` / `admin-command-result` hint. */
	handleAdminCommandMessage(fromPlayerId: string, message: AdminCommandMessage): void {
		this.adminCommands.handleMessage(fromPlayerId, message);
	}

	/** `GameEngine.parallelResumeHold` (all roles): the plane must stay open for an admin command. */
	isAdminCommandHoldFor(plane: WaitingForOrders): boolean {
		return this.adminCommands.isHoldFor(plane);
	}

	// ---------------------------------------------------------------------------------------------
	// Mesh orders, host as sequencer (plan `docs/plans/mesh-orders-host-sequencer.md`). While the WebRTC link to
	// the host is up, a joiner sends its orders to the host over the data channel (`MeshOrderFollower`) and holds
	// every pause until the host's `battle-batch-closed`; the host judges and applies them, relays them to the
	// server in its persist-cycles envelopes and broadcasts each resolved batch (`MeshOrderSequencer`). With the
	// link down (or the lobby's "Direct orders" setting off, see `setMeshOrdersEnabled`) the HTTP path runs unchanged.
	// ---------------------------------------------------------------------------------------------

	/**
	 * Apply the lobby setting "Direct orders". It only tells a **joiner** which path its orders take: off runs the
	 * host-link-drop path (release holds, poll, POST the unconfirmed rows), on runs the link-up path.
	 *
	 * On the **host** the value changes nothing (it is kept for the debug bridge): the host always accepts
	 * `battle-order` and always broadcasts `battle-batch-closed`. Clients hear about a change at different times, so a
	 * lobby is briefly mixed; as long as the host speaks both paths, a late client is slower, never desynced.
	 */
	setMeshOrdersEnabled(enabled: boolean): void {
		if (enabled === this.meshOrdersEnabled) {
			return;
		}
		this.meshOrdersEnabled = enabled;
		this.logMeshLine('mesh orders: lobby setting changed', {
			meshOrdersEnabled: enabled,
			isHost: this.isHost,
			hostLinkUp: this.isHostLinkUp(),
		});
		// Before the link change below: from here on the follower only remembers closed ticks (off) or acts again (on).
		this.meshFollower?.setOrdersEnabled(enabled);
		this.noteHostLinkMaybeChanged();
		if (enabled && this.isMeshSequenced()) {
			// Batches closed while off applied no rows here, and the sequenced poll cadence is slow: fetch them now.
			void this.forceMeshFallbackPoll().catch((err: unknown) => {
				console.warn('[BattleNet] poll after enabling mesh orders failed', err);
			});
		}
	}

	/** Joiner: the host link may carry orders (link up and the lobby setting on). Claims and admin commands ignore the setting. */
	private isHostLinkUsableForOrders(): boolean {
		return this.meshOrdersEnabled && this.isHostLinkUp();
	}

	/**
	 * Non-host: orders go to the host over the mesh and pauses are held for its batch-closed. True while mesh orders
	 * are enabled for the lobby, a sender is wired, the host link is up and no recovery is running. Always false on the host.
	 */
	isMeshSequenced(): boolean {
		if (this.isHost || this.meshFollower == null || this.sendBattleOrderFn == null) {
			return false;
		}
		return this.isHostLinkUsableForOrders() && !this.isRecovering;
	}

	/** `GameEngine.parallelResumeHold` (non-host): keep `plane` open until the host's batch-closed for it. */
	isMeshBatchHoldFor(plane: WaitingForOrders): boolean {
		const follower = this.meshFollower;
		if (this.isHost || follower == null) {
			return false;
		}
		// Runs inside `tryResumeParallel`: a preview that just ended is handled after it (processing a queued
		// batch-closed applies rows and resumes the engine, which must not re-enter the resume in progress).
		if (this.meshPreviewWasActive && !this.isPreviewActiveForMesh()) {
			queueMicrotask(() => this.notePreviewTransitionForMesh());
		}
		return follower.isHoldFor(plane);
	}

	/** Mesh -> here: a `battle_order` message (host: a joiner's order; joiner: a result or a batch-closed). */
	handleBattleOrderMessage(fromPlayerId: string, message: BattleOrderMeshMessage): void {
		if (fromPlayerId === this.playerId) {
			return;
		}
		if (this.meshSequencer != null) {
			this.meshSequencer.handleMessage(fromPlayerId, message);
			return;
		}
		if (this.meshFollower != null) {
			this.notePreviewTransitionForMesh();
			this.meshFollower.handleMessage(fromPlayerId, message);
		}
	}

	/**
	 * The single apply path for remote-shaped rows (submit, poll, catch-up, claims, admin commands, mesh rows). On
	 * the host each row not yet applied goes to the mesh batch ledger first: applying the last order of a batch can
	 * resolve it synchronously, and the batch-closed broadcast must already carry the row.
	 */
	private applyRemoteRows(rows: RemoteOrderWireRow[]): ApplyRemoteOrdersResult {
		const sequencer = this.meshSequencer;
		if (sequencer != null) {
			for (const row of rows) {
				const meshRow = this.toMeshOrderRow(row);
				if (meshRow != null && !this.appliedOrderIdHashes.has(meshRow.idHash)) {
					sequencer.noteRow(meshRow);
				}
			}
		}
		return this.session.applyRemoteOrders(rows);
	}

	/** Wire row -> ledger row; null when the row has no tick, unit or player (the ledger needs all three). */
	private toMeshOrderRow(row: RemoteOrderWireRow): MeshOrderRow | null {
		const atTick = row.atTick ?? row.gameTick;
		if (typeof atTick !== 'number' || Number.isNaN(atTick)) {
			return null;
		}
		const order = row.order as BattleOrder;
		if (order == null || typeof order !== 'object' || typeof order.unitId !== 'string') {
			return null;
		}
		const playerId = typeof row.playerId === 'string' && row.playerId.length > 0 ? row.playerId : null;
		if (playerId == null) {
			return null;
		}
		const idHash =
			typeof row.idHash === 'string' && row.idHash.length > 0 ? row.idHash : hashOrderId(playerId, atTick, order);
		return { atTick, playerId, idHash, order, finalized: order.endTurn === true };
	}

	/** Host: a row of its own the engine already ran without the funnel (in-place commit, `skipLocalApply`). */
	private noteOwnRowInMeshLedger(order: BattleOrder, atTick: number, idHash: string): void {
		this.meshSequencer?.noteRow({
			atTick,
			playerId: this.playerId,
			idHash,
			order,
			finalized: order.endTurn === true,
		});
	}

	/** Host: broadcast batch-closed for a resolved batch (once per tick; the sequencer ignores repeats). */
	private closeMeshBatch(batchAtTick: number): void {
		try {
			this.meshSequencer?.handleBatchResolved(batchAtTick);
		} catch (err) {
			console.warn('[BattleNet] mesh batch close failed', err);
		}
	}

	/** Host: apply an accepted joiner mesh row (sequencer `applyRow`). */
	private applyRelayedMeshRow(row: MeshOrderRow): void {
		const applyResult = this.applyRemoteRows([
			{ atTick: row.atTick, order: row.order, idHash: row.idHash, playerId: row.playerId },
		]);
		this.registerAppliedOrderHashesFromRemoteApplyResult(applyResult);
		this.emit('orders-applied', { count: applyResult.newlyAppliedKeys.length, source: 'poll' });
	}

	/**
	 * Host: persist an accepted joiner mesh row through the host save pipe under the joiner's player id (sequencer
	 * `persistRelayedRow`). Same window / deferral / merge gating ({@link hostUnackedAppends}) as the host's own rows.
	 */
	private persistRelayedMeshRow(row: MeshOrderRow): void {
		if (!this.isHost) {
			return;
		}
		void this.persistOrder(row.order, row.atTick, row.idHash, true, { playerId: row.playerId }).catch((err: unknown) => {
			console.warn('[BattleNet] relayed mesh row persist failed', err);
		});
	}

	/** True when `playerId` names a player other than this client (a host-relayed joiner row). */
	private isRelayedPlayerId(playerId: string | undefined): playerId is string {
		return typeof playerId === 'string' && playerId.length > 0 && playerId !== this.playerId;
	}

	/**
	 * Joiner: submit while sequenced. Registers the row like the HTTP branch (applied hashes, skip-local-apply
	 * dedupe, awaiting-server tracking), then the follower applies it locally and sends it to the host.
	 */
	private submitOrderViaMesh(
		follower: MeshOrderFollower,
		order: BattleOrder,
		atTick: number,
		skipLocalApply: boolean,
	): void {
		this.notePreviewTransitionForMesh();
		const idHash = hashOrderId(this.playerId, atTick, order);
		const alreadyApplied = this.appliedOrderIdHashes.has(idHash);
		this.ourOrdersAwaitingServerRange.add(idHash);
		if (skipLocalApply) {
			this.registerSkipLocalApplyDedupe(idHash);
		}
		const row: MeshOrderRow = { atTick, playerId: this.playerId, idHash, order, finalized: order.endTurn === true };
		this.meshApplySource = 'submit';
		try {
			follower.submit(row, { skipLocalApply: skipLocalApply || alreadyApplied });
		} finally {
			this.meshApplySource = 'poll';
		}
		this.appliedOrderIdHashes.add(idHash);
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: atTick,
			severity: 'info',
			gameId: this.gameId,
			message: 'mesh order: sent to host',
			context: {
				idHash,
				atTick,
				abilityId: order.abilityId,
				unitId: order.unitId,
				endTurn: order.endTurn === true,
				skipLocalApply,
				alreadyApplied,
				engineTick: this.session.getEngineTick(),
				heartbeatHostTick: this.latestHeartbeatHostTick,
			},
		});
	}

	/**
	 * Joiner: follower `applyRows`. `allKnown` is false only when the session refused a row (it is neither applied
	 * now nor known from before), never merely because a row was new.
	 */
	private applyMeshRowsOnFollower(rows: MeshOrderRow[]): { allKnown: boolean } {
		if (rows.length === 0) {
			return { allKnown: true };
		}
		const known = new Set(rows.filter((r) => this.appliedOrderIdHashes.has(r.idHash)).map((r) => r.idHash));
		const applyResult = this.applyRemoteRows(
			rows.map((r) => ({ atTick: r.atTick, order: r.order, idHash: r.idHash, playerId: r.playerId })),
		);
		this.registerAppliedOrderHashesFromRemoteApplyResult(applyResult);
		for (const k of applyResult.newlyAppliedKeys) known.add(k);
		for (const k of applyResult.skippedKeys) known.add(k);
		if (applyResult.newlyAppliedKeys.length > 0) {
			this.emit('orders-applied', { count: applyResult.newlyAppliedKeys.length, source: this.meshApplySource });
		}
		return { allKnown: rows.every((r) => known.has(r.idHash)) };
	}

	/** Joiner: follower `postViaHttp`, the ordinary non-host POST (`persistOrder` -> `appendOrderViaApi`). */
	private postMeshRowViaHttp(row: MeshOrderRow, resend: boolean): void {
		this.ourOrdersAwaitingServerRange.add(row.idHash);
		if (resend) {
			this.unsettledMeshResends.add(row.idHash);
		}
		void this.persistOrder(row.order, row.atTick, row.idHash, true).catch((err: unknown) => {
			console.warn('[BattleNet] mesh row HTTP fallback failed', err);
		});
	}

	/** Joiner: follower `forcePoll` after a link drop (or a setting change). Waits out a poll already in flight, then polls once. */
	private async forceMeshFallbackPoll(): Promise<void> {
		const deadline = Date.now() + ITS_PRE_ACTION_POLL_TIMEOUT_MS;
		while (this.isPolling && Date.now() < deadline) {
			await new Promise<void>((resolve) => {
				setTimeout(resolve, 25);
			});
		}
		await this.pollOnce({ pollSource: 'peer-nudge', forceHttp: true });
	}

	/** Joiner: report a change of {@link isHostLinkUsableForOrders} to the follower (peer-link callbacks fire for every peer). */
	private noteHostLinkMaybeChanged(): void {
		const up = this.isHostLinkUsableForOrders();
		if (up === this.lastHostOrderLinkUp) {
			return;
		}
		this.lastHostOrderLinkUp = up;
		const follower = this.meshFollower;
		if (this.isHost || follower == null || this.sendBattleOrderFn == null) {
			return;
		}
		this.logMeshLine(up ? 'mesh orders: host link up' : 'mesh orders: host link down', {
			engineTick: this.session.getEngineTick(),
			heartbeatHostTick: this.latestHeartbeatHostTick,
			isRecovering: this.isRecovering,
			meshOrdersEnabled: this.meshOrdersEnabled,
		});
		if (!up) {
			// The waiter list may be a slow sequenced poll old and name only the previous plane's players; the HTTP
			// submit gate would drop our order. Unknown until the forced poll refreshes it.
			this.heartbeatState.setLatestExpectingFromPlayerIds(null);
		}
		follower.handleHostLinkChanged(up);
	}

	private isPreviewActiveForMesh(): boolean {
		return this.session.getTimeline?.()?.kind === 'preview' || this.session.isInteractiveTargetingPreviewActive();
	}

	/** Joiner: run {@link MeshOrderFollower.handlePreviewEnded} once when an ITS preview has ended. */
	private notePreviewTransitionForMesh(): void {
		const follower = this.meshFollower;
		if (follower == null) {
			return;
		}
		const active = this.isPreviewActiveForMesh();
		const ended = this.meshPreviewWasActive && !active;
		this.meshPreviewWasActive = active;
		if (ended) {
			follower.handlePreviewEnded();
		}
	}

	/** Mesh sequencer / follower diagnostics -> one lobby-log battle-sync line. */
	private logMeshLine(message: string, context: Record<string, unknown>): void {
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: this.session.getEngineTick(),
			severity: message.startsWith('diag:') || message.includes('resync') ? 'warn' : 'info',
			gameId: this.gameId,
			message,
			context,
		});
	}

	/** Engine `onWaitingForOrders` on the canonical timeline: the host schedules awaiting admin commands. */
	handleParallelPlaneOpened(plane: WaitingForOrders): void {
		this.adminCommands.handlePlaneOpened(plane);
	}

	/**
	 * The session skipped admin rows whose `atTick` this client already passed (`skippedPastAdminCommandIds`).
	 * Called by `BattleSession.applyRemoteOrders`, so every caller (poll, submit, catch-up) is covered.
	 */
	handleSkippedPastAdminCommands(commandIds: readonly string[]): void {
		this.adminCommands.handleSkippedPastAdminCommands(commandIds);
	}

	/** Clears the post-recovery "Continue" UX gate (see {@link BATTLE_RESYNC_PAUSE_SIM_FOR_RESYNC_ACK} in `global_constants.js`). */
	acknowledgeRecoveryContinue(): void {
		this.syncStatusController.acknowledgeRecoveryContinue();
	}

	/**
	 * Debug: serializes the live engine via {@link BattleSessionHandle.getSerializedSnapshot}, logs it to
	 * `lobby_log.jsonl` at **critical** severity, then (host only) POSTs the same payload through
	 * `saveBattleSnapshot` — not React/debug-buffered lobby state.
	 */
	async debugLogLocalStateAndSubmitSnapshot(): Promise<void> {
		return this.snapshotPersistence.debugLogLocalStateAndSubmitSnapshot();
	}

	/**
	 * Best-effort pull of remote orders before ITS reset/replay/commit. Reuses {@link pollOnce}
	 * (rows route to the ITS hold map while a preview is active). Never throws; resolves after
	 * {@link ITS_PRE_ACTION_POLL_TIMEOUT_MS} even on network failure or concurrent poll.
	 */
	async refreshRemoteOrdersForTargetingPreview(): Promise<void> {
		if (this.canSkipTargetingPreviewRefresh()) {
			traceBattleHeartbeatLine('its-refresh skipped (peer links unbroken, no unpolled nudge)', {
				traceInstanceId: this.heartbeatTraceInstanceId,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
			});
			return;
		}
		const deadline = Date.now() + ITS_PRE_ACTION_POLL_TIMEOUT_MS;
		const pollWaitSliceMs = 25;

		try {
			while (this.isPolling && Date.now() < deadline) {
				await new Promise<void>((resolve) => {
					setTimeout(resolve, pollWaitSliceMs);
				});
			}

			if (this.isRecovering || this.isPolling) {
				return;
			}

			const remainingMs = Math.max(0, deadline - Date.now());
			await Promise.race([
				this.pollOnce({ pollSource: 'its-refresh', forceHttp: true }),
				new Promise<void>((resolve) => {
					setTimeout(resolve, remainingMs);
				}),
			]);
		} catch {
			// Best-effort — Reset/Replay/commit must not hang on network errors.
		}
	}

	async pollOnce(opts?: BattleNetPollOnceOptions): Promise<void> {
		const pollSource = opts?.pollSource ?? 'unknown';
		if (this.isPolling || this.isRecovering) {
			traceBattleHeartbeatLine('pollOnce skipped (busy)', {
				traceInstanceId: this.heartbeatTraceInstanceId,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				pollSource,
				isPolling: this.isPolling,
				isRecovering: this.isRecovering,
			});
			return;
		}
		this.isPolling = true;
		const pollSeq = ++this.heartbeatPollSeq;
		const nudgeCoverage = this.pollLoop.beginPollCoverage();
		traceBattleHeartbeatLine('pollOnce begin', {
			traceInstanceId: this.heartbeatTraceInstanceId,
			pollSeq,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			pollSource,
			engineTick: this.session.getEngineTick(),
		});
		try {
			if (!opts?.forceHttp && this.session.isDebugSimulationFrozen()) {
				traceBattleHeartbeatLine('pollOnce end (debug sim frozen)', {
					traceInstanceId: this.heartbeatTraceInstanceId,
					pollSeq,
					pollSource,
				});
				return;
			}

			const hbStarted = performance.now();
			this.noteEngineTickForDiag('pollOnce');
			let engineTick = this.session.getEngineTick();
			const latestHostTail = this.latestHeartbeatHostTick;
			const includePastApplied =
				!this.isHost &&
				(this.nonHostPastAppliedHeartbeatLatch ||
					engineTick < latestHostTail ||
					(latestHostTail === 0 && engineTick > 0));

			const hbRaw = await this.getBattleHeartbeatThrottled({
				gameTick: engineTick,
				includePastApplied,
				bypassThrottle: opts?.forceHttp === true || opts?.bypassThrottle === true,
				tracePhase: `poll:${pollSource}`,
			});
			traceBattleHeartbeatLine('pollOnce heartbeat received', {
				traceInstanceId: this.heartbeatTraceInstanceId,
				pollSeq,
				pollSource,
				httpMs: Math.round((performance.now() - hbStarted) * 100) / 100,
				hostTick: hbRaw.hostTick ?? null,
				hostPaused: hbRaw.hostPaused === true,
				heartbeatSeq: hbRaw.heartbeatSeq ?? null,
				includePastApplied,
			});
			if (!this.isHost) {
				this.drainAndApplyStagedRemoteRows(
					typeof hbRaw.hostTick === 'number' ? hbRaw.hostTick : this.latestHeartbeatHostTick,
				);
			}
			this.applyHeartbeatPastAppliedOrders(hbRaw);
			const ordersRecordCountRaw = hbRaw.ordersRecordCount;
			const ordersRecordCount =
				typeof ordersRecordCountRaw === 'number' && !Number.isNaN(ordersRecordCountRaw)
					? ordersRecordCountRaw
					: null;
			const orderBatchFromRaw = hbRaw.orderBatchAtTick ?? hbRaw.pausedAtTick;
			const orderBatchAtTick =
				typeof orderBatchFromRaw === 'number' && !Number.isNaN(orderBatchFromRaw) ? orderBatchFromRaw : null;
			const hb: BattleNetEventMap['heartbeat'] = {
				hostTick: hbRaw.hostTick ?? 0,
				hostFingerprint: hbRaw.hostFingerprint ?? null,
				hostPaused: hbRaw.hostPaused === true,
				ordersTipTick: hbRaw.ordersTipTick ?? -1,
				ordersRecordCount,
				orderBatchAtTick,
				pausedAtTick: hbRaw.pausedAtTick ?? null,
				expectingFromPlayerIds: hbRaw.expectingFromPlayerIds ?? null,
				initialFingerprint: hbRaw.initialFingerprint ?? null,
				heartbeatSeq: typeof hbRaw.heartbeatSeq === 'number' && !Number.isNaN(hbRaw.heartbeatSeq) ? hbRaw.heartbeatSeq : 0,
				pendingOrders:
					hbRaw.pendingOrders ??
					((hbRaw as { minimalPendingOrders?: unknown }).minimalPendingOrders as
						| Array<Record<string, unknown>>
						| undefined),
				appliedOrdersAtTick: hbRaw.appliedOrdersAtTick,
				latestServerGameTick:
					hbRaw.latestServerGameTick ?? (typeof hbRaw.hostTick === 'number' ? hbRaw.hostTick : null),
				latestServerGameHash:
					hbRaw.latestServerGameHash ??
					(typeof hbRaw.hostFingerprint === 'string' ? hbRaw.hostFingerprint : null),
				gameTick: hbRaw.gameTick ?? null,
				gameHash: hbRaw.gameHash ?? null,
				requestedGameTick:
					typeof hbRaw.requestedGameTick === 'number'
						? hbRaw.requestedGameTick
						: hbRaw.gameTick ?? null,
				requestedGameHash:
					typeof hbRaw.requestedGameHash === 'string'
						? hbRaw.requestedGameHash
						: hbRaw.gameHash ?? null,
				requestedGamePaused:
					typeof hbRaw.requestedGamePaused === 'boolean' ? hbRaw.requestedGamePaused : null,
				fingerprintTailTick:
					typeof hbRaw.fingerprintTailTick === 'number' && !Number.isNaN(hbRaw.fingerprintTailTick)
						? hbRaw.fingerprintTailTick
						: null,
				fingerprintTailFingerprint:
					typeof hbRaw.fingerprintTailFingerprint === 'string' ? hbRaw.fingerprintTailFingerprint : null,
				pastAppliedActions: hbRaw.pastAppliedActions ?? null,
			};
			let heartbeatMaterialChanged = false;
			if (!this.isHost) {
				heartbeatMaterialChanged = this.heartbeatState.observeMaterialChange(
					hb.hostTick,
					hb.hostFingerprint,
				);
				if (heartbeatMaterialChanged) {
					this.resetNonHostAheadStreak();
				}
			} else {
				this.heartbeatState.clearLastPollMaterialChanged();
			}
			this.updateLastSeenHeartbeat(hb.hostTick);
			this.latestHeartbeatPausedAtTick = orderBatchAtTick;
			this.heartbeatState.setLatestHostFingerprint(hb.hostFingerprint);
			this.heartbeatState.setLatestExpectingFromPlayerIds(hb.expectingFromPlayerIds);
			this.emit('heartbeat', hb);
			if (this.isHost) {
				this.session.setMultiplayerAwaitHostCatchup(false);
			}

			this.hostPersistQueue?.notifyWindowChanged();
			await this.flushDeferredOrdersUpTo(hb.hostTick);
			if (!this.isHost) {
				const paused = this.session.isPausedForOrderSync();
				const blocking = this.deferredLocalOrders.length > 0;
				if (blocking && paused) {
					this.hostCatchupHeartbeatStreak += 1;
				} else {
					this.hostCatchupHeartbeatStreak = 0;
				}
			}
			this.emitHostCatchupWaitState();
			this.emitHostPersistBacklogState();
			if (!this.isHost) {
				await this.maybeForceFlushDeferredOrder(hb.hostTick);
			}

			const revisionFetch =
				ordersRecordCount !== null && ordersRecordCount > this.lastSeenOrdersRecordCount;
			const legacyFetch = ordersRecordCount === null && hb.ordersTipTick >= this.lastOrderFetchSince;

			// Pull newly published peer orders:
			// - Legacy: gate on ordersTipTick (max atTick); cheap but misses a second append at same atTick.
			// - Preferred: heartbeat.ordersRecordCount (row count); any append triggers refetch-from-zero + idHash dedupe.
			if (revisionFetch || legacyFetch) {
				await this.fetchAndApplyNewOrders(hb.ordersTipTick, {
					rescanOrdersFromTickZero: revisionFetch,
					serverOrderRecordCount: ordersRecordCount,
				});
			}

			engineTick = this.session.getEngineTick();
			this.emitHostPersistBacklogState();

			// Mesh orders (joiner): confirm sent rows the host passed, release a hold whose batch-closed was missed,
			// and process batch-closed messages queued during an ITS preview that has since ended. After the order
			// fetch, so the HTTP rows of a released plane are already applied.
			const meshSequenced = !this.isHost && this.isMeshSequenced();
			if (!this.isHost && this.meshFollower != null) {
				this.notePreviewTransitionForMesh();
				const meshHostTick = hbRaw.hostTick;
				if (typeof meshHostTick === 'number' && !Number.isNaN(meshHostTick)) {
					this.meshFollower.noteHeartbeatHostTick(meshHostTick);
				}
			}

			if (!this.isHost) {
				const hbTickRaw = hbRaw.hostTick;
				const hbTick =
					typeof hbTickRaw === 'number' && !Number.isNaN(hbTickRaw) ? hbTickRaw : null;
				if (hbTick === null) {
					this.nonHostPastAppliedHeartbeatLatch = false;
				} else if (engineTick >= hbTick && !this.session.isPausedForOrderSync()) {
					this.nonHostPastAppliedHeartbeatLatch = false;
				} else if (engineTick < hbTick && this.session.isPausedForOrderSync()) {
					this.nonHostPastAppliedHeartbeatLatch = true;
				}
			}

			if (!this.isHost) {
				if (meshSequenced) {
					// Sequenced: pauses are held for the host's batch-closed, so there is no optimistic playahead.
					this.nonHostOptimisticPlayaheadAnchor = null;
				} else {
					this.updateNonHostOptimisticAnchor(engineTick, hb);
				}
				const behind = hb.hostTick - engineTick;
				if (behind > BATTLE_NET_BEHIND_HOST_TICKS_THRESHOLD) {
					this.emit('falling-behind', { active: true, ticksBehind: behind });
				} else {
					this.emit('falling-behind', { active: false, ticksBehind: Math.max(0, behind) });
				}
				this.heartbeatTerminalReconciler.reconcileNonHostBehindHostTail(engineTick, hb, heartbeatMaterialChanged);
			}

			if (!this.isHost && (engineTick < hb.hostTick || meshSequenced)) {
				this.resetNonHostAheadStreak();
			}

			if (engineTick === hb.hostTick) {
				this.heartbeatTerminalReconciler.reconcileFingerprintsEqualHostTick(engineTick, hb);
			} else if (!this.isHost && engineTick > hb.hostTick && !meshSequenced) {
				// Skipped while sequenced: being ahead of the persisted tail (3 s heartbeat) is the normal state.
				this.heartbeatTerminalReconciler.reconcileNonHostAheadOfHostTail(engineTick, hb);
			}

			if (!this.isRecovering) {
				this.heartbeatTerminalReconciler.observeLocalSyncAnomalies(engineTick);
			}

			if (!this.isHost) {
				if (engineTick < hb.hostTick || meshSequenced) {
					// Sequenced: the host's batch-closed (not the persisted tail) releases our pauses, so there is no
					// "waiting on the host anchor" to time out.
					this.clearHostAnchorWaitState();
					this.emitBlockingHostPausePlane(false);
				} else {
					this.refreshHostAnchorWaitAndBlocking(engineTick, hb);
					this.maybeImmediateAlignWhenHostExpectsLocalPlayer(engineTick, hb);
				}
				const prevPlane = this.syncReconciler.getLastNonHostHbPausePlane();
				if (
					!meshSequenced &&
					prevPlane !== null &&
					this.syncReconciler.pausePlaneKeyFromSnap(prevPlane) !== this.syncReconciler.pausePlaneKeyFromHb(hb)
				) {
					this.heartbeatTerminalReconciler.reconcileNonHostPausePlaneTransition(prevPlane, hb, engineTick);
				}
				// Kept fresh while sequenced so a link drop does not compare against a stale plane.
				this.syncReconciler.setLastNonHostHbPausePlane(this.syncReconciler.snapshotHbPausePlane(hb));
				if (!meshSequenced) {
					this.maybeDetectOptimisticPlaybackTrueDesync(engineTick, hb);
					this.maybeLogPausePlaneStructuralDivergence(engineTick, hb);
				}
				this.session.setMultiplayerAwaitHostCatchup(false);
			}

			if (this.isHost) {
				await this.flushFingerprints();
			}

			if (!this.isHost) {
				if (
					this.syncStatusController.getStatus() === 'waiting_for_host' &&
					this.session.isPausedForOrderSync()
				) {
					this.waitingForHostUiPollStreak += 1;
				} else {
					this.waitingForHostUiPollStreak = 0;
				}
				this.emit('waiting-for-host-poll-streak', { streak: this.waitingForHostUiPollStreak });

				if (meshSequenced) {
					// Sequenced: a held pause is the host's to close (heartbeat safety release covers a lost
					// batch-closed). Reset the HTTP-path stall detectors so a link drop starts them fresh.
					this.waitingForHostPausedStallSinceMs = null;
					this.waitingForHostPausedStallMaterialKey = null;
					this.resetStuckPausedHostAheadStreak();
				} else if (!this.isRecovering) {
					this.tickNonHostWaitingForHostPausedStall(hb);
					await this.tickNonHostStuckPausedHostAhead(hb, heartbeatMaterialChanged, ordersRecordCount);
				}
			}

			this.pollLoop.notePollCompleted(nudgeCoverage);
			this.publishSyncDebugBridge(hb);
			traceBattleHeartbeatLine('pollOnce complete', {
				traceInstanceId: this.heartbeatTraceInstanceId,
				pollSeq,
				pollSource,
				engineTickAfter: this.session.getEngineTick(),
			});
		} finally {
			this.isPolling = false;
			this.pollLoop.onPollFinished();
		}
	}

	/**
	 * Non-host: re-partitions {@link OrderQueueController}'s staging map against the freshest
	 * `hostTick` / local pause plane and applies anything now releasable. Runs at the top of every
	 * non-host heartbeat pass, before new rows are fetched, so a staged peer row is picked up as
	 * soon as the host (or our own pause plane) catches up to it — no soft-align needed.
	 */
	private drainAndApplyStagedRemoteRows(hostTick: number): void {
		const localPauseAtTick = this.session.getWaitingForOrdersBatch()?.atTick ?? null;
		const released = this.orderQueue.drainStagedRemoteRows({ hostTick, localPauseAtTick });
		if (released.length === 0) {
			return;
		}
		const applyResult = this.applyRemoteRows(released);
		this.registerAppliedOrderHashesFromRemoteApplyResult(applyResult);
		this.emit('orders-applied', { count: applyResult.newlyAppliedKeys.length, source: 'poll' });
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: this.session.getEngineTick(),
			severity: 'info',
			gameId: this.gameId,
			message: 'order queue: drained staged remote rows now applicable',
			context: {
				hostTick,
				localPauseAtTick,
				releasedCount: released.length,
				rows: summarizeRemoteWireRowsForLog(released),
				newlyAppliedKeys: applyResult.newlyAppliedKeys,
				skippedKeys: applyResult.skippedKeys,
			},
		});
	}

	private applyHeartbeatPastAppliedOrders(hb: BattleHeartbeatApiResult): void {
		const list = hb.pastAppliedActions;
		if (list == null || !Array.isArray(list) || list.length === 0) {
			return;
		}
		const toApply: Array<{
			atTick: number;
			order: BattleOrder;
			idHash: string;
			playerId?: string;
		}> = [];
		let maxAt = -1;
		for (const raw of list) {
			if (!raw || typeof raw !== 'object') {
				continue;
			}
			const rec = raw as Record<string, unknown>;
			const atTick = rec.atTick;
			const idHash = rec.idHash;
			const order = rec.order;
			const playerId = rec.playerId;
			if (typeof atTick !== 'number' || Number.isNaN(atTick)) {
				continue;
			}
			if (typeof idHash !== 'string') {
				continue;
			}
			if (!order || typeof order !== 'object') {
				continue;
			}
			const pid =
				typeof playerId === 'string' && playerId.length > 0
					? playerId
					: typeof rec.player_id === 'string' && (rec.player_id as string).length > 0
						? (rec.player_id as string)
						: undefined;
			if (pid === this.playerId) {
				this.serverRangeConfirmedOurOrderHashes.add(idHash);
				this.ourOrdersAwaitingServerRange.delete(idHash);
			}
			toApply.push({ atTick, order: order as BattleOrder, idHash, playerId: pid });
			maxAt = Math.max(maxAt, atTick);
		}
		// Mesh orders: our rows the server shows are durable, so the follower stops tracking them.
		this.meshFollower?.noteServerRowIdHashes(
			toApply.filter((row) => row.playerId === this.playerId).map((row) => row.idHash),
		);
		if (toApply.length > 0) {
			const localPauseAtTick = this.session.getWaitingForOrdersBatch()?.atTick ?? null;
			const hostTickForPartition = typeof hb.hostTick === 'number' ? hb.hostTick : this.latestHeartbeatHostTick;
			const { applyNow, stagedCount } = this.isHost
				? { applyNow: toApply, stagedCount: 0 }
				: this.orderQueue.partitionApplicableRemoteRows(toApply, {
						hostTick: hostTickForPartition,
						localPauseAtTick,
					});
			const applyResult =
				applyNow.length > 0 ? this.applyRemoteRows(applyNow) : { newlyAppliedKeys: [], skippedKeys: [] };
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: this.session.getEngineTick(),
				severity: 'info',
				gameId: this.gameId,
				message: 'heartbeat pastAppliedActions: session.applyRemoteOrders finished',
				context: {
					rowCount: toApply.length,
					maxAtTickAmongRows: maxAt >= 0 ? maxAt : null,
					hbHostTick: typeof hb.hostTick === 'number' ? hb.hostTick : null,
					hbGameTickEcho: hb.gameTick ?? null,
					hbRequestedGameTick: hb.requestedGameTick ?? null,
					stagedCount,
					rows: summarizeRemoteWireRowsForLog(applyNow),
					newlyAppliedKeys: applyResult.newlyAppliedKeys,
					skippedKeys: applyResult.skippedKeys,
					isHost: this.isHost,
				},
			});
			if (applyNow.length > 0) {
				this.registerAppliedOrderHashesFromRemoteApplyResult(applyResult);
				this.emit('orders-applied', { count: applyResult.newlyAppliedKeys.length, source: 'poll' });
			}
		}
		if (maxAt >= 0) {
			this.lastOrderFetchSince = Math.max(this.lastOrderFetchSince, maxAt + 1);
		}
	}

	private async fetchAndApplyNewOrders(
		untilTick: number,
		opts?: { rescanOrdersFromTickZero?: boolean; serverOrderRecordCount?: number | null },
	): Promise<void> {
		const rescan = opts?.rescanOrdersFromTickZero === true;
		if (!rescan && untilTick < this.lastOrderFetchSince) {
			return;
		}
		const sinceTick = rescan ? 0 : this.lastOrderFetchSince;
		const orderFetchCursorBefore = this.lastOrderFetchSince;
		const range = await this.api.getBattleOrdersRange(this.lobbyId, this.gameId, {
			playerId: this.playerId,
			sinceTick: sinceTick > 0 ? sinceTick : undefined,
			untilTick: untilTick >= 0 ? untilTick : undefined,
		});
		const toApply: Array<{ atTick: number; order: BattleOrder; idHash: string; playerId: string }> = [];
		for (const rec of range.orders) {
			if (rec.playerId === this.playerId) {
				this.serverRangeConfirmedOurOrderHashes.add(rec.idHash);
				this.ourOrdersAwaitingServerRange.delete(rec.idHash);
			}
			toApply.push({
				atTick: rec.atTick,
				order: rec.order,
				idHash: rec.idHash,
				playerId: rec.playerId,
			});
		}
		// Mesh orders: our rows the server shows are durable, so the follower stops tracking them.
		this.meshFollower?.noteServerRowIdHashes(
			toApply.filter((row) => row.playerId === this.playerId).map((row) => row.idHash),
		);
		if (toApply.length > 0) {
			const localPauseAtTick = this.session.getWaitingForOrdersBatch()?.atTick ?? null;
			const { applyNow, stagedCount } = this.isHost
				? { applyNow: toApply, stagedCount: 0 }
				: this.orderQueue.partitionApplicableRemoteRows(toApply, {
						hostTick: this.latestHeartbeatHostTick,
						localPauseAtTick,
					});
			const applyResult =
				applyNow.length > 0 ? this.applyRemoteRows(applyNow) : { newlyAppliedKeys: [], skippedKeys: [] };
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: this.session.getEngineTick(),
				severity: 'info',
				gameId: this.gameId,
				message: 'poll fetchAndApplyNewOrders: session.applyRemoteOrders finished',
				context: {
					rescanOrdersFromTickZero: rescan,
					sinceTick,
					untilTick,
					rangeRowCount: range.orders.length,
					ordersRecordCountFromHeartbeat: opts?.serverOrderRecordCount ?? null,
					orderFetchCursorBefore,
					stagedCount,
					rows: summarizeRemoteWireRowsForLog(applyNow),
					newlyAppliedKeys: applyResult.newlyAppliedKeys,
					skippedKeys: applyResult.skippedKeys,
					isHost: this.isHost,
				},
			});
			if (applyNow.length > 0) {
				this.registerAppliedOrderHashesFromRemoteApplyResult(applyResult);
				this.emit('orders-applied', { count: applyResult.newlyAppliedKeys.length, source: 'poll' });
			}
		}
		const srvCount = opts?.serverOrderRecordCount;
		if (srvCount != null) {
			this.lastSeenOrdersRecordCount = srvCount;
		}
		if (!rescan && untilTick >= 0) {
			// In legacy heartbeat mode (no ordersRecordCount), a poll can race an append:
			// heartbeat advertises tip tick N, range fetch returns empty, and the order row
			// is written moments later at the same tick N. Only advance the cursor to what we
			// actually observed so late-arriving rows at the same tick are still discoverable.
			const maxObservedAtTick = range.orders.reduce<number | null>((maxTick, rec) => {
				if (typeof rec.atTick !== 'number') {
					return maxTick;
				}
				return maxTick == null ? rec.atTick : Math.max(maxTick, rec.atTick);
			}, null);
			if (maxObservedAtTick != null) {
				this.lastOrderFetchSince = maxObservedAtTick + 1;
			}
		} else if (rescan && untilTick >= 0) {
			const maxObservedAtTick = range.orders.reduce<number | null>((maxTick, rec) => {
				if (typeof rec.atTick !== 'number') {
					return maxTick;
				}
				return maxTick == null ? rec.atTick : Math.max(maxTick, rec.atTick);
			}, null);
			if (maxObservedAtTick != null) {
				this.lastOrderFetchSince = maxObservedAtTick + 1;
			}
		}
	}

	private deferLocalOrder(
		idHash: string,
		atTick: number,
		order: BattleOrder,
		appliedLocally: boolean,
		playerId?: string,
	): void {
		this.orderQueue.deferLocalOrder(
			idHash,
			atTick,
			order,
			appliedLocally,
			this.isRelayedPlayerId(playerId) ? playerId : undefined,
		);
	}

	private applyDeferredRowLocallyIfNeeded(item: {
		idHash: string;
		atTick: number;
		order: BattleOrder;
		appliedLocally: boolean;
	}): boolean {
		return this.orderQueue.applyDeferredRowLocallyIfNeeded(item);
	}

	/** Host-only: queue locally first so playahead can unpause while persist HTTP catches up. */
	private applyLocalHostSubmitOrder(
		order: BattleOrder,
		atTick: number,
		idHash: string,
		ctx: {
			localEngineTick: number;
			localLatestFingerprintTick: number | null;
			effectiveHostTickCandidate: number | null;
		},
	): void {
		const applyResult = this.applyRemoteRows([
			{ atTick, order, idHash, playerId: this.playerId },
		]);
		this.registerAppliedOrderHashesFromRemoteApplyResult(applyResult);
		this.appliedOrderIdHashes.add(idHash);
		this.emit('orders-applied', { count: applyResult.newlyAppliedKeys.length, source: 'submit' });
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: atTick,
			severity: 'info',
			gameId: this.gameId,
			message: 'host order applied locally before persist (playahead; merge waits on append accept)',
			context: {
					its: this.itsDiag(),
				idHash,
				abilityId: order.abilityId,
				unitId: order.unitId,
				order,
				isHost: true,
				lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
				lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
				localEngineTick: ctx.localEngineTick,
				localLatestFingerprintTick: ctx.localLatestFingerprintTick,
				effectiveHostTickCandidate: ctx.effectiveHostTickCandidate,
				isPausedForOrderSync: this.session.isPausedForOrderSync(),
				queuedDeferredBeforeSubmit: this.deferredLocalOrders.length,
			},
		});
	}

	/** Diagnostics: ITS playahead / rollback state to attach to server-bound lobby-log lines. */
	private itsDiag(): Record<string, unknown> | null {
		return this.session.getItsDiagState?.() ?? null;
	}

	/** Diagnostics (lobby 965D4F): why/when the heartbeat host tail moves relative to the engine. */
	private logHostTailChange(prev: number, next: number): void {
		const stack = (new Error().stack ?? '').split('\n').slice(2, 6).map((l) => l.trim());
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: this.session.getEngineTick(),
			severity: 'info',
			gameId: this.gameId,
			message: 'diag: heartbeat host tail changed',
			context: {
					its: this.itsDiag(),
				prevHostTail: prev,
				nextHostTail: next,
				engineTick: this.session.getEngineTick(),
				enginePlayaheadOverTail: this.session.getEngineTick() - next,
				pausedAtTick: this.latestHeartbeatPausedAtTick,
				lastSnapshotTick: this.snapshotPersistence.getLastSnapshotTick(),
				inFlightPauseSnapshotTick: this.snapshotPersistence.getInFlightPauseSnapshotTick(),
				deferredCount: this.deferredLocalOrders.length,
				deferredAtTicks: this.deferredLocalOrders.map((row) => row.atTick),
				caller: stack,
			},
		});
	}

	/** Diagnostics (lobby 965D4F): log any observed engine tick decrease (rollback / ITS undo / bootstrap). */
	private lastObservedEngineTickForDiag: number | null = null;
	private noteEngineTickForDiag(source: string): void {
		const now = this.session.getEngineTick();
		const prev = this.lastObservedEngineTickForDiag;
		this.lastObservedEngineTickForDiag = now;
		if (prev == null || now >= prev) {
			return;
		}
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: now,
			severity: 'warn',
			gameId: this.gameId,
			message: 'diag: engine tick decreased between observations',
			context: {
					its: this.itsDiag(),
				source,
				prevEngineTick: prev,
				engineTick: now,
				lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
				lastSnapshotTick: this.snapshotPersistence.getLastSnapshotTick(),
				isRecovering: this.isRecovering,
			},
		});
	}

	private async persistOrder(
		order: BattleOrder,
		atTick: number,
		idHash: string,
		allowDeferralOnHostLag: boolean,
		opts: {
			/** Host: a joiner's mesh row relayed under that player's id (omitted: the host's own row). */
			playerId?: string;
		} = {},
	): Promise<boolean> {
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: atTick,
			severity: 'info',
			gameId: this.gameId,
			message: 'diag: persistOrder entry',
			context: {
				idHash,
				atTick,
				abilityId: order.abilityId,
				unitId: order.unitId,
				allowDeferralOnHostLag,
				isHost: this.isHost,
				engineTick: this.session.getEngineTick(),
				heartbeatHostTick: this.latestHeartbeatHostTick,
				heartbeatPausedAtTick: this.latestHeartbeatPausedAtTick,
				inDeferredQueue: this.deferredLocalOrders.some((row) => row.idHash === idHash),
				relayedPlayerId: opts.playerId ?? null,
				meshResend: this.unsettledMeshResends.has(idHash),
				caller: (new Error().stack ?? '').split('\n').slice(2, 5).map((l) => l.trim()),
				its: this.itsDiag(),
			},
		});
		if (this.isHost) {
			this.hostUnackedAppends.set(idHash, atTick);
			const envWindow = this.getHostEnvelopeWindow(this.latestHeartbeatHostTick);
			if (!isAppendAtTickAccepted(atTick, envWindow.hostTick, envWindow.orderBatchAtTick)) {
				this.deferLocalOrder(idHash, atTick, order, true, opts.playerId);
				this.emitHostCatchupWaitState();
				return false;
			}
			// One save pipe: the queue dedupes by idHash, coalesces rows into persist-cycles envelopes and
			// sends a snapshot only after every row with `atTick <= snapshot.tick` (causal order).
			return this.enqueueHostOrder(order, atTick, idHash, opts.playerId);
		}
		return this.appendOrderViaApi(order, atTick, idHash, allowDeferralOnHostLag);
	}

	/**
	 * Host: queue one order row (idempotent per idHash). Resolves true on server ack, false on rejection.
	 * `playerId` marks a joiner's mesh row the host relays (sent as that row's `playerId` in persist-cycles).
	 */
	private enqueueHostOrder(order: BattleOrder, atTick: number, idHash: string, playerId?: string): Promise<boolean> {
		const queue = this.hostPersistQueue;
		if (queue == null) {
			return Promise.resolve(false);
		}
		this.hostUnackedAppends.set(idHash, atTick);
		this.hostQueuedRowKeys.add(idHash);
		const landed = queue.enqueueOrder(
			this.isRelayedPlayerId(playerId) ? { idHash, atTick, order, playerId } : { idHash, atTick, order },
		);
		void landed.then(() => {
			this.hostQueuedRowKeys.delete(idHash);
		});
		return landed;
	}

	/** Accept window the queue consults: heartbeat tail, widened by the last checkpoint the server accepted. */
	private getHostQueueWindow(): HostPersistWindow {
		const own = this.snapshotPersistence.getAcceptedCheckpointAppendWindow();
		const hostTick = this.latestHeartbeatHostTick;
		if (own != null && own.hostTick > hostTick) {
			return { hostTick: own.hostTick, orderBatchAtTick: own.orderBatchAtTick };
		}
		return { hostTick, orderBatchAtTick: this.latestHeartbeatPausedAtTick };
	}

	/**
	 * Queue send handler: one HTTP save. Rejection / deferral handling stays inside the called methods
	 * (`tick_in_past` -> soft-align or resync, `not_unit_owner` -> resync, network error -> row re-deferred for the
	 * next flush); the queue only learns accepted vs rejected per row.
	 */
	private async sendHostPersistEnvelope(
		envelope: HostPersistEnvelope<BattleOrder, PersistHostCyclesSnapshot, CanonicalToken | null | undefined>,
	): Promise<HostPersistSendResult> {
		const queueRows: Array<{ idHash: string; atTick: number; order: BattleOrder; playerId?: string }> = envelope.orders.map((o) =>
			this.isRelayedPlayerId(o.playerId)
				? { idHash: o.idHash, atTick: o.atTick, order: o.order, playerId: o.playerId }
				: { idHash: o.idHash, atTick: o.atTick, order: o.order },
		);
		const snap = envelope.snapshot;
		// Deferred host rows at or before the snapshot tick ride in front of it: the server appends them before
		// writing the snapshot. Sent after it they would be tick_in_past and dropped (lobbies AED201, A4ACFE).
		const behindSnapshot = snap != null ? this.takeDeferredHostRowsBehindSnapshot(snap, queueRows) : [];
		const rows = [...behindSnapshot, ...queueRows];
		try {
			// `appendBattleOrder` posts as the host, so a relayed joiner row always goes through persist-cycles.
			if (snap == null && rows.length === 1 && !this.isRelayedPlayerId(rows[0].playerId)) {
				const accepted = await this.appendOrderViaApi(rows[0].order, rows[0].atTick, rows[0].idHash, true);
				return { ok: true, rejectedIdHashes: accepted ? [] : [rows[0].idHash] };
			}
			if (snap != null && rows.length === 0) {
				const saved = await this.snapshotPersistence.postQueuedSnapshot(snap.payload, snap.token);
				return { ok: saved };
			}
			const accepted = await this.persistHostCyclesEnvelope({
				snapshot: snap?.payload ?? null,
				...(snap != null ? { snapshotToken: snap.token } : {}),
				rows,
				caller: 'hostPersistQueue',
			});
			void this.flushPendingHostMerges();
			return {
				ok: snap == null || this.snapshotPersistence.getLastSnapshotTick() === snap.tick,
				rejectedIdHashes: queueRows.filter((r) => !accepted.has(r.idHash)).map((r) => r.idHash),
			};
		} catch (err) {
			console.warn('[BattleNet] host persist queue send failed', err);
			for (const row of rows) {
				this.deferLocalOrder(row.idHash, row.atTick, row.order, true, row.playerId);
			}
			this.emitHostCatchupWaitState();
			return { ok: false };
		}
	}

	/**
	 * Deferred host rows (not in the save queue) with `atTick <= snapshot.tick`, oldest first, capped so the
	 * envelope stays within the server's row limit. A relayed joiner row keeps its `playerId`. Empty when the
	 * snapshot's token is stale: the envelope then drops the snapshot, and the rows would only be rejected as
	 * tick_ahead_of_host.
	 */
	private takeDeferredHostRowsBehindSnapshot(
		snap: { tick: number; token: CanonicalToken | null | undefined },
		queueRows: ReadonlyArray<{ idHash: string }>,
	): Array<{ idHash: string; atTick: number; order: BattleOrder; playerId?: string }> {
		if (!this.isHost) return [];
		const currentEngineEpoch = this.session.getTimeline?.()?.engineEpoch ?? 0;
		if (!isCanonicalTokenCurrent(snap.token, currentEngineEpoch)) return [];
		const inEnvelope = new Set(queueRows.map((r) => r.idHash));
		const room = Math.max(0, BATTLE_NET_MAX_DEFERRED_ORDERS - queueRows.length);
		return this.deferredLocalOrders
			.filter(
				(row) =>
					row.atTick <= snap.tick && !inEnvelope.has(row.idHash) && !this.hostQueuedRowKeys.has(row.idHash),
			)
			.sort((a, b) => a.atTick - b.atTick)
			.slice(0, room)
			.map((row) =>
				this.isRelayedPlayerId(row.playerId)
					? { idHash: row.idHash, atTick: row.atTick, order: row.order, playerId: row.playerId }
					: { idHash: row.idHash, atTick: row.atTick, order: row.order },
			);
	}

	private emitHostPersistQueueState(): void {
		const queue = this.hostPersistQueue;
		if (queue == null) {
			return;
		}
		const depth = queue.getDepth();
		this.emit('host-persist-queue', { depth, oldestUnackedAgeMs: queue.getOldestUnackedAgeMs() });
		if (depth > 0 && this.hostPersistQueueTimer == null) {
			this.hostPersistQueueTimer = setInterval(() => this.emitHostPersistQueueState(), HOST_PERSIST_QUEUE_REEMIT_MS);
		} else if (depth === 0 && this.hostPersistQueueTimer != null) {
			clearInterval(this.hostPersistQueueTimer);
			this.hostPersistQueueTimer = null;
		}
	}

	/** POST one order via `appendBattleOrder` (guest path, and the host queue's single-row send). */
	private async appendOrderViaApi(
		order: BattleOrder,
		atTick: number,
		idHash: string,
		allowDeferralOnHostLag: boolean,
	): Promise<boolean> {
		// Read before the POST: recovery may clear the mark while it is in flight.
		const meshResend = this.unsettledMeshResends.has(idHash);
		let res: {
			accepted: boolean;
			idHash: string;
			rejectedReason?: string;
			maxAllowedTick?: number;
			minAllowedTick?: number;
			hostTick?: number;
			hostFingerprint?: string | null;
		};
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: atTick,
			severity: 'info',
			gameId: this.gameId,
			message: 'appendBattleOrder POST attempt',
			context: {
					its: this.itsDiag(),
				idHash,
				atTick,
				unitId: order.unitId,
				abilityId: order.abilityId,
				allowDeferralOnHostLag,
				isHost: this.isHost,
				lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
				lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
				localEngineTick: this.session.getEngineTick(),
				localLatestFingerprintTick: this.session.getLatestFingerprint()?.tick ?? null,
				isPausedForOrderSync: this.session.isPausedForOrderSync(),
				queuedDeferredBeforePost: this.deferredLocalOrders.length,
			},
		});
		try {
			res = await this.api.appendBattleOrder(this.lobbyId, this.gameId, {
				playerId: this.playerId,
				atTick,
				order,
				idHash,
				finalized: order.endTurn === true,
			});
		} catch (_error) {
			const err = _error instanceof Error ? _error.message : String(_error);
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				gameId: this.gameId,
				message: 'appendBattleOrder POST failed before response',
				context: {
					idHash,
					atTick,
					unitId: order.unitId,
					abilityId: order.abilityId,
					error: err,
					isHost: this.isHost,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					localEngineTick: this.session.getEngineTick(),
					localLatestFingerprintTick: this.session.getLatestFingerprint()?.tick ?? null,
					isPausedForOrderSync: this.session.isPausedForOrderSync(),
					queuedDeferredBeforeEnqueue: this.deferredLocalOrders.length,
				},
			});
			this.deferLocalOrder(idHash, atTick, order, true);
			logToLobbyLog({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				logType: 'debug',
				gameId: this.gameId,
				message: 'appendBattleOrder network error; deferred for retry',
				context: { abilityId: order.abilityId, unitId: order.unitId },
			});
			this.emitHostCatchupWaitState();
			return false;
		}
		if (res.accepted || res.rejectedReason !== 'tick_ahead_of_host') {
			this.unsettledMeshResends.delete(idHash); // settled; `tick_ahead_of_host` keeps the row deferred for a retry
		}
		this.updateHeartbeatFromAppendResponse(res);
		this.emitHostPersistBacklogState();
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: atTick,
			severity: res.accepted ? 'info' : 'warn',
			gameId: this.gameId,
			message: res.accepted ? 'appendBattleOrder POST response accepted' : 'appendBattleOrder POST response not accepted',
			context: {
				idHash,
				atTick,
				unitId: order.unitId,
				abilityId: order.abilityId,
				accepted: res.accepted,
				rejectedReason: res.rejectedReason ?? null,
				maxAllowedTick: res.maxAllowedTick ?? null,
				minAllowedTick: res.minAllowedTick ?? null,
				serverHostTickAtAppend: res.hostTick ?? null,
				serverHostFingerprintAtAppend: res.hostFingerprint ?? null,
				queuedDeferredAtResponse: this.deferredLocalOrders.length,
			},
		});
		this.appliedOrderIdHashes.add(res.idHash || idHash);
		if (res.accepted) {
			this.deferredLocalOrders = this.deferredLocalOrders.filter((item) => item.idHash !== idHash);
			this.sendSyncNudge('order-appended', atTick);
			if (!this.isHost) {
				this.orderQueue.noteAcceptedOurPostAtTick(atTick);
				const t =
					typeof res.hostTick === 'number' && !Number.isNaN(res.hostTick)
						? res.hostTick
						: this.latestHeartbeatHostTick;
				this.previouslySyncedAtTick = t;
				this.hostAnchorWaitStartedAtMs = null;
				this.hostAnchorResyncEmittedForCurrentStall = false;
			}
			logToLobbyLog({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'log',
				logType: 'debug',
				gameId: this.gameId,
				message: 'appendBattleOrder accepted',
				context: {
					abilityId: order.abilityId,
					unitId: order.unitId,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					serverHostTickAtAppend: res.hostTick ?? null,
					serverHostFingerprintAtAppend: res.hostFingerprint ?? null,
				},
			});
			this.emitHostCatchupWaitState();
			if (this.isHost) {
				this.hostUnackedAppends.delete(idHash);
				// Background: the local engine never waits on merge-applied, so neither does the caller
				// (an ITS commit's spinner). Merge failures retry and resync inside SnapshotPersistence.
				void this.mergeAfterHostAppend(atTick);
			}
			return true;
		}
		if (allowDeferralOnHostLag && res.rejectedReason === 'tick_ahead_of_host') {
			this.deferLocalOrder(idHash, atTick, order, true);
			if (!this.isHost && this.session.isPausedForOrderSync()) {
				this.syncStatusController.presentWaitingForHostOptimisticQueued();
			}
			this.emitHostCatchupWaitState();
			logToLobbyLog({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				logType: 'debug',
				gameId: this.gameId,
				message: 'appendBattleOrder rejected tick_ahead_of_host; deferred client POST',
				context: {
					maxAllowedTick: res.maxAllowedTick,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					serverHostTickAtAppend: res.hostTick ?? null,
					serverHostFingerprintAtAppend: res.hostFingerprint ?? null,
				},
			});
			return false;
		}
		if (!allowDeferralOnHostLag && res.rejectedReason === 'tick_ahead_of_host') {
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				gameId: this.gameId,
				message: 'forced deferred POST retry still ahead of host; keeping order queued',
				context: {
					idHash,
					maxAllowedTick: res.maxAllowedTick ?? null,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					latestHeartbeatPausedAtTick: this.latestHeartbeatPausedAtTick,
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					serverHostTickAtAppend: res.hostTick ?? null,
					serverHostFingerprintAtAppend: res.hostFingerprint ?? null,
				},
			});
			this.emitHostCatchupWaitState();
			return false;
		}
		if (res.rejectedReason === 'tick_in_past' && meshResend) {
			// The host already applied and relayed this row over the mesh before the batch closed: nothing to repair.
			this.deferredLocalOrders = this.deferredLocalOrders.filter((item) => item.idHash !== idHash);
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'info',
				gameId: this.gameId,
				message: 'mesh order: HTTP resend rejected tick_in_past (host already recorded it); ignored',
				context: {
					idHash,
					atTick,
					unitId: order.unitId,
					serverHostTickAtAppend: res.hostTick ?? null,
				},
			});
			return false;
		}
		if (res.rejectedReason === 'tick_in_past') {
			this.emitRejectedOrderSyncDetail(res.rejectedReason);
			const hostTick = typeof res.hostTick === 'number' ? res.hostTick : this.latestHeartbeatHostTick;
			this.removeUnpostableDeferredRows(hostTick, idHash);
			const hostFp =
				typeof res.hostFingerprint === 'string' && res.hostFingerprint !== ''
					? res.hostFingerprint
					: this.heartbeatState.getLatestHostFingerprint();
			const localRow =
				hostTick >= 0 ? this.session.getFingerprintRange(hostTick, hostTick)[0] : null;
			const fingerprintsAgree =
				hostFp != null && localRow != null && localRow.fp === hostFp;
			logToLobbyLog({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				logType: 'desync',
				gameId: this.gameId,
				message: fingerprintsAgree
					? 'appendBattleOrder rejected tick_in_past; soft-aligning to host pause plane'
					: 'appendBattleOrder rejected tick_in_past; requesting resync',
				context: {
					minAllowedTick: res.minAllowedTick,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					serverHostTickAtAppend: res.hostTick ?? null,
					serverHostFingerprintAtAppend: res.hostFingerprint ?? null,
					fingerprintsAgree,
					localFingerprintAtHostTail: localRow?.fp?.slice(0, 12) ?? null,
				},
			});
			if (fingerprintsAgree) {
				void this.softAlignAfterStaleOrderBatch('tick-in-past');
			} else {
				this.requestResync('tick-in-past');
			}
			return false;
		}
		if (res.rejectedReason === 'not_unit_owner' || res.rejectedReason === 'unknown_unit') {
			this.emitRejectedOrderSyncDetail(res.rejectedReason);
			this.deferredLocalOrders = this.deferredLocalOrders.filter((item) => item.idHash !== idHash);
			this.hostUnackedAppends.delete(idHash);
			logToLobbyLog({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: atTick,
				severity: 'warn',
				logType: 'desync',
				gameId: this.gameId,
				message: `appendBattleOrder rejected ${res.rejectedReason}; requesting resync`,
				context: { unitId: order.unitId },
			});
			this.requestResync(res.rejectedReason === 'not_unit_owner' ? 'not-unit-owner' : 'unknown-unit');
			return false;
		}
		// Duplicate/other non-ahead responses mean the server already has this order or
		// cannot use it; keep local optimistic state transient and drop the deferred row.
		this.deferredLocalOrders = this.deferredLocalOrders.filter((item) => item.idHash !== idHash);
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: atTick,
			severity: 'warn',
			gameId: this.gameId,
			message:
				'appendBattleOrder HTTP 200 but not appended — no rejectedReason (usually duplicate idHash on server)',
			context: {
				idHash,
				abilityId: order.abilityId,
				unitId: order.unitId,
				lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
				lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
				serverHostTickAtAppend: res.hostTick ?? null,
				serverHostFingerprintAtAppend: res.hostFingerprint ?? null,
				note: 'If server duplicate is a false positive, investigate 32-bit idHash collisions.',
			},
		});
		this.hostUnackedAppends.delete(idHash);
		if (this.isHost) {
			await this.mergeAppliedOrdersForBatchOnServer(atTick);
			await this.flushPendingHostMerges();
		}
		return false;
	}

	private hasUnackedHostAppendForBatch(batchAtTick: number): boolean {
		for (const tick of this.hostUnackedAppends.values()) {
			if (tick === batchAtTick) {
				return true;
			}
		}
		return this.deferredLocalOrders.some((row) => row.atTick === batchAtTick);
	}

	/** Host: merge the batch whose append was just accepted, then any merges that were waiting on it. */
	private async mergeAfterHostAppend(atTick: number): Promise<void> {
		try {
			await this.mergeAppliedOrdersForBatchOnServer(atTick);
			await this.flushPendingHostMerges();
		} catch (err) {
			console.error('[BattleNet] merge after host append failed', err);
		}
	}

	private async flushPendingHostMerges(): Promise<void> {
		if (!this.isHost || this.pendingMergeTicks.size === 0) {
			return;
		}
		for (const tick of [...this.pendingMergeTicks]) {
			if (!this.hasUnackedHostAppendForBatch(tick)) {
				await this.mergeAppliedOrdersForBatchOnServer(tick);
			}
		}
	}

	private get latestHeartbeatHostTick(): number {
		return this.heartbeatState.getLatestHostTick();
	}

	private get latestHeartbeatPausedAtTick(): number | null {
		return this.heartbeatState.getLatestPausedAtTick();
	}

	private set latestHeartbeatPausedAtTick(value: number | null) {
		this.heartbeatState.setLatestPausedAtTick(value);
	}

	private updateLastSeenHeartbeat(hostTick: number): void {
		this.heartbeatState.updateLastSeenHeartbeat(hostTick);
	}

	private updateHeartbeatFromAppendResponse(res: { hostTick?: number; hostFingerprint?: string | null }): void {
		this.heartbeatState.updateHeartbeatFromAppendResponse(res);
	}

	private getLastHeartbeatAgeMs(): number | null {
		return this.heartbeatState.getLastHeartbeatAgeMs();
	}

	private getHostEnvelopeWindow(pollHostTick: number): {
		hostTick: number;
		orderBatchAtTick: number | null;
		snapshot: PersistHostCyclesSnapshot | null;
	} {
		const snapshot = this.snapshotPersistence.getPendingPauseSnapshotForEnvelope();
		const own = this.snapshotPersistence.getOwnCheckpointAppendWindow();
		// An in-flight pause checkpoint rides in the envelope. An accepted one still bounds a heartbeat
		// that lags it, e.g. a poll that started before the save but landed after it (lobby 9CA938).
		if (own != null && (snapshot != null || own.hostTick > pollHostTick)) {
			return { hostTick: own.hostTick, orderBatchAtTick: own.orderBatchAtTick, snapshot };
		}
		return {
			hostTick: pollHostTick,
			orderBatchAtTick: this.latestHeartbeatPausedAtTick,
			snapshot: null,
		};
	}

	private async persistHostCyclesEnvelope(args: {
		snapshot: PersistHostCyclesSnapshot | null;
		/** Token the snapshot was minted with (queue path); defaults to the pending pause snapshot's token. */
		snapshotToken?: CanonicalToken | null;
		/** `playerId`: a joiner's mesh row the host relays (omitted: the host's own row). */
		rows: Array<{ idHash: string; atTick: number; order: BattleOrder; playerId?: string }>;
		caller?: string;
	}): Promise<Set<string>> {
		const orders = args.rows.slice(0, BATTLE_NET_MAX_DEFERRED_ORDERS);
		if (orders.length === 0) {
			return new Set();
		}
		const mergeBatchTicks = [...new Set(orders.map((row) => row.atTick).filter((tick) => tick >= 1))];
		for (const row of orders) {
			this.hostUnackedAppends.set(row.idHash, row.atTick);
		}
		let res: PersistHostCyclesResult;
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: orders[0]?.atTick ?? this.session.getEngineTick(),
			severity: 'info',
			gameId: this.gameId,
			message: 'persistHostCycles POST attempt',
			context: {
					its: this.itsDiag(),
				orderCount: orders.length,
				mergeBatchTicks,
				snapshotTick: args.snapshot?.tick ?? null,
				idHashes: orders.map((row) => row.idHash),
				relayedRows: orders
					.filter((row) => this.isRelayedPlayerId(row.playerId))
					.map((row) => ({ idHash: row.idHash, playerId: row.playerId })),
				caller: args.caller ?? 'unknown',
				orderAtTicks: orders.map((row) => row.atTick),
				rowsBehindSnapshot:
					args.snapshot != null
						? orders.filter((row) => row.atTick <= args.snapshot!.tick).map((row) => row.atTick)
						: [],
				heartbeatHostTick: this.latestHeartbeatHostTick,
				heartbeatPausedAtTick: this.latestHeartbeatPausedAtTick,
				engineTick: this.session.getEngineTick(),
				deferredAtTicks: this.deferredLocalOrders.map((row) => row.atTick),
			},
		});
		// Check if the pending snapshot's token is still current before including it in the envelope
		let snapshotToInclude: PersistHostCyclesSnapshot | null = args.snapshot;
		if (snapshotToInclude != null) {
			const snapshotToken =
				'snapshotToken' in args
					? args.snapshotToken
					: this.snapshotPersistence.getPendingPauseSnapshotToken();
			const currentEngineEpoch = this.session.getTimeline?.()?.engineEpoch ?? 0;
			if (!isCanonicalTokenCurrent(snapshotToken, currentEngineEpoch)) {
				logToLobbyLogBattleSync({
					lobbyClient: this.api as unknown as LobbyClient,
					lobbyId: this.lobbyId,
					playerId: this.playerId,
					tick: snapshotToInclude.tick,
					severity: 'warn',
					gameId: this.gameId,
					message: 'diag: persistHostCycles envelope skipping snapshot (stale token)',
					context: {
						snapshotTick: snapshotToInclude.tick,
						tokenEpoch: snapshotToken?.engineEpoch ?? null,
						currentEpoch: currentEngineEpoch,
					},
				});
				snapshotToInclude = null;
			}
		}
		try {
			res = await this.api.persistHostCycles(this.lobbyId, this.gameId, {
				playerId: this.playerId,
				...(snapshotToInclude != null ? { snapshot: snapshotToInclude } : {}),
				orders: orders.map((row) => {
					const wire = {
						atTick: row.atTick,
						order: row.order,
						idHash: row.idHash,
						finalized: row.order.endTurn === true,
					};
					// Relayed joiner row: the server runs its accept rules (unit owner, admin take-over) for that player.
					return this.isRelayedPlayerId(row.playerId) ? { ...wire, playerId: row.playerId } : wire;
				}),
				mergeBatchTicks,
			});
		} catch (_error) {
			const err = _error instanceof Error ? _error.message : String(_error);
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: orders[0]?.atTick ?? this.session.getEngineTick(),
				severity: 'warn',
				gameId: this.gameId,
				message: 'persistHostCycles POST failed before response',
				context: { error: err, orderCount: orders.length },
			});
			for (const row of orders) {
				this.deferLocalOrder(row.idHash, row.atTick, row.order, true, row.playerId);
			}
			this.emitHostCatchupWaitState();
			return new Set();
		}
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: orders[0]?.atTick ?? this.session.getEngineTick(),
			severity: res.rejectedReason ? 'warn' : 'info',
			gameId: this.gameId,
			message: 'diag: persistHostCycles response',
			context: {
					its: this.itsDiag(),
				caller: args.caller ?? 'unknown',
				requestedAtTicks: orders.map((row) => row.atTick),
				requestedSnapshotTick: args.snapshot?.tick ?? null,
				sentSnapshotTick: snapshotToInclude?.tick ?? null,
				acceptedIdHashes: res.acceptedIdHashes,
				rejectedReason: res.rejectedReason ?? null,
				serverHostTickAfter: res.hostTick ?? null,
				serverSnapshotTick: res.snapshotTick ?? null,
				minAllowedTick: res.minAllowedTick ?? null,
				maxAllowedTick: res.maxAllowedTick ?? null,
			},
		});
		this.updateHeartbeatFromAppendResponse(res);
		if (snapshotToInclude != null) {
			this.snapshotPersistence.noteEnvelopeSnapshotApplied(snapshotToInclude);
		}
		this.emitHostPersistBacklogState();
		const acceptedSet = new Set(res.acceptedIdHashes);
		const acceptedTicks = new Set(orders.filter((row) => acceptedSet.has(row.idHash)).map((row) => row.atTick));
		for (const tick of acceptedTicks) {
			this.sendSyncNudge('order-appended', tick);
		}
		for (const row of orders) {
			if (acceptedSet.has(row.idHash)) {
				this.deferredLocalOrders = this.deferredLocalOrders.filter((item) => item.idHash !== row.idHash);
				this.hostUnackedAppends.delete(row.idHash);
				this.pendingMergeTicks.delete(row.atTick);
			} else {
				this.deferLocalOrder(row.idHash, row.atTick, row.order, true, row.playerId);
			}
		}
		this.emitHostCatchupWaitState();
		const rejected = orders.find((row) => !acceptedSet.has(row.idHash));
		if (res.rejectedReason === 'tick_in_past' && rejected) {
			this.emitRejectedOrderSyncDetail(res.rejectedReason);
			const hostTick = typeof res.hostTick === 'number' ? res.hostTick : this.latestHeartbeatHostTick;
			this.removeUnpostableDeferredRows(hostTick, rejected.idHash);
			const hostFp =
				typeof res.hostFingerprint === 'string' && res.hostFingerprint !== ''
					? res.hostFingerprint
					: this.heartbeatState.getLatestHostFingerprint();
			const localRow =
				hostTick >= 0 ? this.session.getFingerprintRange(hostTick, hostTick)[0] : null;
			const fingerprintsAgree = hostFp != null && localRow != null && localRow.fp === hostFp;
			if (fingerprintsAgree) {
				void this.softAlignAfterStaleOrderBatch('tick-in-past');
			} else {
				this.requestResync('tick-in-past');
			}
		} else if (
			(res.rejectedReason === 'not_unit_owner' || res.rejectedReason === 'unknown_unit') &&
			rejected
		) {
			this.emitRejectedOrderSyncDetail(res.rejectedReason);
			this.deferredLocalOrders = this.deferredLocalOrders.filter((item) => item.idHash !== rejected.idHash);
			this.hostUnackedAppends.delete(rejected.idHash);
			this.requestResync(res.rejectedReason === 'not_unit_owner' ? 'not-unit-owner' : 'unknown-unit');
		}
		return acceptedSet;
	}

	/**
	 * Removes every deferred row the server can never append: `atTick <= hostTick` (the append window is
	 * `hostTick < atTick`, see {@link isAppendAtTickAccepted}), plus `alsoIdHash` (a row the server just rejected).
	 * Rows for one unit and tick (draft + confirm) leave the queue together, never one at a time: in lobby
	 * 810373 the draft was rejected and dropped while its confirm stayed queued forever, blocking every flush.
	 */
	private removeUnpostableDeferredRows(
		hostTick: number,
		alsoIdHash?: string,
	): Array<{ idHash: string; atTick: number }> {
		// Host: rows still queued (not in flight) behind the tail would block every snapshot behind them.
		const queuedDropped =
			this.hostPersistQueue?.dropOrders(
				(item) => item.idHash === alsoIdHash || (hostTick >= 0 && item.atTick <= hostTick),
			) ?? [];
		for (const dropped of queuedDropped) {
			this.hostQueuedRowKeys.delete(dropped.idHash);
		}
		const deferredRemoved = this.deferredLocalOrders.filter(
			(item) => item.idHash === alsoIdHash || (hostTick >= 0 && item.atTick <= hostTick),
		);
		const removedById = new Map<string, { idHash: string; atTick: number }>();
		for (const item of [...deferredRemoved, ...queuedDropped]) {
			removedById.set(item.idHash, { idHash: item.idHash, atTick: item.atTick });
		}
		const removed = [...removedById.values()];
		if (removed.length === 0) {
			if (alsoIdHash != null) {
				this.ourOrdersAwaitingServerRange.delete(alsoIdHash);
				this.hostUnackedAppends.delete(alsoIdHash);
			}
			return [];
		}
		const removedIds = new Set(removed.map((item) => item.idHash));
		if (alsoIdHash != null) removedIds.add(alsoIdHash);
		this.deferredLocalOrders = this.deferredLocalOrders.filter((item) => !removedIds.has(item.idHash));
		for (const id of removedIds) {
			this.ourOrdersAwaitingServerRange.delete(id);
			this.hostUnackedAppends.delete(id);
		}
		return removed.map((item) => ({ idHash: item.idHash, atTick: item.atTick }));
	}

	/**
	 * Same recovery as an append `tick_in_past` rejection: soft-align when the local sim agrees with the host
	 * at `hostTick`, otherwise full resync.
	 */
	private realignAfterStaleOrderRows(reason: string, hostTick: number): void {
		const hostFp = this.heartbeatState.getLatestHostFingerprint();
		const localRow = hostTick >= 0 ? this.session.getFingerprintRange(hostTick, hostTick)[0] : null;
		const fingerprintsAgree = hostFp != null && localRow != null && localRow.fp === hostFp;
		if (fingerprintsAgree) {
			void this.softAlignAfterStaleOrderBatch(reason);
		} else {
			this.requestResync(reason);
		}
	}

	/**
	 * Host rows are enqueued, not awaited: the poll must never wait on a save. `awaitHostSettled` is only for
	 * the pause-snapshot ACK flush, where the accept window is the one the queue already holds.
	 */
	private async flushDeferredOrdersUpTo(
		hostTick: number,
		opts: { awaitHostSettled?: boolean } = {},
	): Promise<void> {
		// Poll and pause-snapshot ACK both flush; overlapping runs would POST the same rows twice.
		if (this.deferredLocalOrders.length === 0 || this.isFlushingDeferredOrders) {
			return;
		}
		this.isFlushingDeferredOrders = true;
		let enqueued: Array<Promise<boolean>> = [];
		try {
			enqueued = await this.flushDeferredOrdersUpToUnguarded(hostTick);
		} finally {
			this.isFlushingDeferredOrders = false;
		}
		if (opts.awaitHostSettled && enqueued.length > 0) {
			await Promise.all(enqueued);
		}
	}

	/** Returns the host queue promises for rows it enqueued (empty for guests). */
	private async flushDeferredOrdersUpToUnguarded(hostTick: number): Promise<Array<Promise<boolean>>> {
		const hostEnqueued: Array<Promise<boolean>> = [];
		// Host only: the host flush never POSTs rows behind the tail (isAppendAtTickAccepted), so without this they
		// would stay queued forever. A non-host POSTs them and handles the server's tick_in_past rejection.
		const unpostable = this.isHost ? this.removeUnpostableDeferredRows(hostTick) : [];
		if (unpostable.length > 0) {
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: this.session.getEngineTick(),
				severity: 'warn',
				gameId: this.gameId,
				message: 'flushDeferredOrdersUpTo dropped deferred rows at or before host tail (server would reject tick_in_past)',
				context: {
					heartbeatHostTick: hostTick,
					droppedRows: unpostable,
					remainingDeferredCount: this.deferredLocalOrders.length,
				},
			});
			this.emitRejectedOrderSyncDetail('tick_in_past');
			this.emitHostCatchupWaitState();
			this.realignAfterStaleOrderRows('deferred-behind-host-tail', hostTick);
			return hostEnqueued;
		}
		this.deferredLocalOrders.sort((a, b) => a.atTick - b.atTick);
		const pending = [...this.deferredLocalOrders];
		// Host: same window persistOrder gates on, so a row passed here is not re-deferred there.
		const hostWindow = this.isHost ? this.getHostEnvelopeWindow(hostTick) : null;
		const orderBatchHeartbeat = hostWindow?.orderBatchAtTick ?? this.latestHeartbeatPausedAtTick;
		const windowHostTick = hostWindow?.hostTick ?? hostTick;
		const maxEligibleAtTick = this.isHost
			? maxAllowedAppendTick(windowHostTick, orderBatchHeartbeat)
			: hostTick + 1;
		const engineTick = this.session.getEngineTick();
		let flushAttempted = 0;
		for (const item of pending) {
			const blocked = this.isHost
				? !isAppendAtTickAccepted(item.atTick, windowHostTick, orderBatchHeartbeat)
				: item.atTick > maxEligibleAtTick;
			if (blocked) {
				const blockedCount = pending.length - flushAttempted;
				const head = item;
				if (flushAttempted === 0) {
					const whyFlushSkipped =
						`no deferred POST this poll: earliest queued row is atTick=${head.atTick} but heartbeat hostTick=${hostTick} only allows POST for ${hostTick} < atTick <= ${maxEligibleAtTick}`;
					console.info('[BattleNet] flushDeferredOrdersUpTo skipped posting (all rows blocked)', {
						why: whyFlushSkipped,
						lobbyId: this.lobbyId,
						gameId: this.gameId,
						heartbeatHostTick: hostTick,
						maxEligibleAtTick,
						queuedCount: pending.length,
						deferredHeadIdHash: head.idHash,
					});
					logToLobbyLogBattleSync({
						lobbyClient: this.api as unknown as LobbyClient,
						lobbyId: this.lobbyId,
						playerId: this.playerId,
						tick: engineTick,
						severity: 'info',
						gameId: this.gameId,
						message: 'flushDeferredOrdersUpTo skipped: deferred atTick ahead of heartbeat host tail',
						context: {
							whyFlushSkipped,
							heartbeatHostTick: hostTick,
							maxEligibleAtTick,
							queuedDeferredCount: pending.length,
							earliestDeferredAtTick: head.atTick,
							earliestDeferredIdHash: head.idHash,
						},
					});
					logToLobbyLog({
						lobbyClient: this.api as unknown as LobbyClient,
						lobbyId: this.lobbyId,
						playerId: this.playerId,
						tick: engineTick,
						severity: 'info',
						logType: 'debug',
						gameId: this.gameId,
						message: 'flushDeferredOrdersUpTo skipped (host tail)',
						context: {
							why: whyFlushSkipped,
							heartbeatHostTick: hostTick,
							queuedCount: pending.length,
						},
					});
				} else if (blockedCount > 0) {
					const whyFlushSkippedPartial =
						`posted ${flushAttempted} deferred row(s); ${blockedCount} still blocked (need ${hostTick} < atTick <= ${maxEligibleAtTick}, next atTick=${head.atTick})`;
					console.info('[BattleNet] flushDeferredOrdersUpTo left rows blocked after partial flush', {
						why: whyFlushSkippedPartial,
						lobbyId: this.lobbyId,
						gameId: this.gameId,
						heartbeatHostTick: hostTick,
						maxEligibleAtTick,
						postedCount: flushAttempted,
						blockedCount,
						nextBlockedAtTick: head.atTick,
					});
					logToLobbyLogBattleSync({
						lobbyClient: this.api as unknown as LobbyClient,
						lobbyId: this.lobbyId,
						playerId: this.playerId,
						tick: engineTick,
						severity: 'info',
						gameId: this.gameId,
						message: 'flushDeferredOrdersUpTo partial: later deferred rows still ahead of host tail',
						context: {
							whyFlushSkipped: whyFlushSkippedPartial,
							heartbeatHostTick: hostTick,
							maxEligibleAtTick,
							postedDeferredCount: flushAttempted,
							stillQueuedCount: blockedCount,
							nextBlockedAtTick: head.atTick,
							nextBlockedIdHash: head.idHash,
						},
					});
					logToLobbyLog({
						lobbyClient: this.api as unknown as LobbyClient,
						lobbyId: this.lobbyId,
						playerId: this.playerId,
						tick: engineTick,
						severity: 'info',
						logType: 'debug',
						gameId: this.gameId,
						message: 'flushDeferredOrdersUpTo partial flush; rows remain queued',
						context: {
							why: whyFlushSkippedPartial,
							heartbeatHostTick: hostTick,
							postedCount: flushAttempted,
							blockedCount,
						},
					});
				}
				break;
			}
			if (this.isHost && this.hostQueuedRowKeys.has(item.idHash)) {
				// Already queued / in flight in the host save queue; the queue dedupes, skip the log noise.
				flushAttempted++;
				continue;
			}
			const skippedPastBatchApply = this.applyDeferredRowLocallyIfNeeded(item);
			const persisted = this.persistOrder(
				item.order,
				item.atTick,
				item.idHash,
				true,
				item.playerId != null ? { playerId: item.playerId } : {},
			);
			if (this.isHost) {
				hostEnqueued.push(persisted);
			} else {
				await persisted;
			}
			flushAttempted++;
			if (skippedPastBatchApply) {
				// Host has the order; local sim is ahead of that batch — align before more apply/POST.
				this.softAlignToHostPausePlane('deferred-past-batch-apply');
				break;
			}
		}
		if (this.isHost) {
			await this.flushPendingHostMerges();
		}
		return hostEnqueued;
	}

	private async maybeForceFlushDeferredOrder(hostTick: number): Promise<void> {
		if (this.deferredLocalOrders.length === 0) {
			return;
		}
		if (!this.session.isPausedForOrderSync()) {
			const why =
				`Watchdog POST force-retry arms only during an engine parallel order batch (${this.engineOrderSyncPauseSummary()}). ` +
				'Here the sim is not in that pause—deferred HTTP row(s) remain until hostTick catches up (flushDeferredOrdersUpTo) or a new waitingForOrders batch starts.';
			this.logDeferredWatchdogBranch(
				'skipped_not_paused_for_order_sync',
				hostTick,
				{},
				why,
			);
			logToLobbyLog({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: this.session.getEngineTick(),
				severity: 'info',
				logType: 'debug',
				gameId: this.gameId,
				message: 'deferred order watchdog skipped — engine not paused for order sync while deferred POST queued',
				context: {
					why,
					branch: 'skipped_not_paused_for_order_sync',
					hostTick,
					lastSeenHeartbeatHostTick: this.latestHeartbeatHostTick,
					queuedDeferredCount: this.deferredLocalOrders.length,
					latestHeartbeatPausedAtTick: this.latestHeartbeatPausedAtTick,
					stuckHeartbeats: this.hostCatchupHeartbeatStreak,
					localEngineTick: this.session.getEngineTick(),
					lastHeartbeatAgeMs: this.getLastHeartbeatAgeMs(),
					waitingForOrdersBatch: this.session.getWaitingForOrdersBatch(),
					engineOrderSyncPauseSummary: this.engineOrderSyncPauseSummary(),
				},
			});
			return;
		}
		if (this.hostCatchupHeartbeatStreak < BATTLE_NET_DEFERRED_FORCE_FLUSH_POLLS) {
			this.logDeferredWatchdogBranch(
				'skipped_streak_below_threshold',
				hostTick,
				{
					threshold: BATTLE_NET_DEFERRED_FORCE_FLUSH_POLLS,
				},
				`${this.engineOrderSyncPauseSummary()}. Deferred HTTP POST still queued; only ${this.hostCatchupHeartbeatStreak} heartbeat poll(s) saw paused+blocking (need ${BATTLE_NET_DEFERRED_FORCE_FLUSH_POLLS}) before forcing POST retry.`,
			);
			return;
		}
		if (this.hostCatchupHeartbeatStreak % BATTLE_NET_DEFERRED_FORCE_FLUSH_POLLS !== 0) {
			this.logDeferredWatchdogBranch(
				'skipped_not_on_retry_multiple',
				hostTick,
				{
					threshold: BATTLE_NET_DEFERRED_FORCE_FLUSH_POLLS,
				},
				`${this.engineOrderSyncPauseSummary()}. Deferred HTTP queued; force-retry aligns to every ${BATTLE_NET_DEFERRED_FORCE_FLUSH_POLLS} consecutive paused+blocking heartbeat polls.`,
			);
			return;
		}
		const oldestDeferred = [...this.deferredLocalOrders].sort((a, b) => a.atTick - b.atTick)[0];
		if (oldestDeferred == null) {
			this.logDeferredWatchdogBranch(
				'skipped_oldest_missing',
				hostTick,
				{},
				'Deferred queue reported non-empty but sorted head was missing (unexpected).',
			);
			return;
		}
		this.logDeferredWatchdogBranch(
			'forcing_retry',
			hostTick,
			{
				idHash: oldestDeferred.idHash,
				atTick: oldestDeferred.atTick,
			},
			`${this.engineOrderSyncPauseSummary()}. Stalled heartbeat threshold met — re-POST oldest deferred HTTP row.`,
		);
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: oldestDeferred.atTick,
			severity: 'warn',
			gameId: this.gameId,
			message: 'deferred order watchdog forcing POST retry while paused',
			context: {
				idHash: oldestDeferred.idHash,
				atTick: oldestDeferred.atTick,
				hostTick,
				stuckHeartbeats: this.hostCatchupHeartbeatStreak,
				queuedDeferredCount: this.deferredLocalOrders.length,
				latestHeartbeatPausedAtTick: this.latestHeartbeatPausedAtTick,
				waitingForOrdersBatch: this.session.getWaitingForOrdersBatch(),
				engineOrderSyncPauseSummary: this.engineOrderSyncPauseSummary(),
			},
		});
		const skippedPastBatchApply = this.applyDeferredRowLocallyIfNeeded(oldestDeferred);
		await this.persistOrder(oldestDeferred.order, oldestDeferred.atTick, oldestDeferred.idHash, false);
		if (skippedPastBatchApply) {
			this.softAlignToHostPausePlane('deferred-past-batch-apply');
		}
	}

	/**
	 * Human-readable snapshot of {@link GameEngine.waitingForOrders} for sync logs.
	 * That pause is raised when the tick loop finds player units that can act but still need orders
	 * for the parallel batch (see `GameEngine.collectParallelWaiters` / `commitDeferredOrderPauseAfterCompletedTick`).
	 */
	private engineOrderSyncPauseSummary(): string {
		return this.orderQueue.engineOrderSyncPauseSummary();
	}

	private logDeferredWatchdogBranch(
		branch: string,
		hostTick: number,
		extraContext: Record<string, unknown>,
		why: string,
	): void {
		this.orderQueue.logDeferredWatchdogBranch(branch, hostTick, extraContext, why);
	}

	private emitHostCatchupWaitState(): void {
		this.orderQueue.emitHostCatchupWaitState();
	}

	/**
	 * Host playahead cap: at a parallel-order pause, block new orders when local tick is
	 * {@link isHostPlayaheadOverCap} vs the last acknowledged completed tick. Under the cap
	 * (or while still playing), `blocking` is false — cards stay usable; catchup UI stays
	 * non-blocking from Step 2.
	 */
	private emitHostPersistBacklogState(): void {
		if (!this.isHost) {
			return;
		}
		const engineTick = this.session.getEngineTick();
		const acknowledgedCompletedTick = this.heartbeatState.getAcknowledgedCompletedTick();
		const blocking =
			this.session.isPausedForOrderSync() &&
			isHostPlayaheadOverCap(engineTick, acknowledgedCompletedTick);
		this.emit('host-persist-backlog', {
			blocking,
			acknowledgedCompletedTick,
			engineTick,
		});
	}

	/**
	 * Clears optimistic order tracking and non-host heartbeat/reconciler hint state at desync
	 * recovery entry (matches the pre-split `runDesyncRecovery` preamble). Deferred POST rows
	 * are preserved — see {@link OrderQueueController.resetLocalOptimisticOrdersOnResync}.
	 */
	resetForDesyncRecoveryEntry(): void {
		this.meshSequencer?.resetForRecovery();
		this.meshFollower?.resetForRecovery();
		this.nonHostPastAppliedHeartbeatLatch = false;
		this.hostUnackedAppends.clear();
		this.hostPersistQueue?.clear();
		this.hostQueuedRowKeys.clear();
		this.pendingMergeTicks.clear();
		this.orderQueue.resetLocalOptimisticOrdersOnResync();
		// Deferred rows survive recovery and are posted after it, so they keep their resend mark.
		for (const idHash of [...this.unsettledMeshResends]) {
			if (!this.deferredLocalOrders.some((row) => row.idHash === idHash)) {
				this.unsettledMeshResends.delete(idHash);
			}
		}
		this.resetNonHostAheadStreak();
		this.previouslySyncedAtTick = null;
		this.nonHostOptimisticPlayaheadAnchor = null;
		this.waitingForHostPausedStallSinceMs = null;
		this.waitingForHostPausedStallMaterialKey = null;
		this.immediateAlignSkipLogKey = null;
		this.structuralDivergenceLoggedForBatch = null;
		this.resetStuckPausedHostAheadStreak();
		this.heartbeatState.resetMaterialTracking();
		this.syncReconciler.setLastNonHostHbPausePlane(null);
		this.clearHostAnchorWaitState();
		this.emitBlockingHostPausePlane(false);
		this.waitingForHostUiPollStreak = 0;
		this.emit('waiting-for-host-poll-streak', { streak: 0 });
		this.emitHostCatchupWaitState();
		this.emitHostPersistBacklogState();
	}

	private resetNonHostAheadStreak(): void {
		this.syncReconciler.resetNonHostAheadStreak();
	}

	private clearHostAnchorWaitState(): void {
		this.hostAnchorWait.clearHostAnchorWaitState();
	}

	notePreviouslySyncedAnchorTick(hostAlignedTick: number): void {
		this.hostAnchorWait.notePreviouslySyncedAnchorTick(hostAlignedTick);
		this.nonHostOptimisticPlayaheadAnchor = null;
	}

	private emitBlockingHostPausePlane(blocking: boolean): void {
		this.syncReconciler.emitBlockingHostPausePlane(blocking);
	}

	private refreshHostAnchorWaitAndBlocking(engineTick: number, hb: BattleNetEventMap['heartbeat']): void {
		this.hostAnchorWait.refreshHostAnchorWaitAndBlocking(engineTick, hb);
	}

	/**
	 * Lobby 39E984: host is paused waiting for *this* player at an earlier batch while the local
	 * sim is blocked on a later pause plane. Soft-align immediately instead of waiting for the
	 * 15s waiting_for_host stall watchdog.
	 */
	private maybeImmediateAlignWhenHostExpectsLocalPlayer(
		engineTick: number,
		hb: BattleNetEventMap['heartbeat'],
	): void {
		if (this.isRecovering) {
			return;
		}
		if (!hb.hostPaused) {
			return;
		}
		const expecting = hb.expectingFromPlayerIds;
		if (!Array.isArray(expecting) || !expecting.includes(this.playerId)) {
			return;
		}
		const hostBatch = hb.orderBatchAtTick ?? hb.pausedAtTick;
		const localBatch = this.session.getWaitingForOrdersBatch();
		if (hostBatch == null || localBatch == null) {
			return;
		}
		if (localBatch.atTick <= hostBatch && engineTick <= hb.hostTick) {
			return;
		}
		if (!this.syncReconciler.computeBlockingNonHostPausePlane(engineTick, hb)) {
			return;
		}
		const kind = getTimelineKind(this.session);
		switch (kind) {
			case 'preview': {
				this.logImmediateAlignSkipped(
					'its_preview',
					engineTick,
					hostBatch,
					'ITS preview playahead in progress while host waits on us — not stuck',
				);
				return;
			}
			case 'canonical':
				break;
			default:
				assertNever(kind);
		}
		if (
			this.deferredLocalOrders.some((r) => r.atTick === hostBatch) ||
			this.orderQueue.hasAcceptedOurPostAtTick(hostBatch)
		) {
			this.logImmediateAlignSkipped(
				'deferred_or_accepted',
				engineTick,
				hostBatch,
				'local answer queued or POST already accepted at host batch — not stuck',
				{
					hasDeferredAtBatch: this.deferredLocalOrders.some((r) => r.atTick === hostBatch),
					hasAcceptedPostAtBatch: this.orderQueue.hasAcceptedOurPostAtTick(hostBatch),
				},
			);
			return;
		}
		if (this.heartbeatListsOurFinalizedOrderAt(hb, hostBatch)) {
			this.logImmediateAlignSkipped(
				'pending_finalized',
				engineTick,
				hostBatch,
				'heartbeat pendingOrders lists our finalized endTurn row at host batch — not stuck',
			);
			return;
		}
		// Playahead divergence observability (5E0F6B): a fingerprint mismatch here means the local
		// and host sims have genuinely diverged, not just fallen out of sync temporarily — escalate
		// this line's severity so it stands out from the routine soft-align warn.
		const localFpRowAtHostTick = this.session.getFingerprintRange(hb.hostTick, hb.hostTick)[0];
		const localFpAtHostTick = localFpRowAtHostTick?.fp ?? null;
		const hostFingerprint = hb.hostFingerprint ?? null;
		const fpMatchAtHostTick: boolean | null =
			localFpAtHostTick != null && hostFingerprint != null ? localFpAtHostTick === hostFingerprint : null;
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: engineTick,
			severity: fpMatchAtHostTick === false ? 'error' : 'warn',
			logType: 'desync',
			gameId: this.gameId,
			message:
				'host expects local player at earlier batch while local pause plane is ahead — soft-aligning',
			context: {
				engineTick,
				hostTick: hb.hostTick,
				hostBatchAtTick: hostBatch,
				localBatchAtTick: localBatch.atTick,
				expectingFromPlayerIds: expecting,
				localFpAtHostTick,
				hostFingerprint,
				fpMatchAtHostTick,
			},
		});
		this.softAlignToHostPausePlane('host-expects-local-player-ahead-batch');
	}

	private logImmediateAlignSkipped(
		guard: 'its_preview' | 'deferred_or_accepted' | 'pending_finalized',
		engineTick: number,
		hostBatch: number,
		why: string,
		extraContext: Record<string, unknown> = {},
	): void {
		const logKey = `${guard}|${hostBatch}`;
		if (this.immediateAlignSkipLogKey === logKey) {
			return;
		}
		this.immediateAlignSkipLogKey = logKey;
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: engineTick,
			severity: 'info',
			gameId: this.gameId,
			message: 'maybeImmediateAlignWhenHostExpectsLocalPlayer skipped — expected playahead, not stuck',
			context: {
				guard,
				why,
				hostBatchAtTick: hostBatch,
				engineTick,
				...extraContext,
			},
		});
	}

	private heartbeatListsOurFinalizedOrderAt(
		hb: BattleNetEventMap['heartbeat'],
		hostBatch: number,
	): boolean {
		const pending = hb.pendingOrders;
		if (!Array.isArray(pending)) {
			return false;
		}
		for (const row of pending) {
			if (typeof row !== 'object' || row == null) {
				continue;
			}
			if (row.playerId !== this.playerId || row.atTick !== hostBatch) {
				continue;
			}
			if (row.finalized === false) {
				continue;
			}
			const order = row.order;
			if (typeof order !== 'object' || order == null) {
				continue;
			}
			if ((order as BattleOrder).endTurn !== true) {
				continue;
			}
			return true;
		}
		return false;
	}

	private materialKeyForHostTailStall(hb: BattleNetEventMap['heartbeat']): string {
		return `${hb.hostTick}|${hb.hostFingerprint ?? ''}`;
	}

	private updateNonHostOptimisticAnchor(engineTick: number, hb: BattleNetEventMap['heartbeat']): void {
		if (engineTick <= hb.hostTick) {
			this.nonHostOptimisticPlayaheadAnchor = null;
			return;
		}
		if (this.nonHostOptimisticPlayaheadAnchor == null) {
			this.nonHostOptimisticPlayaheadAnchor = {
				hostTick: hb.hostTick,
				localTick: engineTick,
				startedAtMs: Date.now(),
			};
		}
	}

	private maybeDetectOptimisticPlaybackTrueDesync(engineTick: number, hb: BattleNetEventMap['heartbeat']): void {
		const anchor = this.nonHostOptimisticPlayaheadAnchor;
		if (anchor == null) {
			return;
		}
		if (!hb.hostPaused || !this.session.isPausedForOrderSync()) {
			return;
		}
		if (hb.hostTick === anchor.hostTick || engineTick === anchor.localTick) {
			return;
		}
		if (hb.hostTick === engineTick) {
			return;
		}
		const localRow = this.session.getFingerprintRange(hb.hostTick, hb.hostTick)[0];
		const localLatest = this.session.getLatestFingerprint();
		const hostTailFp = hb.hostFingerprint;
		// Benign optimistic playahead: client submitted the last order and ran to a later
		// pause while the host is still catching up. Fingerprints at hostTick still match.
		// Only treat misaligned pauses as true desync when the host-tail hash disagrees
		// (or we have no local row to compare). Lobby BBA219 false-positived here.
		if (hostTailFp != null && localRow != null && localRow.fp === hostTailFp) {
			return;
		}
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: engineTick,
			severity: 'error',
			logType: 'desync',
			gameId: this.gameId,
			message: 'optimistic playahead divergence: host and client paused on misaligned ticks vs optimistic anchor',
			context: {
				anchor,
				engineTick,
				hostTick: hb.hostTick,
				hostPaused: hb.hostPaused,
				hostFingerprintHead: hostTailFp?.slice(0, 12) ?? null,
				orderBatchAtTick: hb.orderBatchAtTick,
				expectingFromPlayerIds: hb.expectingFromPlayerIds,
				localFingerprintAtHostTail: localRow?.fp?.slice(0, 12) ?? null,
				localLatestTick: localLatest?.tick ?? null,
				localLatestFpHead: localLatest?.fp?.slice(0, 12) ?? null,
			},
		});
		this.nonHostOptimisticPlayaheadAnchor = null;
		this.requestResync('optimistic-playback-divergence');
	}

	/**
	 * Structural-divergence observability (5E0F6B batch 580): the host is paused at parallel order
	 * batch `B` while the local sim already ran straight through `B` without ever forming its own
	 * pause there (the local pause plane sits at some other tick). If the local ring fingerprint at
	 * `hostTick` still *agrees* with the host's, this is not a hash mismatch — it is the preview/canon
	 * engine bug family (kept ITS preview timeline diverging from the host's canonical replay of the
	 * same wire order). Logs once per `B`; escalation stays on the existing align/desync paths.
	 */
	private maybeLogPausePlaneStructuralDivergence(engineTick: number, hb: BattleNetEventMap['heartbeat']): void {
		if (!hb.hostPaused) {
			return;
		}
		const hostBatch = hb.orderBatchAtTick ?? hb.pausedAtTick;
		if (hostBatch == null || engineTick <= hostBatch) {
			return;
		}
		const localPauseAtTick = this.session.getWaitingForOrdersBatch()?.atTick ?? null;
		if (localPauseAtTick === hostBatch) {
			return;
		}
		const hostFp = hb.hostFingerprint;
		if (hostFp == null || hostFp === '') {
			return;
		}
		const localRow = this.session.getFingerprintRange(hb.hostTick, hb.hostTick)[0];
		if (localRow == null || localRow.fp !== hostFp) {
			return;
		}
		const anchor = this.nonHostOptimisticPlayaheadAnchor;
		const playaheadAtSameHostTick = anchor != null && hb.hostTick === anchor.hostTick;
		if (playaheadAtSameHostTick) {
			const elapsedMs = Date.now() - anchor.startedAtMs;
			if (elapsedMs < BATTLE_NET_STRUCTURAL_DIVERGENCE_GRACE_MS) {
				return;
			}
			this.syncStatusController.setStatus(
				'waiting_for_host',
				'Local sim advanced ahead of the host during optimistic playahead; waiting for the host to catch up.',
			);
		}
		if (this.structuralDivergenceLoggedForBatch === hostBatch) {
			return;
		}
		this.structuralDivergenceLoggedForBatch = hostBatch;
		logToLobbyLogBattleSync({
			lobbyClient: this.api as unknown as LobbyClient,
			lobbyId: this.lobbyId,
			playerId: this.playerId,
			tick: engineTick,
			severity: 'error',
			logType: 'desync',
			gameId: this.gameId,
			message: 'pause plane structural divergence: host paused at batch local sim never formed',
			context: {
				hostTick: hb.hostTick,
				hostBatchAtTick: hostBatch,
				engineTick,
				localBatchAtTick: localPauseAtTick,
				hostFingerprintHead: hostFp.slice(0, 12),
				localFpAtHostTickHead: localRow.fp.slice(0, 12),
				optimisticPlayaheadAnchorHostTick: anchor?.hostTick ?? null,
				optimisticPlayaheadStartedAtMs: anchor?.startedAtMs ?? null,
				optimisticPlayaheadElapsedMs:
					anchor != null ? Date.now() - anchor.startedAtMs : null,
			},
		});
	}

	private tickNonHostWaitingForHostPausedStall(hb: BattleNetEventMap['heartbeat']): void {
		const material = this.materialKeyForHostTailStall(hb);
		const stalledPhase =
			this.syncStatusController.getStatus() === 'waiting_for_host' && this.session.isPausedForOrderSync();
		if (!stalledPhase) {
			this.waitingForHostPausedStallSinceMs = null;
			this.waitingForHostPausedStallMaterialKey = null;
			return;
		}
		if (this.waitingForHostPausedStallMaterialKey !== material) {
			this.waitingForHostPausedStallMaterialKey = material;
			this.waitingForHostPausedStallSinceMs = Date.now();
			return;
		}
		if (this.waitingForHostPausedStallSinceMs == null) {
			this.waitingForHostPausedStallSinceMs = Date.now();
			return;
		}
		if (Date.now() - this.waitingForHostPausedStallSinceMs >= BATTLE_NET_WAITING_HOST_PAUSED_STALL_MS) {
			this.waitingForHostPausedStallSinceMs = null;
			this.waitingForHostPausedStallMaterialKey = null;
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: this.session.getEngineTick(),
				severity: 'warn',
				logType: 'desync',
				gameId: this.gameId,
				message: 'waiting_for_host paused stall — heartbeat material unchanged; forcing full resync',
				context: {
					stallMs: BATTLE_NET_WAITING_HOST_PAUSED_STALL_MS,
					material,
				},
			});
			this.requestResync('waiting-for-host-paused-stall');
		}
	}

	/**
	 * Detector for the **stuck paused host ahead** deadlock: non-host client is paused for parallel
	 * order sync at local tick `N` while server `hostTick` has moved far ahead (e.g. `N+50`) because
	 * client missed intermediate order rows.
	 *
	 * Triggers when ALL hold for {@link BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_POLLS} consecutive polls:
	 *  - `!isHost`,
	 *  - `session.isPausedForOrderSync()`,
	 *  - `hostTick - engineTick >= BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_GAP`,
	 *  - heartbeat material `(hostTick, hostFingerprint)` changed **or** `ordersRecordCount` increased
	 *    (server moved forward) AND local `engineTick` did **not** advance.
	 *
	 * On trigger: force an order rescan from tick 0 (orders-first remediation). If after rescan the
	 * stall persists for {@link BATTLE_NET_STUCK_PAUSED_RESYNC_POLLS} more polls, escalate to
	 * `requestResync('stuck-paused-host-ahead')`.
	 */
	private async tickNonHostStuckPausedHostAhead(
		hb: BattleNetEventMap['heartbeat'],
		heartbeatMaterialChanged: boolean,
		ordersRecordCount: number | null,
	): Promise<void> {
		if (this.isHost) {
			this.resetStuckPausedHostAheadStreak();
			return;
		}
		const engineTick = this.session.getEngineTick();
		const paused = this.session.isPausedForOrderSync();
		const gap = hb.hostTick - engineTick;
		if (!paused || gap < BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_GAP) {
			this.resetStuckPausedHostAheadStreak();
			return;
		}
		// engine catching up — clear streak only when the host gap is closed (lobby 5E0F6B).
		if (
			this.stuckPausedHostAheadPrevEngineTick !== null &&
			engineTick > this.stuckPausedHostAheadPrevEngineTick
		) {
			if (
				engineTick >= hb.hostTick ||
				hb.hostTick - engineTick < BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_GAP
			) {
				this.resetStuckPausedHostAheadStreak();
				return;
			}
		}
		const ordersIncreased = ordersRecordCount !== null && ordersRecordCount > this.lastSeenOrdersRecordCount;
		const serverMoved = heartbeatMaterialChanged || ordersIncreased;
		const engineStalled =
			this.stuckPausedHostAheadPrevEngineTick === null ||
			engineTick === this.stuckPausedHostAheadPrevEngineTick;

		if (!serverMoved || !engineStalled) {
			// Conditions not met this poll — record current engineTick but do not count the poll.
			// (Tracking prev engineTick lets the next poll detect a stall vs progress.)
			this.stuckPausedHostAheadPrevEngineTick = engineTick;
			return;
		}

		this.stuckPausedHostAheadPollStreak += 1;
		this.stuckPausedHostAheadPrevEngineTick = engineTick;

		if (
			!this.stuckPausedHostAheadRescanDone &&
			this.stuckPausedHostAheadPollStreak >= BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_POLLS
		) {
			logToLobbyLogBattleSync({
				lobbyClient: this.api as unknown as LobbyClient,
				lobbyId: this.lobbyId,
				playerId: this.playerId,
				tick: engineTick,
				severity: 'info',
				gameId: this.gameId,
				message: 'stuck-paused host ahead: forcing order rescan from tick 0',
				context: {
					engineTick,
					hostTick: hb.hostTick,
					gap,
					streak: this.stuckPausedHostAheadPollStreak,
					orderBatchAtTick: hb.orderBatchAtTick,
					ordersRecordCount,
					lastSeenOrdersRecordCount: this.lastSeenOrdersRecordCount,
				},
			});
			await this.forceCatchupOrderRescan(hb.hostTick, ordersRecordCount);
			this.stuckPausedHostAheadRescanDone = true;
			this.stuckPausedHostAheadPostRescanPolls = 0;
			// Re-read engineTick — rescan may have applied orders that advanced the local sim.
			const engineTickAfter = this.session.getEngineTick();
			this.stuckPausedHostAheadPrevEngineTick = engineTickAfter;
			if (engineTickAfter >= hb.hostTick) {
				this.resetStuckPausedHostAheadStreak();
			}
			return;
		}

		if (this.stuckPausedHostAheadRescanDone) {
			this.stuckPausedHostAheadPostRescanPolls += 1;
			if (this.stuckPausedHostAheadPostRescanPolls >= BATTLE_NET_STUCK_PAUSED_RESYNC_POLLS) {
				logToLobbyLogBattleSync({
					lobbyClient: this.api as unknown as LobbyClient,
					lobbyId: this.lobbyId,
					playerId: this.playerId,
					tick: engineTick,
					severity: 'warn',
					logType: 'desync',
					gameId: this.gameId,
					message:
						'stuck-paused host ahead: rescan did not unblock client — requesting full resync',
					context: {
						engineTick,
						hostTick: hb.hostTick,
						gap,
						streak: this.stuckPausedHostAheadPollStreak,
						postRescanPolls: this.stuckPausedHostAheadPostRescanPolls,
						orderBatchAtTick: hb.orderBatchAtTick,
						ordersRecordCount,
					},
				});
				this.resetStuckPausedHostAheadStreak();
				this.requestResync('stuck-paused-host-ahead');
			}
		}
	}

	private resetStuckPausedHostAheadStreak(): void {
		this.stuckPausedHostAheadPollStreak = 0;
		this.stuckPausedHostAheadPrevEngineTick = null;
		this.stuckPausedHostAheadRescanDone = false;
		this.stuckPausedHostAheadPostRescanPolls = 0;
	}

	/**
	 * Force a full rescan of `applied + pending` orders from tick 0 to `hostTick`, applying any rows
	 * not already applied by the session (session dedupe + {@link appliedOrderIdHashes} alignment). Reuses {@link fetchAndApplyNewOrders} with
	 * `rescanOrdersFromTickZero: true` so the dedupe stays correct.
	 */
	private async forceCatchupOrderRescan(hostTick: number, serverOrderRecordCount: number | null): Promise<void> {
		// Reset the cursor so the next normal poll cannot skip rows we may have missed; the rescan
		// itself uses `sinceTick = 0` regardless of the cursor.
		this.lastOrderFetchSince = 0;
		await this.fetchAndApplyNewOrders(hostTick, {
			rescanOrdersFromTickZero: true,
			serverOrderRecordCount,
		});
	}

	private async flushFingerprints(): Promise<void> {
		await this.fingerprintBatcher.flush();
	}

	/**
	 * Ensures at least {@link HEARTBEAT_POLL_INTERVAL_MS} between battle heartbeat GETs across
	 * the poll loop, recovery, and alignment helpers (serialized so concurrent callers cannot bypass).
	 */
	private getBattleHeartbeatThrottled(opts?: {
		gameTick?: number;
		includePastApplied?: boolean;
		bypassThrottle?: boolean;
		tracePhase?: string;
	}): Promise<BattleHeartbeatApiResult> {
		return this.heartbeatHttp.getBattleHeartbeatThrottled(opts);
	}

	private emitRejectedOrderSyncDetail(rejectedReason?: string): void {
		this.syncStatusController.emitRejectedOrderSyncDetail(rejectedReason);
	}

	async tryBootstrapFromLatestCheckpoint(): Promise<boolean> {
		return this.recovery.tryBootstrapFromLatestCheckpoint();
	}

	async recoverFromLobbyInitialFingerprintMismatch(): Promise<boolean> {
		return this.recovery.recoverFromLobbyInitialFingerprintMismatch();
	}

	async replayMissionFromStart(): Promise<void> {
		return this.recovery.replayMissionFromStart();
	}

	private async runDesyncRecovery(reason: string): Promise<void> {
		return this.recovery.runDesyncRecovery(reason);
	}

	private emit<K extends keyof BattleNetEventMap>(event: K, payload: BattleNetEventMap[K]): void {
		this.events.emit(event, payload);
	}

	private publishSyncDebugBridge(hb: BattleNetEventMap['heartbeat']): void {
		this.pollLoop.publishSyncDebugBridge(hb);
		if (typeof window === 'undefined') {
			return;
		}
		const bridge = (window as unknown as { __minionBattlesSyncDebug?: Record<string, unknown> })
			.__minionBattlesSyncDebug;
		if (bridge == null) {
			return;
		}
		// Mesh orders: joiner follower state, or the host's open ledger ticks.
		bridge.meshSequenced = this.isMeshSequenced();
		bridge.meshOrdersEnabled = this.meshOrdersEnabled;
		bridge.meshOrders = this.meshFollower?.getDiag() ?? this.meshSequencer?.getDiag() ?? null;
	}
}

export class HostBattleNet extends BattleNet {
	constructor(args: BattleNetFactoryArgs) {
		super({ ...args, isHost: true });
	}
}

export class ClientBattleNet extends BattleNet {
	constructor(args: BattleNetFactoryArgs) {
		super({ ...args, isHost: false });
	}
}

export function createBattleNet(args: BattleNetFactoryArgs & { isHost: boolean }): BattleNet {
	return args.isHost ? new HostBattleNet(args) : new ClientBattleNet(args);
}
