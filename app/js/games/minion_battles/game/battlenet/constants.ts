import { FIXED_DT } from '../GameEngine';

export const INITIAL_STATE_RETRY_DELAY_MS = 500;
export const INITIAL_STATE_MAX_RETRIES = 20;

/**
 * Non-host, ahead of host tail, fingerprints agree: show "waiting for host" only after this many
 * unchanged-tail polls (~2s each).
 */
export const BATTLE_NET_T1_WAITING_POLLS = 10;
/** Same situation: initiate resync after this many polls. */
export const BATTLE_NET_T2_RESYNC_POLLS = 20;

/**
 * Battle overlay (non-host): heartbeat polls spent **paused for parallel orders** while status is
 * `waiting_for_host` before the top-left sync card appears. Aliases {@link BATTLE_NET_T1_WAITING_POLLS}.
 */
export const BATTLE_NET_WAITING_HOST_UI_SHOW_POLLS = BATTLE_NET_T1_WAITING_POLLS;
/**
 * Same stall: assume a desync and run full `BattleNet.requestResync` recovery.
 * Aliases {@link BATTLE_NET_T2_RESYNC_POLLS}.
 */
export const BATTLE_NET_WAITING_HOST_UI_FORCE_RESYNC_POLLS = BATTLE_NET_T2_RESYNC_POLLS;

/**
 * Non-host: while sync is `waiting_for_host` **and** the engine is paused for parallel orders,
 * if heartbeat material (`hostTick` + `hostFingerprint`) is unchanged for this long, force full resync
 * (host likely stuck applying merged orders).
 */
export const BATTLE_NET_WAITING_HOST_PAUSED_STALL_MS = 15_000;

/** Anchor tick stuck (`hostPaused` + host tail equals last proven sync tick): show bottom-centre "waiting for host". */
export const HOST_ANCHOR_WAIT_SHOW_MS = 2000;
/** Same situation: suspected failure — force hard resync. */
export const HOST_ANCHOR_RESYNC_MS = 10_000;

/**
 * Non-host structural-divergence observability: while `hostTick` still matches the tick
 * optimistic playahead began from, suppress the error log until this grace elapses.
 */
export const BATTLE_NET_STRUCTURAL_DIVERGENCE_GRACE_MS = 10_000;

/** Non-host: engine paused for orders while local tick is behind heartbeat hostTick. */
export const RESYNC_REASON_PAUSED_BEHIND_HOST_TAIL = 'paused-behind-host-tail';
/**
 * Non-host polls spent paused behind the host tail at one engine tick before
 * {@link RESYNC_REASON_PAUSED_BEHIND_HOST_TAIL}. Polls after the first request `pastAppliedActions`
 * (applied rows only), which usually deliver the missing order so the engine catches up without a
 * reload (lobby E7F4B2). Engine progress restarts the count.
 */
export const BATTLE_NET_PAUSED_BEHIND_HOST_TAIL_GRACE_POLLS = 3;

/** Pending-order rows included on automatic desync lobby traces (newest-at-or-after-tick first). */
export const DESYNC_PENDING_ORDER_LOG_CAP = 16;

/**
 * Heartbeat polls (~500ms) a live engine can stay `isPaused` with no `waitingForOrders` before we
 * treat it as a stuck pause plane and POST a forced desync diagnostic (skips ITS rewind overlay).
 */
export const STUCK_PAUSE_PLANE_LOG_POLLS = 2;

/** Host equal-tick compare: runtime fingerprint/pause flag disagrees with storage tail. */
export const HOST_EQUAL_TICK_FINGERPRINT_MISMATCH_MESSAGE =
    'equal-tick fingerprint mismatch vs heartbeat (host) — no automatic resync';

/** Local engine paused with no parallel-order waiter (lobby 3EA100 ITS Reset). */
export const STUCK_PAUSE_PLANE_DESYNC_MESSAGE =
    'stuck pause plane: isPaused without waitingForOrders (desync diagnostic)';

/** Host completed tick minus local engine tick — above this, treat as catching up; lock order UI. */
export const BATTLE_NET_BEHIND_HOST_TICKS_THRESHOLD = 10;
export const BATTLE_NET_MAX_DEFERRED_ORDERS = 32;
export const BATTLE_NET_DEFERRED_FORCE_FLUSH_POLLS = 5;

/**
 * Non-host: max staged remote rows (beyond host tail / local pause plane) held in
 * {@link OrderQueueController}'s staging map before forcing a full resync (lobby 5E0F6B/0721BF).
 */
export const BATTLE_NET_STAGED_REMOTE_ROWS_MAX = 64;

/**
 * Non-host stuck-paused detector: minimum `hostTick - engineTick` gap that counts as
 * "host has advanced past us while we're paused for parallel orders". Smaller gaps are
 * treated as normal optimistic playahead / catch-up windows.
 */
export const BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_GAP = 2;
/**
 * Non-host stuck-paused detector: consecutive polls (~500ms each) where the host moved
 * (material change or new order records) but local `engineTick` did not advance — at this
 * count we force a full order rescan to unblock the local parallel-order pause.
 */
export const BATTLE_NET_STUCK_PAUSED_HOST_AHEAD_POLLS = 3;
/**
 * Non-host stuck-paused detector: additional polls after the catch-up rescan where the
 * client is still paused and behind — at this point assume order recovery alone cannot
 * unblock us and escalate to `requestResync('stuck-paused-host-ahead')`.
 */
export const BATTLE_NET_STUCK_PAUSED_RESYNC_POLLS = 2;

/** Max wait for a best-effort ITS reset/replay/commit order refresh (`BattleNet.pollOnce`). */
export const ITS_PRE_ACTION_POLL_TIMEOUT_MS = 3000;
/**
 * The ITS pre-action refresh is skipped when every peer's WebRTC link has been unbroken since the
 * start of a completed poll no older than this, with no peer nudge since (see `PeerLinkTracker`).
 * The age cap bounds what a silently dead link (ICE is slow to report it) can hide.
 */
export const ITS_REFRESH_SKIP_MAX_POLL_AGE_MS = 2000;

/** Host may locally play this many seconds ahead of the last acknowledged completed tick. */
export const HOST_PLAYAHEAD_CAP_SEC = 10;
/** Tick count for {@link HOST_PLAYAHEAD_CAP_SEC} at the engine's fixed timestep. */
export const HOST_PLAYAHEAD_CAP_TICKS = Math.round(HOST_PLAYAHEAD_CAP_SEC / FIXED_DT);

/** Host save queue depth (unacked items) at which the "Waiting on server" alert becomes a warning. */
export const HOST_PERSIST_QUEUE_WARNING_DEPTH = 3;
/** Host save queue depth at which the "Waiting on server" alert becomes danger. */
export const HOST_PERSIST_QUEUE_DANGER_DEPTH = 6;
/** The host save queue alert shows only once the oldest unacked item has waited this long. */
export const HOST_PERSIST_QUEUE_SHOW_AFTER_MS = 750;
/** While the host save queue is non-empty, `host-persist-queue` re-emits this often so age-based UI updates. */
export const HOST_PERSIST_QUEUE_REEMIT_MS = 250;

/** Kill switch: `false` restores the HTTP-only order path (no mesh sequencing). */
export const BATTLE_MESH_ORDERS_ENABLED = true;
/** Mesh orders: a joiner hands an unanswered `battle-order` to the HTTP path after this long. */
export const MESH_ORDER_RESULT_TIMEOUT_MS = 3000;
/** Mesh orders: the host's batch ledger keeps at most this many open ticks (oldest dropped first). */
export const MESH_BATCH_LEDGER_MAX_TICKS = 16;

/** Admin commands: the issuer re-sends an unanswered request this often (a host that missed it still gets it). */
export const ADMIN_COMMAND_RESEND_MS = 1000;
/** Admin commands: a non-host issuer marks its request `failed` when no result arrives within this time. */
export const ADMIN_COMMAND_ISSUER_TIMEOUT_MS = 15000;
/**
 * Admin commands: a non-host holds its pause planes for an unanswered request heard less than this long ago
 * (each re-send refreshes it), so it does not play past the plane the host is about to schedule the command on.
 */
export const ADMIN_COMMAND_NONHOST_HOLD_MS = 8000;
