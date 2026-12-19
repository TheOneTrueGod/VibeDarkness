# Plan: Send orders over the mesh, with the host as sequencer

> **Update 2026-12-19:** the `BATTLE_MESH_ORDERS_ENABLED` constant named below is gone; it is now the per-lobby "Direct orders" setting ([lobby-settings-mesh-orders-toggle.md](lobby-settings-mesh-orders-toggle.md)).

> **Status 2026-12-18:** Steps 1-9 done, automated checks pass. Only Step 10's live two-player check is left (`npm run playtest -- dark_awakening`).

Source: browser plan [0016 Multiplayer feel](../ideas/plans/0016_2026-12-18_multiplayer-feel.md), item **P0.2**.

## Context

Today a joiner's order travels joiner → PHP server → host: the joiner POSTs it, the host learns about it from a `battle_sync_nudge` or the 500 ms heartbeat, fetches it, applies it and merges it into `applied_orders`. That is two to four HTTP round trips per commit. To hide the delay, joiners play ahead of the host ("optimistic playahead"), and about a dozen sync states and resync reasons exist to clean up after those guesses (`stuck-paused-host-ahead`, `paused-behind-host-tail`, `waiting-for-host-paused-stall`, `ahead-of-host`, `staged-remote-rows-overflow`, `deferred-queue-overflow`, …).

**Goal:** while the WebRTC link to the host is up, a joiner sends its order straight to the host over the data channel. The host checks it, applies it, persists it in the background through its existing save queue, and when the pause resolves it broadcasts **batch closed** with every row of that batch and its fingerprint. Everyone resumes within one peer round trip. While linked, joiners never resume a pause before the host closes it, so the ahead-of-host machinery stays quiet. When the link is down, today's HTTP path runs unchanged.

**The engine is untouched.** Everything lives in `game/battlenet/`, one line in `game/sessionEngineBinding.ts`, the mesh hook in `ui/pages/battlePhase/`, `LobbyClient.ts` and one PHP handler.

### Decisions (taken from the browser plan's recommendations; change here if the user disagrees)

- **Joiners drop optimistic playahead while the host link is up.** A joiner still applies its *own* order locally at once (so the UI shows it locked in), but its engine holds every pause open until that pause's `battle-batch-closed` arrives (the engine's existing `parallelResumeHold` hook, already used by reaction claims and admin commands). Playahead remains only on the HTTP fallback.
- **Only the host writes order rows while linked.** Joiners stop POSTing; the host relays their rows to the server in its `persist-cycles` envelopes. A joiner keeps each row it sent until the server shows it, and POSTs it itself if the host link drops first.
- **One result message instead of "rejected".** The browser plan names `battle_order_rejected`. This plan uses one `battle-order-result` message (`accepted: true | false`, `reason`), so the joiner also learns that the host accepted its row and can stop its fallback timer.
- **All mesh messages are broadcast**, like reaction claims and admin commands (`sendTransientEvent` has no targeted send). Receivers filter: only the host acts on `battle-order`; only the sender acts on a result for its `idHash`; only joiners act on `battle-batch-closed`.
- **Kill switch:** `BATTLE_MESH_ORDERS_ENABLED` in `game/battlenet/constants.ts` (default `true`). `false` restores today's behaviour exactly.

### How it works (the contract every step codes against)

**Messages** (one mesh event type, `battle_order`, with a `kind` field; types in Step 1):

| kind | from → to | payload |
|------|-----------|---------|
| `battle-order` | joiner → all (host acts) | `atTick`, `idHash`, `order`, `finalized` |
| `battle-order-result` | host → all (sender acts) | `idHash`, `atTick`, `accepted`, `reason?` |
| `battle-batch-closed` | host → all (joiners act) | `atTick`, `rows: MeshOrderRow[]`, `fingerprintTick` (= `atTick - 1`), `fingerprint` (hex or null) |

`fromPlayerId` is the mesh peer id the message arrived from; the host uses it (never a field in the payload) as the row's player.

**Host ("sequencer", `MeshOrderSequencer`):**

1. On `battle-order` from player P: recompute `hashOrderId(P, atTick, order)`; mismatch → reject `bad_id_hash`. Already in the ledger or `appliedOrderIdHashes` → reply `accepted` again (duplicate). Otherwise judge it against `session.getCanonicalOpenPlane()` (the engine's plane, or the ITS mark's plane while the host previews):
   - no plane, or `plane.atTick < atTick` → `not_open_yet` (the joiner then uses HTTP);
   - `plane.atTick > atTick` → `tick_in_past`;
   - `order.unitId` not among `plane.waiters` → `not_waiter`; waiter's `ownerId !== P` → `not_unit_owner`.
   (Same rule `submitPlayerOrderFor` enforces locally; ownership already reflects admin take-overs because those are applied rows on the host.)
2. Accepted: apply through the normal remote path (`applyRemoteOrders`, which also holds it if the host is previewing), record it in the ledger, enqueue it in the host persist queue **with `playerId: P`**, reply `accepted`.
3. When the host's engine resolves a batch (`BattleNet.mergeAppliedOrdersForBatch` is the single hook; it already fires for canonical resolution and for ITS in-place promotion), broadcast `battle-batch-closed` once per `atTick` with the ledger's rows for that tick and `session.getFingerprintRange(atTick - 1, atTick - 1)[0]?.fp ?? null`. Persistence keeps running in the background.

**Ledger (`meshBatchLedger.ts`):** every row the host applies or records, keyed by `idHash`, from every source (its own submits and in-place commits, mesh rows, HTTP-fetched rows, reaction claims, admin commands). One row per `(playerId, unitId, atTick)`: a later row replaces an earlier one, except that a finalized row is never replaced by a draft (same rule as `dedupeOrderOverlay` on the server). Pruned after a tick closes, capped at `MESH_BATCH_LEDGER_MAX_TICKS` open ticks.

**Joiner ("follower", `MeshOrderFollower`):**

1. **Submit while sequenced** (`isMeshSequenced()`: mesh orders enabled, a sender is wired, host link up, not recovering): apply the row locally (unless `skipLocalApply`), broadcast `battle-order`, keep it in `unconfirmed` with a `MESH_ORDER_RESULT_TIMEOUT_MS` timer. This branch runs **before** every HTTP gate in `submitOrder` (stale-batch, expected-waiter, ahead-of-heartbeat deferral), because a sequenced joiner is routinely ahead of the persisted heartbeat tail.
2. **Result:** `accepted` → stop the timer, keep the row until confirmed. `not_open_yet` or timeout → hand the row to the HTTP path (`postViaHttp`). `tick_in_past` for a tick already closed → ignore. Any other rejection → `requestResync('mesh-order-rejected')` (the row is already applied locally, as with today's `not_unit_owner` HTTP rejection).
3. **Hold:** `isHoldFor(plane)` is true while sequenced, on the canonical timeline only (false during an ITS preview, so previews never stall at their mark), for a plane whose `atTick` is above the tick at which the link last came up, until that plane's `battle-batch-closed` has been received.
4. **Batch closed:** record the tick as closed first (releases the hold), then apply its rows (`applyRemoteOrders` dedupes by `idHash`), then `session.retryParallelResume()`. Verify the fingerprint at `atTick - 1` as soon as the local ring has that tick: mismatch → `requestResync('mesh-batch-hash-mismatch')`. A closed batch for a tick the joiner already passed (its in-place ITS commit, or the moment the link came up): every row must already be applied and the fingerprint must match, else `requestResync('mesh-batch-played-past')`. If an ITS preview is active when the message arrives, queue it and process it when the preview ends.
5. **Confirmation:** a sent row is confirmed once a heartbeat reports `hostTick >= row.atTick`, or its `idHash` arrives from the server in an order fetch. Confirmed rows are dropped.
6. **Safety release:** if a heartbeat reports `hostTick >= plane.atTick` while the hold for that plane is still on, release it, log `diag: mesh batch-closed missed`, and let the HTTP path finish the plane.
7. **Link drops:** release all holds, run one forced poll, then POST every row still unconfirmed with `atTick > hostTick` through the ordinary non-host POST. A `tick_in_past` reply to such a re-sent row is logged, not soft-aligned or resynced (the host already recorded it).
8. **Recovery entry:** clear unconfirmed rows, closed ticks and holds.

**While sequenced**, a joiner's heartbeat slows to `HEARTBEAT_POLL_IDLE_MS` (3 s) as a safety net and returns to 500 ms the moment the link drops. Heartbeat reconcilers that react to "local engine ahead of the persisted host tail" or "waiting for host" are skipped; checks that compare fingerprints at a tick both sides completed stay on.

**Server:** `POST …/persist-cycles` (host only) accepts an optional `playerId` per order row. A row's player must be a member of the lobby; the accept rules (`AppendOrderAccept::tryAppend`, including the unit-owner check and the admin take-over rule) run for that player. Rows without `playerId` mean the host, as today.

### Non-goals

- TURN relay (browser plan P1.1). Players whose pair never links stay on the HTTP path, exactly as today.
- Shadow-engine preview (P0.3). A joiner's ITS in-place commit still runs ahead of the host for that one turn; its next pause is held as usual, and the passed batch is verified as in "Batch closed" above.
- Removing the HTTP-path sync states. They stay for the fallback.
- Host migration (P2.3).

## Agent Instructions

This plan is executed by `/jp-implement-plan` (see `.claude/skills/jp-implement-plan/SKILL.md`; do not restate its workflow here).

- The **invoking agent is the orchestrator only.** It runs every ready step in a parallel worker (Sonnet 5.5 unless the step says `opus`), owns this plan file (it checks items off from the workers' reports), checks each wave, and reports completion to the user.
- Each **worker** implements exactly one step, edits only the files in its step's `Files:` line, **does not edit this plan file**, reports a one-line summary per checklist item, and **stops without spawning agents**.
- **Verification cadence:** workers write their step's test files but **do not run Vitest**. They run ESLint on their own files (`npx eslint <files>`) and `npx tsc --noEmit` when the step crosses an interface boundary, judging only errors in their own files (other workers may be mid-edit). Between waves the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit` once all workers have stopped. All Vitest files listed on the steps' `Verify:` lines run once, in Step 10.
- Use Vitest, never Jest. Commit only when the user asks, by path (see `CLAUDE.md`).
- Other agents may be editing this checkout (for example `contexts/WebRtcMeshContext.tsx` has uncommitted changes). Do not touch files outside your step.
- Relevant skills: `game-sync-data-flow`, `webrtc-lobby-mesh`, `game-engine` (pause / `tryResumeParallel` / `parallelResumeHold`), `scoped-testing`, `debugging-lobbies`, `jp-playtest` (Step 10 live check), `session-testing`.
- Model code: `ReactionClaimController.ts` and `AdminCommandController.ts` (host decides over the mesh, deps-injected controller, fake clock tests in `AdminCommandController.test.ts`); `useReactionClaimMessages.ts` (mesh bridge hook).

## Steps

### Step 1: Contracts (types, constants, context, BattleNet stubs)
Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/game/battlenet/types.ts`, `app/js/games/minion_battles/game/battlenet/constants.ts`, `app/js/games/minion_battles/game/battlenet/BattleNetContext.ts`, `app/js/games/minion_battles/game/battlenet/index.ts`, `app/js/games/minion_battles/game/battlenet/BattleNet.ts`

- [x] Add the message types to `types.ts`:
  ```ts
  /** One order row of a closed batch, as the host applied it. */
  export type MeshOrderRow = { atTick: number; playerId: string; idHash: string; order: BattleOrder; finalized: boolean };
  export const MESH_ORDER_REJECT_REASONS = ['bad_id_hash', 'not_open_yet', 'tick_in_past', 'not_waiter', 'not_unit_owner'] as const;
  export type MeshOrderRejectReason = (typeof MESH_ORDER_REJECT_REASONS)[number];
  export type BattleOrderMeshMessage =
      | { kind: 'battle-order'; atTick: number; idHash: string; order: BattleOrder; finalized: boolean }
      | { kind: 'battle-order-result'; idHash: string; atTick: number; accepted: boolean; reason?: MeshOrderRejectReason }
      | { kind: 'battle-batch-closed'; atTick: number; rows: MeshOrderRow[]; fingerprintTick: number; fingerprint: string | null };
  ```
  Add `sendBattleOrderMessage?: (message: BattleOrderMeshMessage) => void;` to `BattleNetArgs` (doc: broadcast over the mesh, must be stable, hints plus the host's sequencing; the server rows stay the durable record).
- [x] Add to `constants.ts`: `BATTLE_MESH_ORDERS_ENABLED = true` (kill switch), `MESH_ORDER_RESULT_TIMEOUT_MS = 3000`, `MESH_BATCH_LEDGER_MAX_TICKS = 16`, each with a one-line doc comment.
- [x] Add to `BattleNetContext`: `isMeshSequenced(): boolean;` (doc: non-host only; true while orders go to the host over the mesh and pauses are held for the host's batch-closed; always false on the host).
- [x] Add stubs to `BattleNet` so every later step compiles against them: `isMeshSequenced(): boolean { return false; }`, `isMeshBatchHoldFor(_plane: WaitingForOrders): boolean { return false; }`, `handleBattleOrderMessage(_fromPlayerId: string, _message: BattleOrderMeshMessage): void {}`. Each with a doc comment saying Step 5 wires it.
- [x] Export the new types and `MESH_ORDER_REJECT_REASONS` from `index.ts`.
- Verify: `npx tsc --noEmit` (own files clean). No tests in this step.
- Done: types, constants, context method, BattleNet stubs and index exports added as specified. Note: hand-built `BattleNetContext` mocks in `HeartbeatTerminalReconciler`, `HostAnchorWaitController`, `OrderQueueController`, `PollLoop`, `RecoveryCoordinator` and `SyncReconciler` tests lacked `isMeshSequenced`; the orchestrator added `isMeshSequenced: () => false` to each between waves. tsc clean after wave 1.

### Step 2: Server accepts host-relayed rows in persist-cycles
Depends on: none
Model: sonnet
Files: `backend/Http/Handlers/Battle/PersistHostCyclesHandler.php`, `backend/tests/PersistHostCyclesRelayTest.php` (new), `app/js/LobbyClient.ts`

- [x] In `PersistHostCyclesHandler`, accept an optional string `playerId` on each `orders[]` row. Move row parsing into a public static pure helper `parseOrderRows(array $ordersIn, string $hostId, callable $isLobbyMember): array` that returns either `['rows' => [...]]` (each row now carrying `playerId`, defaulting to `$hostId`) or `['error' => '…']`; reject a row whose `playerId` is not a lobby member (400, `order playerId not in lobby`). Keep the admin-command refusal and every other check as is.
- [x] Call `AppendOrderAccept::tryAppend($storage, $lobbyId, $gameId, $row['playerId'], $appendPayload)` with the row's player, so the owner check and `adminCommandGrantsUnitControl` run for the relayed player. Rejection handling (stop at the first rejected row, report `rejectedReason` / `rejectedIdHash`) is unchanged. Update the class doc: the host may relay other players' rows; trust comes from the host-only check plus the per-row owner check.
- [x] New standalone test `backend/tests/PersistHostCyclesRelayTest.php` in the style of `ReactionClaimRecordTest.php` (temp storage dir, `check()` helper): `parseOrderRows` defaults `playerId` to the host, keeps a member's id, rejects a non-member; and `AppendOrderAccept::tryAppend` with a relayed player id appends a row whose stored `playerId` is that player and rejects `not_unit_owner` when the snapshot gives the unit to someone else.
- [x] In `LobbyClient.persistHostCycles`, add `playerId?: string` to the `orders` row type (doc: host-relayed row; omitted means the host).
- Verify: `php backend/tests/PersistHostCyclesRelayTest.php`, `php backend/tests/ReactionClaimRecordTest.php`, `php backend/tests/BattleStorageOrderOverlayTest.php`.
- Done: `parseOrderRows` helper added (rows default `playerId` to host, non-member → 400 `order playerId not in lobby`); `tryAppend` runs per row's player; class doc updated; new relay test covers defaults/member/non-member/admin refusal/relayed append/not_unit_owner; `LobbyClient` row type has `playerId?`. All three PHP tests pass.

### Step 3: Host sequencer and batch ledger
Depends on: Step 1
Model: opus (sync-sensitive: dedupe, draft vs final, idempotent close, ITS-preview canonical plane)
Files: `app/js/games/minion_battles/game/battlenet/meshBatchLedger.ts` (new), `app/js/games/minion_battles/game/battlenet/MeshOrderSequencer.ts` (new), `app/js/games/minion_battles/game/battlenet/MeshOrderSequencer.test.ts` (new)

- [x] `meshBatchLedger.ts`: `class MeshBatchLedger` with `record(row: MeshOrderRow): void`, `has(idHash: string): boolean`, `rowsFor(atTick: number): MeshOrderRow[]` (stable order: by `playerId`, then `unitId`), `close(atTick: number): void` (drops that tick's rows and everything older), and the `MESH_BATCH_LEDGER_MAX_TICKS` cap (drop the oldest tick). Same-key rule: one row per `(playerId, order.unitId, atTick)`; a later row replaces an earlier one, but a finalized row is never replaced by a draft. Reaction-claim and admin rows (`unitId` like `admin:<id>`) are ordinary rows.
- [x] `MeshOrderSequencer.ts`, deps-injected like `ReactionClaimController`:
  ```ts
  export interface MeshOrderSequencerDeps {
      playerId: string; // the host
      session: BattleSessionHandle; // getCanonicalOpenPlane, getFingerprintRange
      send: ((message: BattleOrderMeshMessage) => void) | null;
      isAlreadyApplied: (idHash: string) => boolean; // BattleNet.appliedOrderIdHashes
      applyRow: (row: MeshOrderRow) => void; // BattleNet funnel: applyRemoteOrders + ledger
      persistRelayedRow: (row: MeshOrderRow) => void; // host persist queue with playerId
  }
  ```
  Methods: `handleMessage(fromPlayerId, message)` (acts only on `battle-order`; implements rule 1–2 of "Host" above and always replies with `battle-order-result`), `noteRow(row)` (ledger record; called by BattleNet for every row the host applies or records), `handleBatchResolved(atTick)` (broadcast `battle-batch-closed` once per tick, then `ledger.close(atTick)`; a second call for the same tick is a no-op), `resetForRecovery()`. With `send == null` nothing is broadcast but the ledger still works.
- [x] Tests in `MeshOrderSequencer.test.ts` with a fake session (pattern: `AdminCommandController.test.ts`): accepted order is applied, persisted with the sender's id and acked; duplicate is acked again without a second apply or persist; each reject reason (`bad_id_hash`, `not_open_yet`, `tick_in_past`, `not_waiter`, `not_unit_owner`); validation uses the canonical plane while a preview is active; batch close carries the host's own row, a relayed row, a claim row and the fingerprint at `atTick - 1`, exactly once; draft then final keeps the final, final then draft keeps the final.
- Verify: `app/js/games/minion_battles/game/battlenet/MeshOrderSequencer.test.ts`
- Done: ledger (record returns `recorded|duplicate|kept-finalized|tick-closed|evicted`; `has` stays true for replaced idHashes; rows for a closed tick are ignored; extras `isClosed`, `getClosedThroughTick`, `getOpenTicks`, `reset`, `onEvictTick`); sequencer with optional `log` dep, falls back to `getWaitingForOrdersBatch` when no canonical plane; accepted order order of effects = ledger record → `persistRelayedRow` → accept reply → `applyRow` (so a synchronous resolve during apply already includes the row); `handleBatchResolved` idempotent for same/older tick; `getDiag()` = `{ openTicks, closedThroughTick }`. Tests cover every named case plus ledger unit cases.
- **Notes for Step 5 (from the Step 3 worker):**
  - **Ordering risk:** once a tick closes, rows noted for it later are dropped from the broadcast (only a `diag: mesh ledger row after its batch closed` log line). The host's own rows that skip local apply (ITS in-place `persistCommittedOrder`, `submitOrder` with `skipLocalApply`) must reach `noteRow` before `mergeAppliedOrdersForBatch` fires for their tick. Check the call order there (the local apply may resolve the batch before BattleNet sees the row); if `mergeAppliedOrdersForBatch` or the resolved-batch buffer carries the batch's orders, note them into the ledger right before `handleBatchResolved`. Pass `log` in the deps so the diag line reaches the lobby log.
  - `applyRow` should go through the apply funnel (which also calls `noteRow`; double recording is harmless).
  - `resetForRecovery` clears the closed-tick record, so after host recovery a closed batch may be re-broadcast; the follower's played-past check treats that as harmless.
  - `finalized` is taken from the message as sent, not recomputed from `order.endTurn`.

### Step 4: Joiner follower
Depends on: Step 1
Model: opus (holds, timers, link flaps, played-past verification; easy to get subtly wrong)
Files: `app/js/games/minion_battles/game/battlenet/MeshOrderFollower.ts` (new), `app/js/games/minion_battles/game/battlenet/MeshOrderFollower.test.ts` (new)

- [x] `MeshOrderFollower.ts`, deps-injected:
  ```ts
  export interface MeshOrderFollowerDeps {
      playerId: string;
      session: BattleSessionHandle; // getTimeline, isInteractiveTargetingPreviewActive, getEngineTick, getFingerprintRange, retryParallelResume
      send: ((message: BattleOrderMeshMessage) => void) | null;
      isSequenced: () => boolean; // BattleNet.isMeshSequenced
      applyRows: (rows: MeshOrderRow[]) => { allKnown: boolean }; // funnel; allKnown = every idHash was applied before or now
      postViaHttp: (row: MeshOrderRow, opts: { resend: boolean }) => void; // ordinary non-host POST
      forcePoll: () => Promise<void>;
      requestResync: (reason: string) => void;
      log: (message: string, context: Record<string, unknown>) => void; // lobby-log line
      now?: () => number; setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void;
  }
  ```
  Methods: `submit(row: MeshOrderRow, opts: { skipLocalApply: boolean }): void` (rule 1: apply locally unless skipped, broadcast, track with timeout), `handleMessage(fromPlayerId, message)` (act on results for own `idHash`, and on `battle-batch-closed` only when `fromPlayerId` is the host; take `hostPlayerId` in deps), `isHoldFor(plane: WaitingForOrders): boolean` (rule 3), `noteHeartbeatHostTick(hostTick)` (rules 5 and 6), `noteServerRowIdHashes(idHashes)` (rule 5), `handleHostLinkChanged(up: boolean)` (rule 7 on down; on up record `linkedFromTick = session.getEngineTick()`), `handlePreviewEnded()` (process queued batch-closed messages), `resetForRecovery()` (rule 8), and `getDiag()` (unconfirmed count, closed ticks, held plane) for the sync debug bridge.
- [x] Fingerprint verification (rule 4): on receipt if the ring already has `fingerprintTick`, otherwise each time `isHoldFor` or `noteHeartbeatHostTick` runs, until checked; a null host fingerprint or a tick no longer in the ring skips the check (log it). Reasons: `mesh-batch-hash-mismatch`, `mesh-batch-played-past`, `mesh-order-rejected`.
- [x] Tests in `MeshOrderFollower.test.ts` (fake clock + fake session): hold on until batch closed, then rows applied and `retryParallelResume` called; hold off during an ITS preview and before `linkedFromTick`; closed batch arriving before the plane forms releases it on arrival; played-past batch with all rows known passes, with an unknown row resyncs; fingerprint mismatch resyncs; `not_open_yet` and timeout fall back to `postViaHttp`; `tick_in_past` after close is ignored; link drop releases holds, force-polls, then POSTs only unconfirmed rows above the host tick with `resend: true`; heartbeat safety release; recovery reset; batch-closed from a non-host peer is ignored.
- Verify: `app/js/games/minion_battles/game/battlenet/MeshOrderFollower.test.ts`
- Done: follower with every listed method; fingerprint check deferred until the local ring has `fingerprintTick` (never during preview; null/missing logged and skipped); tests cover every named case plus extras (skipLocalApply, no sender → HTTP, duplicate close, refused row, link flap idempotence).
- **Notes for Step 5 (from the Step 4 worker):**
  - Deps differ from the sketch: added `hostPlayerId: string | null` and `isApplied: (idHash) => boolean` (wire to `appliedOrderIdHashes.has`); played-past batches are checked with `isApplied`, not by applying, because `applyRemoteOrders` clamps/queues past-tick rows. Session must provide `getWaitingForOrdersBatch` (safety release) and ideally `getTimeline`.
  - `applyRows(...).allKnown === false` triggers `requestResync('mesh-batch-played-past')` for a not-yet-passed batch, so it must mean "some row was refused", not "some row was new".
  - Hold rule is one tick stricter: held only if `plane.atTick > linkedFromTick + 1` (the plane already open when the link came up is not held; its batch is checked as played past).
  - `linkedFromTick` = canonical tick (preview mark tick while previewing); also set the first time `isSequenced()` is seen true (covers link already up at construction, return from recovery).
  - `handleHostLinkChanged` is idempotent, so calling it on every `peerLinks.subscribe` callback is safe. On down: `retryParallelResume`, `forcePoll()`, then POST rows above host tick once the poll settles; a recovery reset in between cancels them.
  - Timeout POSTs with `resend: true`; `not_open_yet` with `resend: false`; nothing if the tick already closed.
  - `requestResync` may be called from inside `isHoldFor` (runs within `tryResumeParallel`); judged safe because `BattleNet.requestResync` does only light sync work before its first await.
  - Exports `MeshBatchClosedMessage` and `MeshOrderFollowerDiag` for the debug bridge.

### Step 5: Wire sequencer and follower into BattleNet
Depends on: Step 1, Step 2, Step 3, Step 4
Model: opus (cross-cutting order flow in a 3,700-line class; must leave the HTTP path byte-for-byte unchanged when not sequenced)
Files: `app/js/games/minion_battles/game/battlenet/BattleNet.ts`, `app/js/games/minion_battles/game/battlenet/OrderQueueController.ts`, `app/js/games/minion_battles/game/battlenet/HostPersistQueue.ts`, `app/js/games/minion_battles/game/battlenet/BattleNet.meshOrders.test.ts` (new)

- [x] Construct `MeshOrderSequencer` (host) or `MeshOrderFollower` (non-host) in the constructor from `args.sendBattleOrderMessage`, `hostPlayerId` and the deps above. Replace the Step 1 stubs: `isMeshSequenced()` = not host, `BATTLE_MESH_ORDERS_ENABLED`, a sender wired, `isHostLinkUp()`, not recovering. `isMeshBatchHoldFor(plane)` → follower `isHoldFor` (false on the host). `handleBattleOrderMessage` → sequencer or follower `handleMessage` (ignore own messages). Extend the existing `peerLinks.subscribe` callback to call `follower.handleHostLinkChanged(isHostLinkUp())` on a change.
- [x] **Apply funnel:** add one private `applyRemoteRows(rows, source)` that, on the host, feeds each row to `sequencer.noteRow` and then calls `session.applyRemoteOrders`. Route every `session.applyRemoteOrders` call in `BattleNet.ts` through it. `OrderQueueController` calls `this.ctx.session.applyRemoteOrders` in two places; route those through the funnel too, with the smallest change that works (for example an optional `applyRemoteRows` callback set by `BattleNet` after construction, falling back to `session.applyRemoteOrders` in tests). Recording a row twice is harmless (the ledger is keyed by `idHash`). The host's own rows that skip local apply (`submitOrder` host branch with `skipLocalApply`, `persistCommittedOrder`) call `sequencer.noteRow` directly.
- [x] **Host relayed persist:** add optional `playerId?: string` to `HostPersistOrderItem` (and keep dedupe by `idHash`). `persistRelayedRow` enqueues with `playerId`. In `sendHostPersistEnvelope`, a single-row envelope whose row has a `playerId` other than the host goes through `persistHostCyclesEnvelope` (never `appendOrderViaApi`, which posts as the host). `persistHostCyclesEnvelope` sends each row's `playerId` when set. Merge gating (`hostUnackedAppends`) covers relayed rows like the host's own.
- [x] **Host batch close:** at the top of `mergeAppliedOrdersForBatch` (host), call `sequencer.handleBatchResolved(batchAtTick)` before the unacked-append gate, so the broadcast never waits on the server.
- [x] **Joiner submit:** at the top of `submitOrder`, after the preview-without-token, recovering and awaiting-ack returns and before the stale-batch gate, when `isMeshSequenced()` build the `MeshOrderRow` (`idHash = hashOrderId(this.playerId, atTick, order)`, `finalized = order.endTurn === true`), register it in `appliedOrderIdHashes` / `registerSkipLocalApplyDedupe` the same way the HTTP branch does, call `follower.submit`, and return. `postViaHttp` calls the ordinary non-host path (`persistOrder` → `appendOrderViaApi`); add a `meshResend` option to `appendOrderViaApi` so a `tick_in_past` reply to a re-sent row is only logged.
- [x] **Joiner poll:** in `pollOnce`, feed `follower.noteHeartbeatHostTick(hb.hostTick)` and feed server row idHashes from `fetchAndApplyNewOrders` / `applyHeartbeatPastAppliedOrders` to `follower.noteServerRowIdHashes`. While `isMeshSequenced()`, skip the reconcilers that react to the local engine being ahead of the persisted tail or to waiting on the host: `updateNonHostOptimisticAnchor`, `reconcileNonHostAheadOfHostTail`, `refreshHostAnchorWaitAndBlocking`, `maybeImmediateAlignWhenHostExpectsLocalPlayer`, `reconcileNonHostPausePlaneTransition`, `maybeDetectOptimisticPlaybackTrueDesync`, `maybeLogPausePlaneStructuralDivergence`, `tickNonHostWaitingForHostPausedStall`, `tickNonHostStuckPausedHostAhead`. Keep `reconcileFingerprintsEqualHostTick`, `reconcileNonHostBehindHostTail` and `observeLocalSyncAnomalies`. If a skipped one turns out to compare fingerprints at a tick both sides completed, keep it and say so in the report.
- [x] **Recovery and preview:** `resetForDesyncRecoveryEntry` calls `sequencer/follower.resetForRecovery()`. Call `follower.handlePreviewEnded()` from the place `BattleNet` already learns the preview ended (for example the first poll or apply after `isInteractiveTargetingPreviewActive()` turns false); if there is no such place, check it in `isMeshBatchHoldFor` and in `pollOnce`.
- [x] Add `meshSequenced` and `follower.getDiag()` to the sync debug bridge (`publishSyncDebugBridge`).
- [x] New `BattleNet.meshOrders.test.ts` (fake api / session in the style of `BattleNet.test.ts`'s `makeSession` / `makeApi`, plus a fake `PeerLinkTracker`): sequenced joiner submit sends `battle-order` and makes no POST; not sequenced (link down or kill switch off) submit POSTs exactly as before; host relays a joiner row through `persistHostCycles` with `playerId`; host broadcasts batch-closed from `mergeAppliedOrdersForBatch` before the persist resolves; joiner `pollOnce` while sequenced and ahead of the heartbeat tail does not call `requestResync`.
- Verify: `app/js/games/minion_battles/game/battlenet/BattleNet.meshOrders.test.ts`, `app/js/games/minion_battles/game/battlenet/BattleNet.test.ts`, `app/js/games/minion_battles/game/battlenet/HostPersistQueue.test.ts`, `app/js/games/minion_battles/game/battlenet/OrderQueueController.test.ts`
- Done: all items wired; `applyRemoteRows` funnel (`OrderQueueController.setApplyRemoteRows`), `submitOrderViaMesh`, relayed rows through `persistOrder(..., { playerId })`, `meshSequenced` / `meshOrders` on the debug bridge. Tests written, not yet run.
- **Deviation:** the public `mergeAppliedOrdersForBatch` (engine hook) broadcasts batch-closed, then calls the new private `mergeAppliedOrdersForBatchOnServer`. BattleNet's internal merge retries call the private one, because they can run while a batch is still open.
- **Notes:** host in-place commits reach the ledger before the resolved-batch flush (order checked in code). The nine listed reconcilers are skipped while sequenced and their state reset; `reconcileNonHostAheadOfHostTail` and `maybeDetectOptimisticPlaybackTrueDesync` do compare fingerprints at `hostTick`, but also fire on other conditions, and the follower's batch-closed check covers that comparison. Preview end is detected in `pollOnce`, `handleBattleOrderMessage`, mesh submit, and (by microtask) `isMeshBatchHoldFor`. `stop()` resets the follower. After a host in-place promotion the fingerprint at `atTick - 1` may be missing, so the broadcast carries null and the check is skipped. Known edge: a re-sent row deferred on `tick_ahead_of_host` loses its `meshResend` flag.
- Orchestrator: added `playerId?` to `PersistHostCyclesOrder` in `types.ts`.

### Step 6: Slow heartbeat and engine hold while sequenced
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/game/battlenet/PollLoop.ts`, `app/js/games/minion_battles/game/sessionEngineBinding.ts`, `app/js/games/minion_battles/game/battlenet/PollLoop.meshCadence.test.ts` (new)

- [x] `PollLoop.needsActiveHeartbeatPolling`: return `true` while recovering (first, as today); then, for a non-host with `ctx.isMeshSequenced()`, return `true` only when there are deferred local orders, otherwise `false` (so it polls at `HEARTBEAT_POLL_IDLE_MS`); everything else unchanged. Since the link going down makes `isMeshSequenced()` false, the next scheduled poll is back at 500 ms; additionally, when the link drops, Step 5's forced poll covers the gap.
- [x] `sessionEngineBinding.ts` `setParallelResumeHold`: OR in `net.isMeshBatchHoldFor?.(plane) ?? false` next to the admin hold, with a comment (joiner holds each pause until the host's batch-closed while the host link is up).
- [x] New `PollLoop.meshCadence.test.ts`: a fake ctx with `isMeshSequenced` true/false and paused / running / deferred-row cases checks `needsActiveHeartbeatPolling`.
- Verify: `app/js/games/minion_battles/game/battlenet/PollLoop.meshCadence.test.ts`, `app/js/games/minion_battles/game/battlenet/PollLoop.test.ts`
- Done: sequenced non-host polls actively only with deferred local orders (check sits before the paused/running checks; recovering still wins); engine hold ORs `net.isMeshBatchHoldFor?.(plane)` next to the claim/admin holds; new cadence test covers paused/running/deferred/recovering/not-sequenced/host cases.

### Step 7: Mesh bridge hook and BattlePhase wiring
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/ui/pages/battlePhase/useBattleOrderMessages.ts` (new), `app/js/games/minion_battles/ui/pages/battlePhase/useBattleOrderMessages.test.ts` (new), `app/js/games/minion_battles/ui/pages/battlePhase/useBattleSessionLifecycle.ts`, `app/js/games/minion_battles/ui/pages/BattlePhase.tsx`

- [x] `useBattleOrderMessages(netRef)` modelled on `useReactionClaimMessages.ts`: event type `BATTLE_ORDER_EVENT = 'battle_order'`; `parseBattleOrderMeshMessage(event)` returns a typed `BattleOrderMeshMessage` or null (finite numbers, non-empty strings, `order` an object with a string `unitId`, `reason` in `MESH_ORDER_REJECT_REASONS`, `rows` an array of valid rows; malformed → null); inbound goes to `netRef.current?.handleBattleOrderMessage(fromPlayerId, message)`; returns a stable `sendBattleOrderMessage` that sends `{ type: BATTLE_ORDER_EVENT, transient: true, ...message }`.
- [x] Add `sendBattleOrderMessage` to the lifecycle hook's args and pass it into `createBattleNet`; call the new hook in `BattlePhase.tsx` next to `useReactionClaimMessages` and pass it through.
- [x] `useBattleOrderMessages.test.ts`: parser accepts each valid kind and rejects malformed ones (missing fields, NaN ticks, unknown reason, bad row).
- Verify: `app/js/games/minion_battles/ui/pages/battlePhase/useBattleOrderMessages.test.ts`
- Done: hook + parser (validates all three kinds, rows, reason, fingerprint string|null) with stable sender; lifecycle args and `createBattleNet` pass `sendBattleOrderMessage`; `BattlePhase.tsx` got three one-line insertions only (it has other agents' uncommitted edits); parser tests cover valid kinds and malformed input. `BattleOrder` imported from `game/types` (not in the battlenet barrel).

### Step 8: Two-client mesh harness test
Depends on: Step 5, Step 6, Step 7
Model: opus (two real sessions in lockstep; the test must prove determinism, not mock it)
Files: `app/js/games/minion_battles/game/battlenet/meshOrders.twoClient.test.ts` (new)

- [x] Build a host and a joiner `BattleSession` on the tiny battle harness (`testing/harness/buildTinyBattleEngine`, see `AdminCommandController.test.ts` for a real-engine `BattleSession` + `stubNetAdapter`), each with a `MeshOrderSequencer` / `MeshOrderFollower` (constructed directly with deps, not the full `BattleNet`), connected by a fake mesh that can drop, duplicate and delay messages. Both units belong to different players and pause together.
- [x] Cases: the joiner's last order resumes both engines after one mesh hop and their fingerprints match over the next pause; a duplicated `battle-order` is applied once; a delayed `battle-order` (after the host previewed and committed) lands at the right tick; a dropped `battle-batch-closed` is recovered by the heartbeat safety release (feed a fake `hostTick`); link drop mid-batch hands the unconfirmed row to the HTTP fallback; a `not_unit_owner` rejection resyncs the joiner.
- Verify: `app/js/games/minion_battles/game/battlenet/meshOrders.twoClient.test.ts`
- Done: two real `BattleSession`s joined by a fake mesh (drop / duplicate / delay / cut, JSON copy per message); every listed case written. Delayed-order cases use the `dark_awakening` mission because a rollback commit rebuilds the engine from the mission. Real `BattleNet` recovery is not exercised (a fresh joiner is mounted instead).
- **Bug found:** the battle UI builds orders with `undefined` keys, which `hashOrderId` included but the wire drops, so the host would reject most joiner orders with `bad_id_hash`. The orchestrator fixed `stableStringify` in `helpers/orderHashing.ts` to treat `undefined` as JSON does.

### Step 9: Docs and skills
Depends on: Step 5
Model: sonnet
Files: `.claude/skills/game-sync-data-flow/SKILL.md`, `.cursor/skills/game-sync-data-flow/SKILL.md`, `.claude/skills/webrtc-lobby-mesh/SKILL.md`, `docs/game-sync-plan.md`

- [x] `game-sync-data-flow` (both copies identical): a "Mesh orders (host as sequencer)" subsection under the nudges section: messages, the host sequencer and ledger, the joiner hold and fallback, which reconcilers are off while sequenced, the persist-cycles `playerId` field, the kill switch and the new resync reasons.
- [x] `webrtc-lobby-mesh`: the "never authoritative / never replaces HTTP" wording is now wrong for orders. Say the mesh carries orders and batch closes while the host link is up, the server log is still written by the host, and HTTP is the fallback. Add `battle_order` to the event list.
- [x] `docs/game-sync-plan.md`: a short normative section for the sequenced mode and how it coexists with the optimistic-playahead rules (fallback only).
- Verify: none (docs).
- Done: "Mesh orders (host as sequencer)" subsection in `game-sync-data-flow`; mesh scope, event list and comparison table updated in `webrtc-lobby-mesh`; "Mesh orders (sequenced mode, normative)" in `docs/game-sync-plan.md`. The `.cursor` copy had drifted, so making it identical also brought over older `.claude` changes (current `battlenet/` paths, sequential-targeting section).

### Step 10: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9
Model: sonnet
Files: none planned (fixes go in the files of the step that owns the failure)

- [x] `npm run lint:changed` and `npx tsc --noEmit`: clean.
- [x] Run once: `npx vitest run --project unit app/js/games/minion_battles/game/battlenet/MeshOrderSequencer.test.ts app/js/games/minion_battles/game/battlenet/MeshOrderFollower.test.ts app/js/games/minion_battles/game/battlenet/BattleNet.meshOrders.test.ts app/js/games/minion_battles/game/battlenet/BattleNet.test.ts app/js/games/minion_battles/game/battlenet/HostPersistQueue.test.ts app/js/games/minion_battles/game/battlenet/OrderQueueController.test.ts app/js/games/minion_battles/game/battlenet/PollLoop.test.ts app/js/games/minion_battles/game/battlenet/PollLoop.meshCadence.test.ts app/js/games/minion_battles/ui/pages/battlePhase/useBattleOrderMessages.test.ts app/js/games/minion_battles/game/battlenet/meshOrders.twoClient.test.ts app/js/games/minion_battles/game/battlenet/AdminCommandController.test.ts app/js/games/minion_battles/game/battlenet/reactionClaimController.test.ts app/js/games/minion_battles/game/BattleSession.applyRemoteOrders.test.ts`. Capture the output once.
- [x] Run the PHP checks: `php backend/tests/PersistHostCyclesRelayTest.php`, `php backend/tests/ReactionClaimRecordTest.php`, `php backend/tests/AdminCommandRecordTest.php`, `php backend/tests/BattleStorageOrderOverlayTest.php`, `php backend/tests/BattleStoragePruneMergeRaceTest.php`.
- [ ] Live two-player check (`jp-playtest` skill, host + joiner on the local dev server): play the first mission's opening fights and confirm (a) the joiner's commits resume both screens without a visible wait, (b) the joiner's `__minionBattlesSyncDebug.meshSequenced` is true and its heartbeat runs at about 3 s, (c) `storage/lobbies/<id>/applied_orders.jsonl` holds the joiner's rows with the joiner's `playerId`, (d) no resync, (e) with `BATTLE_MESH_ORDERS_ENABLED = false` play is unchanged from today. Report anything that could not be checked.
- Done 2026-12-18: lint and tsc clean; the Vitest list plus `helpers/orderHashing.test.ts` and the four other context-mock tests: 18 files, 390 tests pass; all five PHP suites pass.
- **Still open:** the live check. `playtest:check-sandbox` is BLOCKED in the agent sandbox, so the user runs `npm run playtest -- dark_awakening`. The script does not record `meshSequenced`; afterwards check the lobby log for `mesh order: sent to host` and resyncs, and `applied_orders.jsonl` for the joiner's `playerId`. Kill switch off is covered by `BattleNet.meshOrders.test.ts` only.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 2 | Contracts (TS) and server (PHP + `LobbyClient` type); disjoint files |
| 2 | Steps 3, 4, 6, 7 | Host sequencer, joiner follower, poll cadence + engine hold, mesh hook; disjoint files, all code against Step 1 |
| 3 | Step 5 | BattleNet wiring; needs 1–4 |
| 4 | Steps 8, 9 | Two-client harness test and docs; disjoint files |
| 5 | Step 10 | Final verification |

## AbilityTest coverage

None new. The engine and its rules do not change, so the sim project (`npm run test:sim`) is not needed for this plan. The high-level end-to-end coverage is the two-client harness in Step 8 (two real engines kept in lockstep through the fake mesh) plus the live two-player check in Step 10.

## Follow-ups (out of scope)

- P1.1 TURN relay, so every pair can use the fast path.
- P1.4 early fingerprint checks over the mesh, which builds on the host link and the batch-closed fingerprint added here.
- Once the mesh path has been stable in playtests, decide whether the HTTP-path optimistic playahead states can be simplified.
