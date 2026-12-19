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

After the server accepts one of our orders (`order-appended`), the host's `merge-applied` succeeds (`batch-merged`), or the host saves a pause checkpoint (`checkpoint-saved`, a new pause plane), `BattleNet` calls `sendSyncNudge`, which `useBattleSyncNudges` broadcasts over the WebRTC mesh as a `battle_sync_nudge` transient event. Receivers call `BattleNet.handlePeerSyncNudge` → `PollLoop.requestNudgePoll`: an immediate heartbeat poll (`pollSource: 'peer-nudge'`, bypasses the 500 ms throttle; nudges during a running poll coalesce into one follow-up poll). Nudges carry **no order data**, so a lost or forged nudge costs at most one extra GET. (Orders themselves can travel over the mesh while the host link is up: see *Mesh orders* below.)


**ITS pre-action refresh skip.** `useBattleSyncNudges` also feeds a `PeerLinkTracker` (how long each other player's data channel has been open without a break) into `createBattleNet({ peerLinks })`. `PollLoop` counts received nudges and records which ones the latest completed poll covered. `BattleNet.refreshRemoteOrdersForTargetingPreview` (the forced poll before an ITS commit / reset / replay) is skipped when every peer link has been unbroken since that poll started, no nudge arrived since, and the poll is at most `ITS_REFRESH_SKIP_MAX_POLL_AGE_MS` old. Peers nudge after every server change they cause, so that poll already saw the current server. Any doubt (link down, unpolled nudge, stale poll, no mesh) falls back to the forced poll.

**ITS commit no longer waits on the server.** A rollback commit hands the order to `submitOrder` (which applies it locally before its first await) and reports landed / failed in the background, and the host's `merge-applied` after an accepted append runs in the background too. When rollback is certain up front, the rewind runs concurrently with the refresh poll.

### Mesh orders (host as sequencer)

While the WebRTC link to the host is up, a joiner's order goes joiner → host over the data channel instead of joiner → PHP → host. The host judges it, applies it, persists it in the background, and broadcasts **batch closed** when the pause resolves. The engine is untouched. Plan: `docs/plans/mesh-orders-host-sequencer.md`; normative rules: `docs/game-sync-plan.md` ("Mesh orders (sequenced mode)").

- **Messages:** one transient mesh event `battle_order` (`useBattleOrderMessages`, parser `parseBattleOrderMeshMessage`) with a `kind`: `battle-order` (joiner → all; only the host acts), `battle-order-result` (host → all; only the sender acts, `accepted` + `reason`), `battle-batch-closed` (host → all; only joiners act, from the host only; `rows`, `fingerprintTick = atTick - 1`, `fingerprint | null`). Everything is broadcast; receivers filter. The row's player is the mesh peer id, never a payload field. Types: `game/battlenet/types.ts` (`BattleOrderMeshMessage`, `MeshOrderRow`, `MESH_ORDER_REJECT_REASONS`).
- **Host (`MeshOrderSequencer`):** recomputes `hashOrderId(P, atTick, order)` (`bad_id_hash`), re-acks duplicates (ledger or `appliedOrderIdHashes`), then judges against `session.getCanonicalOpenPlane()` (the ITS mark's plane while previewing): `not_open_yet` (no plane or plane tick below the order's), `tick_in_past`, `not_waiter`, `not_unit_owner`. Accepted: ledger record → `persistRelayedRow` → accept reply → `applyRow` (so a synchronous resolve already includes the row). `BattleNet.mergeAppliedOrdersForBatch` (the engine hook) calls `handleBatchResolved` first, before the unacked-append gate, so the broadcast never waits on the server; the private `mergeAppliedOrdersForBatchOnServer` is what BattleNet's own merge retries call (they can run while a batch is still open).
- **Ledger (`meshBatchLedger.ts`):** every row the host applies or records (own submits, ITS in-place commits via `noteOwnRowInMeshLedger`, mesh rows, HTTP-fetched rows, claims, admin rows), keyed by `idHash`. One row per `(playerId, unitId, atTick)`; later replaces earlier, a finalized row is never replaced by a draft. Closed ticks drop their rows; rows noted *after* their tick closed are dropped (diag log line), so a row that skips the apply funnel must reach the ledger before the batch resolves. Capped at `MESH_BATCH_LEDGER_MAX_TICKS`. All host applies of remote-shaped rows go through `BattleNet.applyRemoteRows` (also wired into `OrderQueueController`).
- **Host persist relay:** rows carry `playerId` through `HostPersistQueue` (`HostPersistOrderItem.playerId`); a row for another player always goes through `persistHostCyclesEnvelope` (`POST …/persist-cycles`, per-row optional `playerId`, default host). `PersistHostCyclesHandler::parseOrderRows` rejects a non-lobby-member (400) and `AppendOrderAccept::tryAppend` runs the owner check and admin take-over rule for that player. `hostUnackedAppends` gates the server merge for relayed rows like the host's own. Stored rows in `applied_orders.jsonl` therefore carry the joiner's `playerId`.
- **Joiner (`MeshOrderFollower`):** `isMeshSequenced()` = non-host, the lobby setting `meshOrders` on, a sender wired, host link up (`PeerLinkTracker`), not recovering (the setting and the link together are `isHostLinkUsableForOrders()`). `submitOrder` takes the mesh branch (`submitOrderViaMesh`) **before** every HTTP gate (stale-batch, expected-waiter, ahead-of-heartbeat deferral): apply locally (unless `skipLocalApply`), broadcast, track in `unconfirmed` with a `MESH_ORDER_RESULT_TIMEOUT_MS` timer. `not_open_yet` or timeout → `postViaHttp` (ordinary `persistOrder`/`appendOrderViaApi`; a re-sent row passes `meshResend` so a `tick_in_past` reply is only logged). `tick_in_past` for a closed tick is ignored; any other rejection → `requestResync('mesh-order-rejected')`.
- **Hold:** `sessionEngineBinding.setParallelResumeHold` ORs `net.isMeshBatchHoldFor(plane)` with the claim/admin holds. The joiner keeps a pause open until that plane's `battle-batch-closed` arrives. Held only on the canonical timeline (never during an ITS preview), and only for planes with `atTick > linkedFromTick + 1`; the plane already open when the link came up is checked as "played past" instead. Batch closed: mark tick closed (releases hold) → apply rows → `retryParallelResume()` → verify the fingerprint at `atTick - 1` once the local ring has it (null/missing → skipped, logged). If a preview is active the message is queued until `handlePreviewEnded`.
- **Confirmation / safety:** a sent row is confirmed when a heartbeat reports `hostTick >= row.atTick` or its `idHash` shows up in a server order fetch (`noteHeartbeatHostTick`, `noteServerRowIdHashes`). A heartbeat with `hostTick >= plane.atTick` while the hold is still on releases it (`diag: mesh batch-closed missed`) and HTTP finishes the plane. **Link drop:** release holds, `retryParallelResume`, forced poll, then POST every row still unconfirmed above `hostTick` with `resend: true`. Recovery entry clears unconfirmed rows, closed ticks and holds.
- **Cadence and reconcilers:** while sequenced, `PollLoop.needsActiveHeartbeatPolling` is false unless deferred local orders exist (so the poll runs at `HEARTBEAT_POLL_IDLE_MS`, ~3 s); recovering still forces active. `pollOnce` skips (and resets state of) `updateNonHostOptimisticAnchor`, `reconcileNonHostAheadOfHostTail`, `refreshHostAnchorWaitAndBlocking`, `maybeImmediateAlignWhenHostExpectsLocalPlayer`, `reconcileNonHostPausePlaneTransition`, `maybeDetectOptimisticPlaybackTrueDesync`, `maybeLogPausePlaneStructuralDivergence`, `tickNonHostWaitingForHostPausedStall`, `tickNonHostStuckPausedHostAhead`. Kept: `reconcileFingerprintsEqualHostTick`, `reconcileNonHostBehindHostTail`, `observeLocalSyncAnomalies`. The fingerprint comparison those skipped reconcilers did at `hostTick` is covered by the batch-closed fingerprint check.
- **Resync reasons:** `mesh-order-rejected`, `mesh-batch-hash-mismatch` (fingerprint at `atTick - 1` differs), `mesh-batch-played-past` (batch closed for a tick the joiner already passed with a row it never applied, or fingerprint mismatch, or a refused row).
- **Lobby setting "Direct orders" (`meshOrders`):** replaces the old compile-time switch. `BattleNetArgs.meshOrdersEnabled` (default true) at creation, `BattleNet.setMeshOrdersEnabled(enabled)` afterwards (`BattlePhase` → `useBattleSessionLifecycle`; no-op when unchanged). Off on a joiner = the link-drop path (release holds, poll, POST unconfirmed rows) via `MeshOrderFollower.setOrdersEnabled`; while off a `battle-batch-closed` only marks the tick closed (no rows applied, no fingerprint check, no resync); switching on runs the link-up path and forces one poll. Not sequenced (no link, no `peerLinks`, no sender) is the same HTTP path. Players whose pair never links stay on HTTP. The host ignores the value (keeps it for the debug bridge) and always speaks both paths, so a mixed lobby is safe. See "Lobby settings" below.
- **Debugging:** `__minionBattlesSyncDebug` includes `meshSequenced` and `meshOrders` (`MeshOrderFollower.getDiag()`: unconfirmed count, closed ticks, held plane).
- **Tests:** `MeshOrderSequencer.test.ts`, `MeshOrderFollower.test.ts`, `BattleNet.meshOrders.test.ts`, `PollLoop.meshCadence.test.ts`, `useBattleOrderMessages.test.ts`, `meshOrders.twoClient.test.ts`; PHP `backend/tests/PersistHostCyclesRelayTest.php`.

## Lobby settings

Per-lobby switches the host controls (today one: `meshOrders`, "Direct orders"). TypeScript: `app/js/lobbySettings/lobbySettings.ts` (`LOBBY_SETTING_DEFS`, `parseLobbySettingsSnapshot`, `newestLobbySettings`); PHP mirror: `backend/LobbySettings.php`; context: `app/js/contexts/LobbySettingsContext.tsx` (`LobbySettingsProvider`, `useLobbySettingsOptional`).

- **Storage:** `storage/lobbies/<id>/lobby_settings.json` = `{ revision, values }` (the wire snapshot adds `lobbyId`), beside (not inside) `lobby_state.json`, written under `flock`. No file = defaults at revision 0. `revision` bumps only when a value changes. Continue-to-next-mission, quest continue and Retry copy the values into the new lobby (`copyLobbySettings`).
- **Endpoint:** `POST /api/lobbies/{id}/settings` body `{ settings: {…} }` → `{ success, lobbySettings }`. Host only (session account; 403 otherwise, 400 for an unknown key or mistyped value). A change also adds a `lobby_settings_changed` lobby message.
- **Three sources, newest `revision` wins** (`newestLobbySettings`): `gameState.lobbySettings` from `GET …/state` (join, reload, polls; patched in place by the `lobby_settings_changed` message so it works during battle); the host's `lobby_settings` mesh event; the host's own save response. The host POSTs first, then broadcasts the server's snapshot with `broadcastPeerState`, which the mesh re-sends to every peer that connects, so a client linking after the broadcast still gets it.
- **Why a mixed lobby is safe:** the setting only tells a joiner which order path to use; the host always accepts mesh orders and broadcasts batch closes. A client that hears late is slower, never desynced. No barrier is needed.
- **Adding a setting:** add a key to `LobbySettingValues` and a `LOBBY_SETTING_DEFS` entry (TypeScript) and to `LobbySettings::DEFAULTS` (PHP); the UI lists defs automatically. Never put settings on the `currentLobby` state object (`WebRtcMeshProvider` rebuilds the mesh when it changes).

## Checkpoint save

Host **`saveBattleSnapshot`** → **`SaveSnapshotHandler`**: persists snapshot with optional **`checkpointFingerprint`** as **`synchash`**, **`appendFingerprints`**, then **`prunePendingOrdersAfterSnapshot`** keeps only **`completedTick + 1`** pending rows whose **`basisFingerprint`** matches **`synchash`** on **`completedTick`** when both present.

## Key files

| File | Role |
|------|------|
| [`app/js/games/minion_battles/game/battlenet/BattleNet.ts`](app/js/games/minion_battles/game/battlenet/BattleNet.ts) | Heartbeat poll, merges, **`HostBattleNet`/`ClientBattleNet`**, **`createBattleNet`** |
| [`app/js/games/minion_battles/game/battlenet/MeshOrderSequencer.ts`](app/js/games/minion_battles/game/battlenet/MeshOrderSequencer.ts) / [`MeshOrderFollower.ts`](app/js/games/minion_battles/game/battlenet/MeshOrderFollower.ts) / [`meshBatchLedger.ts`](app/js/games/minion_battles/game/battlenet/meshBatchLedger.ts) | Mesh orders: host sequencer + ledger, joiner follower |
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
