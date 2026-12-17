---
name: game-sync-data-flow
description: Describes Minion Battles multiplayer battle sync — lobby-scoped PHP storage (`pending_orders` vs `applied_orders`), HTTP handlers, and `BattleNet` / `LobbyClient` heartbeat + merge flow. Use when working on battle sync, checkpoints, order submission, polling, desync recovery, or `BattleNet`.
---

# Game Sync Data Flow

## Architecture overview

Battle networking is implemented in **`BattleNet`** ([`BattleNet.ts`](app/js/games/minion_battles/game/battlenet/BattleNet.ts)) with **`HostBattleNet`** / **`ClientBattleNet`** façade classes (`createBattleNet(...)`) instantiated from **`BattlePhase`**. **`GameSyncContext`** only polls lobby JSON + lobby messages (~500 ms during non-battle phases); it does **not** own battle checkpoints or heartbeat I/O anymore.

| Layer | Responsibility |
|-------|----------------|
| **BattleNet** (base) | Sequential **500 ms** heartbeat polling when started; fingerprint flush (host); order deferral/resync logic; merges extended heartbeat payloads for debug bridge. |
| **HostBattleNet** / **ClientBattleNet** | Thin subclasses (same behaviour today; hooks for role-specific policy). Construct via **`createBattleNet`**. |
| **BattleSession** | Owns **`GameEngine`**, wires **`setOnCheckpoint`**, **`setOnTickComplete`**, **`setOnParallelBatchResolved`** → **`mergeAppliedOrdersForBatch`** on host when parallel batch clears. |
| **BattlePhase** | React shell: creates session + **`createBattleNet`**, wires UI to sync events (`sync-status`, `host-anchor-wait`, etc.). |
| **GameEngine** | Deterministic simulation; **`tryResumeParallel`** clears parallel wait → **`onParallelBatchResolved(batchAtTick)`**. |
| **LobbyClient** | HTTP: heartbeat (optional `gameTick`), **`appendBattleOrder`** (.pending line), **`getBattleOrdersRange`** (merged + `pendingOrders`/`appliedOrders` split), **`mergeBattleAppliedOrders`**, checkpoints, fingerprints. |

## On-disk layout (`storage/lobbies/<LobbyId>/`)

Normative overview: [docs/game-sync-plan.md](docs/game-sync-plan.md).

| Path | Purpose |
|------|---------|
| `lobby_state.json` | Persisted **`Lobby`** (was flat `<LobbyId>.json`). |
| `lobby_log.jsonl` | Debug / structured lobby log (`LobbyLogStorage`). |
| `game_<gameId>.json` | Mission / MinionBattles lobby payload metadata (equipment, phases, selections). |
| `pending_orders.jsonl` | In-flight **`POST …/orders`** rows (finalize + `basisFingerprint`; unique per **`playerId` + unit + atTick** via last-write-wins compaction on read). |
| `applied_orders.jsonl` | Canonical merged rows (**`POST …/orders/merge-applied`**, host). |
| `snapshots/<tick>.json` | Pause checkpoints (**`tick`**, **`state`**, optional **`synchash`**). |
| `initial_state.json` | Tick‑0 deterministic baseline (`BattleStorage::saveInitialState`). |
| `fingerprints.jsonl` | Completed-tick fingerprints + **`paused`** (**`BattleStorage::appendFingerprints`**), used with snapshots for **`resolveLastCompletedTickAndFingerprint`**. |

`BattleStorage::getGameDir($lobbyId, $gameId)` returns the **lobby directory**; URL **`gameId`** must match **`Lobby::getGameId()`** (`isBattleRouteForActiveGame` guard on handlers).

## Battle tick glossary

| Term | Meaning |
|------|---------|
| **`serverTick`** | Authoritative last **completed** sim tick (**`hostTick`** on heartbeat after clamp vs parallel batch). Same idea as fingerprints tail at steady state. |
| **`clientTick`** | Local **`BattleSession.getEngineTick()`** / **`engine.gameTick`**. |
| **`orderBatchAtTick`** | **`waitingForOrders.atTick`** while paused for parallel orders. Orders **`POST`** use this **`atTick`**. Alias **`pausedAtTick** when set. |

Snapshot envelope **`tick`** is **not** interchangeable with **`orderBatchAtTick`**.

## Orders: pending vs applied

1. **Clients / host append** pending: **`AppendOrderHandler`** → **`BattleStorage::appendOrder`** writes **`pending_orders.jsonl`**, returns **`pendingLineId`**, stores optional **`basisFingerprint`** (authoritative **`hostFingerprint`** at accept time).

2. **Host**, when **`GameEngine`** satisfies a parallel batch (`tryResumeParallel`), **`BattleSession`** calls **`BattleNet.mergeAppliedOrdersForBatch(batchAtTick)`** → **`mergeBattleAppliedOrders`** (**`MergeAppliedOrdersHandler`**) moves **finalized** rows for that tick into **`applied_orders.jsonl`** (with retries; failures → **`requestResync('merge-applied-failed')`**).

3. **`updateTargets` orders** are ordinary orders in the same batch pipeline (no separate endpoint). They fill in picks on a running cast that is paused at a missing-pick pause (`awaitingPickLabel`), and spend no cost or use.

4. **`GET …/orders`** returns **`orders`** (applied overlay pending for the same `(playerId, unitId, atTick)` keys) plus raw **`pendingOrders`** / **`appliedOrders`**.

## Heartbeat (**`GET …/heartbeat`**)

Keeps **`hostTick`**, **`hostFingerprint`**, **`orderBatchAtTick`**, **`expectingFromPlayerIds`**, **`ordersRecordCount`**, **`heartbeatSeq`** (mtime max of snapshots / fingerprints / order files).

Adds **minimal-plan** aliases: **`latestServerGameTick`**, **`latestServerGameHash`**, optional **`gameTick`/`gameHash`** echo (when `gameTick` query param set), **`pendingOrders`** (recent window), **`appliedOrdersAtTick`**.

Optional **`includePastApplied=1`** with numeric **`?gameTick=N`**: when **`N < hostTick`**, the response may include **`pastAppliedActions`** — the **`applied`** slice from **`BattleStorage::getOrdersRangeSplit`** for **`sinceTick = N + 1`** (same rows as **`appliedOrders`** on **`GET …/orders`** for that range). **`BattleNet`** (non-host) sets this flag when the local engine is behind the last observed host tail **or** when **`nonHostPastAppliedHeartbeatLatch`** is on (set after a poll observes post-merge **`engineTick < hostTick`** while **`BattleSession.isPausedForOrderSync()`**, cleared when **`engineTick >= hostTick`** and the engine is not paused for order sync, on **`hostTick`** edge/null, or at desync recovery entry). **`BattleSession.applyRemoteOrders`** dedupes each row by wire **`idHash`** or **`hashOrderId(playerId, atTick, order)`** so duplicate delivery from heartbeat past-applied, **`GET …/orders`**, optimistic submit, or recovery replay does not double-**`queueOrder`**. **`BattleNet`** merges **`appliedOrderIdHashes`** from the session apply result so skipped rows do not orphan pre-registered hashes. Implemented via **`BattleStorage::getAppliedOrdersRangeForWire`** so the applied list matches the orders endpoint.

Also exposes optional **`fingerprintTailTick`** / **`fingerprintTailFingerprint`** (max tick row in `fingerprints.jsonl` before clamp) for diagnostics; **`hostTick`** may trail that tail while the latest snapshot’s **`waitingForOrders.atTick`** lags. **`BattleNet`** tracks **`hostTick|hostFingerprint`** between polls to detect **material** heartbeat changes, and a composite **pause-plane key** (`hostPaused`, **`hostTick`**, fingerprint, **`orderBatchAtTick`**, **`expectingFromPlayerIds`**) between polls: when the local engine runs **ahead** of the clamped server tail while the heartbeat is still **paused**, sync stays **`waiting_for_host`** (no immediate resync); when the pause plane **changes**, **`reconcileNonHostPausePlaneTransition`** re-checks the fingerprint at **`hostTick`** and may **`requestResync('pause-plane-transition-hash-mismatch')`** or return to **`synced`** if the host cleared pause and hashes agree (see **`docs/game-sync-plan.md`** optimistic playahead subsection).

Poll interval: **`HEARTBEAT_POLL_INTERVAL_MS = 500`** (foreground).

### Peer sync nudges (WebRTC fast path)

After the server accepts one of our orders (`order-appended`), the host's `merge-applied` succeeds (`batch-merged`), or the host saves a pause checkpoint (`checkpoint-saved`, a new pause plane), `BattleNet` calls `sendSyncNudge`, which `useBattleSyncNudges` broadcasts over the WebRTC mesh as a `battle_sync_nudge` transient event. Receivers call `BattleNet.handlePeerSyncNudge` → `PollLoop.requestNudgePoll`: an immediate heartbeat poll (`pollSource: 'peer-nudge'`, bypasses the 500 ms throttle; nudges during a running poll coalesce into one follow-up poll). Nudges carry **no order data** — orders still come only from the server, so a lost or forged nudge costs at most one extra GET.


**ITS pre-action refresh skip.** `useBattleSyncNudges` also feeds a `PeerLinkTracker` (how long each other player's data channel has been open without a break) into `createBattleNet({ peerLinks })`. `PollLoop` counts received nudges and records which ones the latest completed poll covered. `BattleNet.refreshRemoteOrdersForTargetingPreview` (the forced poll before an ITS commit / reset / replay) is skipped when every peer link has been unbroken since that poll started, no nudge arrived since, and the poll is at most `ITS_REFRESH_SKIP_MAX_POLL_AGE_MS` old. Peers nudge after every server change they cause, so that poll already saw the current server. Any doubt (link down, unpolled nudge, stale poll, no mesh) falls back to the forced poll.

**ITS commit no longer waits on the server.** A rollback commit hands the order to `submitOrder` (which applies it locally before its first await) and reports landed / failed in the background, and the host's `merge-applied` after an accepted append runs in the background too. When rollback is certain up front, the rewind runs concurrently with the refresh poll.

## Checkpoint save

Host **`saveBattleSnapshot`** → **`SaveSnapshotHandler`**: persists snapshot with optional **`checkpointFingerprint`** as **`synchash`**, **`appendFingerprints`**, then **`prunePendingOrdersAfterSnapshot`** keeps only **`completedTick + 1`** pending rows whose **`basisFingerprint`** matches **`synchash`** on **`completedTick`** when both present.

## Key files

| File | Role |
|------|------|
| [`app/js/games/minion_battles/game/battlenet/BattleNet.ts`](app/js/games/minion_battles/game/battlenet/BattleNet.ts) | Heartbeat poll, merges, **`HostBattleNet`/`ClientBattleNet`**, **`createBattleNet`** |
| [`app/js/LobbyClient.ts`](app/js/LobbyClient.ts) | Wire methods + **`HeartbeatResponse`** extended fields |
| [`app/js/contexts/GameSyncContext.tsx`](app/js/contexts/GameSyncContext.tsx) | Lobby/message polling only (battle sync is **`BattleNet`**) |
| [`backend/BattleStorage.php`](backend/BattleStorage.php) | Lobby-scoped paths, **`getOrdersRangeSplit`**, **`getAppliedOrdersRangeForWire`** (applied slice = **`GET …/orders`** `appliedOrders`), **`mergeFinalizedPendingForBatch`**, **`prunePendingOrdersAfterSnapshot`** |
| [`backend/Http/Handlers/Battle/MergeAppliedOrdersHandler.php`](backend/Http/Handlers/Battle/MergeAppliedOrdersHandler.php) | Host merge endpoint |
| [`backend/Http/Handlers/Battle/GetHeartbeatHandler.php`](backend/Http/Handlers/Battle/GetHeartbeatHandler.php) | Minimal + legacy heartbeat fields |
| [`backend/Http/Handlers/Battle/SaveSnapshotHandler.php`](backend/Http/Handlers/Battle/SaveSnapshotHandler.php) | Snapshot + synchash + prune |
| [`backend/LobbyManager.php`](backend/LobbyManager.php) | **`lobby_state.json`**, **`getGameStateData`** merges latest **`BattleStorage`** snapshot with mission **`game_<id>.json`**. |

## Client UX constants

[`global_constants.js`](global_constants.js) / **[`global_constants.php`](global_constants.php)**: **`BATTLE_RESYNC_AUTO_RESUME_AFTER_DESYNC`** (paired with **`BattleSyncStatus`** reload affordance).

## Sequential targeting in-place commits

In-place sequential targeting commits can leave any client (host or not) legitimately ahead. Non-host in-place commits ride the optimistic-client-playahead rules: POST via `submitOrder(..., { skipLocalApply: true })` (no local re-apply), and defer under the standard ahead-of-host gates. See `docs/interactive-sequential-targeting.md` and `docs/game-sync-plan.md`.

## Admin commands

Admin debug actions (heal, kill, move, take over / release, summon, join a character, world modifier toggle / add) are **order rows**, not engine mutations, so every client, refresh, late joiner and replay applies them on the same tick. Engine side and how to add a kind: `app/js/games/minion_battles/game/admin/AGENTS.md`. The model is the co-op Reaction claim (`game/reactions/claimOrder.ts`, `ReactionClaimController`).

- **Wire:** a `BattleOrder` with `adminCommand` set, `unitId` `admin:<commandId>`. Recorded only by the host via `POST …/orders/admin-command` (`AppendAdminCommandHandler`, issuer must be `ROLE_ADMIN`, idempotent by `commandId`, returns the existing `atTick` with `alreadyRecorded`). `POST …/orders` and `PersistHostCyclesHandler` refuse admin rows. Normal `merge-applied` then moves the row to `applied_orders`.
- **Mesh:** transient `admin_command` event (`useAdminCommandMessages`): `admin-command-request` (issuer to all, resent every second while pending) and `admin-command-result` (host to all). Messages are hints; the row in the order stream is the truth.
- **Controller:** `AdminCommandController` (owned by `BattleNet`) implements issuer, host and non-host roles. The host holds a plane synchronously on a request, validates, records at the open canonical plane (or the next one, via `handleParallelPlaneOpened`), applies locally and broadcasts the result. Non-hosts hold while a request is unanswered (bounded wait) or while an accepted plane's row has not arrived. `sessionEngineBinding` wires `parallelResumeHold` for **all roles** (claim hold OR admin hold). Commands land only at pause planes; with none open they wait.
- **Played ahead:** a non-host past the plane without the row (accepted result for a passed tick, or `skippedPastAdminCommandIds` from `applyRemoteOrders`) calls `requestResync('admin-command-played-ahead')`; recovery loads snapshot plus orders, which include the row.
- **Owner-check fallback:** `AppendOrderAccept` resolves unit owners from the latest snapshot, which can predate the admin row (take-over, join, issuer-controlled summon). `BattleStorage::adminCommandGrantsUnitControl` accepts the order when a qualifying admin row sits between the snapshot tick and the order tick.
- **Lobby join:** `joinLobby` accepts `adminJoinInProgress: true` for `ROLE_ADMIN` accounts (skips the capacity and quest-party checks). The joined admin has no character selection; lobby payloads that feed the tick-0 init stay frozen.
- **Removed:** `adminReason` / `hostFingerprintAdminReason` (admin edits used to force a resync); do not reintroduce them.

## Common pitfalls

- **`merge-applied`** must succeed before authoritative playback lines exist for non-hosts merging **applied** replay; failures trigger host resync.
- **`fingerprints.jsonl`** can still briefly race **`snapshots/`** — **`AppendOrderHandler`** **`maxAllowedTick`** slack unchanged.
- **Host migration mid-battle** still **`TODO`** (log at **critical** if instrumented callers detect host id churn).
- **Recovery vs full page refresh:** `BattleSession.teardownEngineAndRendererOnly` replaces the engine but **reuses** the Pixi `GameRenderer`. If tier 0/1 bootstrap looks wrong until the player refreshes, suspect stale renderer/Pixi state first (`BattleSession` load/teardown paths).
- **`FingerprintBatcher.pendingBatch` is not cleared** in `resetForDesyncRecoveryEntry`. Pre-recovery fingerprints can still flush after restore and corrupt post-recovery hash rows (host recovery especially). Check `FingerprintBatcher` + recovery entry logging.
- **Checkpoint loads and order replay:** `loadFromSnapshot` requires `ordersBakedThroughTick` (envelope tick `T`, or -1 for tick-0 state). `BattleSession.applyRemoteOrders` / `applyHeldRemoteOrders` skip every row with `atTick <= T` by tick, so a poll racing the async `seedAppliedHashesForMergedOrdersThroughTick` cannot clamp and re-run history (lobby 810373 replayed 37 orders at one tick). Host deferred rows at or before the heartbeat host tail can never be appended; `flushDeferredOrdersUpTo` drops them all together and realigns. A unit's draft + confirm rows for one batch tick must leave the deferred queue together.
- **Recovery heartbeat ≠ `pollOnce`:** `RecoveryCoordinator.primeOrderRevisionCounterFromHeartbeat` only advances the seen-orders counter. Full `pollOnce` side effects (await-host flags, non-host reconciler paths) wait for the next scheduled poll — unlike a fresh mount where `net.start()` polls immediately.
- **Drafts vs merged finals (lobby E7F4B2):** a move draft (`finalized: false`) and the unit's end-turn order share one overlay key (player, unit, atTick). `mergeFinalizedPendingForBatch` deletes the batch's drafts for every key it finalizes, and `dedupeOrderOverlay` ranks a finalized row above a draft from either file. Before this, the leftover pending draft hid the merged final from peers every turn. Check: `php backend/tests/BattleStorageOrderOverlayTest.php`.
- **Paused behind host tail is not an instant resync:** `reconcileNonHostBehindHostTail` waits `BATTLE_NET_PAUSED_BEHIND_HOST_TAIL_GRACE_POLLS` polls at the same engine tick (later polls request `pastAppliedActions`, which carry applied rows only) before `requestResync('paused-behind-host-tail')`. Engine progress restarts the count.
