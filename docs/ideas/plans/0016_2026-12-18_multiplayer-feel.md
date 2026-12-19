# Multiplayer feel: fewer rewinds, faster turns

Co-op battles are frustrating to play: the screen rewinds when you commit, you wait on the server between turns, and desyncs end in resyncs or reloads. This plan explains why, using diagrams of how a turn flows today, and proposes changes taken from real-time games: peer-to-peer command exchange with the host as sequencer (RTS and co-op titles), "simulate the real timeline, predict only for display" (rollback netcode), plan-then-execute turns with ghost previews (We-Go tactics games), and queued orders (RTS shift-queue). Each item opens with a short overview and a diagram. Technical detail sits in closed **Technical details** rows you can open.

- **Low:** a few changes to a few files.
- **Medium:** overhauls a small subsystem.
- **Large:** touches many parts of the code and likely needs a data migration.

Baseline: written against `master` on 2026-12-18, after the host persist queue, the kept-playahead desync fixes and the playtest 0003 fixes (P0.12, P0.14, P0.15, P0.16). The WebRTC mesh (`WebRtcLobbyMesh.ts`) is on (`ENABLE_WEBRTC_LOBBY`) and carries ghost plans, sync nudges, reaction claims and admin commands. Player A (teal) is the host and Player B (violet) a joiner in every diagram; amber is HTTP to the PHP server, green is the data channel.

---

## How a turn flows today {section}

- **Pause planes.** The whole battle stops whenever any player unit has nothing to do, and resumes once every waiting unit has an order. Teammates whose units are nearly done get pulled into the same pause (co-op cancel).
- **Orders go through the server.** A player POSTs an order. The other side hears about it from a mesh nudge or the 500 ms heartbeat, then fetches it, and the host merges it into `applied_orders`. Nudges carry no order data.
- **Both sides guess ahead** to hide that delay. A joiner that sends the last order resumes before the host has accepted it ("optimistic playahead"), and the host runs up to 10 s ahead of what is saved. A dozen sync states exist to tidy up after those guesses.
- **The ability preview (ITS) runs on the live engine.** When you press Continue, the preview is either kept, partly rewound or fully rewound, depending on whether a teammate could have changed it.

> [!DIAGRAM] mp-architecture
> The moving dots are one order. Today it travels joiner → server → host; proposed, it goes straight across.

> [!DETAILS] Technical details: the pieces involved
> - **Engine:** `GameEngine` pauses through `OrderPauseController.commitDeferredOrderPauseAfterCompletedTick`; `tryResumeParallel` clears the pause once `OrderManager` has an order for every waiter. The co-op cancel merge is `resolveMergedPauseWaiters` / `planCoopCancelForUnit`.
> - **Network:** `BattleNet` (`game/battlenet/`) owns the heartbeat `PollLoop` (500 ms, `HEARTBEAT_POLL_INTERVAL_MS`), `OrderQueueController` (deferred and staged rows), `SyncReconciler` / `HeartbeatTerminalReconciler` (ahead/behind/hash checks), `RecoveryCoordinator` (resync tiers) and `HostPersistQueue` (host saves, `persist-cycles`).
> - **Server:** `backend/BattleStorage.php` keeps `pending_orders.jsonl`, `applied_orders.jsonl`, `snapshots/` and `fingerprints.jsonl`; `AppendOrderAccept.php` decides which appends are accepted.
> - **Mesh:** `useBattleSyncNudges` sends `battle_sync_nudge` after an append, a merge or a checkpoint; receivers do an immediate heartbeat poll. `PeerLinkTracker` knows which links have been up since when.
> - Normative docs: `docs/game-sync-plan.md`, `docs/interactive-sequential-targeting.md`, and the `game-sync-data-flow` and `webrtc-lobby-mesh` skills.

> [!DIAGRAM] mp-rewind-today
> What Continue does with your preview. Any pause you share with a teammate rewinds to the mark, because your preview assumed they would Wait. A preview that runs past a teammate's next pause rewinds partway.

> [!DETAILS] Technical details: the three commit modes
> - `InteractiveTargetingSession.getCommitMode` returns `rollback`, `plane` or `in_place`. `itsBegin` queues an assumed `wait` for every other waiter at the mark (`assumedWaitUnitIds`), which forces `rollback`.
> - During any preview, a pause that includes only allies is **dropped** (`onItsParallelPauseDecision('drop')`) and its snapshot kept as the commit plane (`ItsCommitPlane`); a joiner **freezes** instead when the pause includes its own units (`freezeItsOnLocalPlayerParallelPause`).
> - Rollback and plane commits capture the canvas, show "⏪ Rewind" and wait for `REWIND_OVERLAY_FADE_MS` (1000 ms) before the restore resolves (`deferRewindPresentationUntilNotified`).
> - `in_place` keeps the preview as the real timeline. Any difference between preview and real run then becomes a desync on the other clients (playtest [0003](plan:0003) P0.10 and P0.16, lobby 5E0F6B).

## Why it feels bad {section}

- **Rewinds are part of normal co-op play.** Sharing a pause, or casting something longer than a teammate's action, ends in a visible rewind.
- **The server sits between the players.** A commit takes two to four HTTP round trips to reach the other player, plus up to 500 ms when a nudge is lost.
- **Guessing ahead causes the resyncs.** Most of the ~16 `requestResync` reasons are about one side being ahead of or behind the other (`stuck-paused-host-ahead`, `paused-behind-host-tail`, `waiting-for-host-paused-stall`, `ahead-of-host`, `staged-remote-rows-overflow`, …).
- **In-place commits turn preview differences into desyncs.** Then the player sees a resync banner, or a reload.
- **Everyone stops for everyone.** There is no way to say what a busy unit does next, so every idle moment stops both players.

## The proposals at a glance {section}

> [!DIAGRAM] mp-roadmap
> Arrows mean "needs" or "works best after". P0.1 and P1.2 can ship this week; P0.2 and P0.3 are the two foundations and can run in parallel (network layer vs engine, preview and renderer).

---

## P0: Biggest wins

### [x] P0.1 Shorten the rollback rewind fade
**Complexity:** Low (one constant and a check in play). **Helps:** every rollback, Reset and Replay until P0.3 lands.

- Every rollback Continue, Reset and Replay takes at least one second, because the restore waits for a 1000 ms fade. Swapping abilities already uses 150 ms and reads fine.
- Drop the rollback fade to about 250 ms and keep the "Rewinding" banner only for rollbacks. This is the stopgap; P0.3 removes the overlay altogether.

> [!DETAILS] Technical details
> - `REWIND_OVERLAY_FADE_MS` and `REWIND_OVERLAY_QUICK_FADE_MS` live in `ui/pages/battlePhase/rewindFade.ts`; `rewindFadeMsForReason` picks one per `SequentialTargetingRewindReason` (`rollback`, `turn_committed`, `swap`, in `BattleSession.ts`).
> - `BattlePhase` holds `_restoreToMark` until the fade timer fires, so a shorter fade also gives control back sooner.
> - Check it in a two-player game: Continue at a shared pause, Reset, Replay.

### P0.2 Send orders over the mesh, with the host as sequencer
**Complexity:** Large (BattleNet, LobbyClient, two PHP handlers; the engine is untouched). **Helps:** every co-op turn; removes most resync reasons from the normal path.

**Status:** built 2026-12-18 (commit `2e63a1fe`, plan `docs/plans/mesh-orders-host-sequencer.md`). Automated tests pass; the live two-player check is still open, so this is not ticked yet.

- A joiner sends its order straight to the host over the data channel. The host checks it, applies it and broadcasts "batch closed" with the batch's orders and its fingerprint.
- Everyone resumes within one peer round trip (about 50 ms) instead of two to four HTTP round trips. The host writes the server log in the background, so late joiners, reloads and replays work as today.
- While the host link is up, joiners stop guessing ahead of the host, so the ahead-of-host states and their resyncs go quiet. When the link is down, today's HTTP path takes over unchanged.

> [!DIAGRAM] mp-order-sequence
> The same moment both ways: Player B sends the last order a pause is waiting on. The thick bars show when each player's battle is running.

> [!DETAILS] Technical details: messages and checks
> - New mesh events next to `battle_sync_nudge`: `battle_order` (joiner → host: the full `BattleOrder`, `atTick`, `idHash`), `battle_batch_closed` (host → all: `atTick`, the batch's finalized rows, the fingerprint at `atTick - 1`) and `battle_order_rejected` (host → sender, with the same reasons `AppendOrderAccept` gives today).
> - The host's check is the PHP accept rules in TypeScript: the sender owns the unit (with the admin take-over rule from `adminCommandGrantsUnitControl`), `atTick` is the open batch, one row per player, unit and tick, and a draft is replaced by a later row.
> - Both sides apply rows through `BattleSession.applyRemoteOrders` and its `idHash` dedupe, so a row that arrives by mesh and later by HTTP is applied once.
> - The host persists with `HostPersistQueue` and `persist-cycles` (`PersistHostCyclesHandler`): it appends rows for other players on their behalf and merges them. That endpoint needs to accept host-relayed rows for other players' units, checked against the lobby's host id.
> - While `PeerLinkTracker` reports the host link up, a joiner's heartbeat slows to `HEARTBEAT_POLL_IDLE_MS` (3 s) as a safety net; it returns to 500 ms the moment the link drops.
> - The model already exists twice: `ReactionClaimController` and `AdminCommandController` both have the host decide over the mesh, with the recorded row as the truth.

> [!DETAILS] Technical details: what it removes, risks, tests
> - **Quiet while linked:** `optimistic_client_playahead`, `waiting_for_host`, the host-anchor wait, staged remote rows, soft-align, and the resync reasons `stuck-paused-host-ahead`, `paused-behind-host-tail`, `waiting-for-host-paused-stall`, `staged-remote-rows-overflow`, `deferred-queue-overflow` and `ahead-of-host`. They stay for the HTTP fallback.
> - **One writer:** with only the host appending, merging and pruning, in one ordered queue, races like a snapshot's prune deleting a joiner's unmerged order (playtest [0003](plan:0003) P0.15) cannot happen on the normal path.
> - **Host lost mid-batch:** a joiner keeps its rows until the heartbeat shows them merged, and POSTs them itself if the host link drops first.
> - **Trust:** mesh peers are lobby members (signaling goes through the lobby API). The host applies the same ownership checks the server does today.
> - **Reachability:** some network pairs never connect with STUN only; see P1.1. Without a link the game behaves exactly as today.
> - **Tests:** a `BattleNet.test.ts` harness with a fake mesh for a host and a joiner, covering a dropped, duplicated and late `battle_order`, a link drop mid-batch, and a rejected order.

> [!DECISION] Should joiners keep optimistic playahead while the host link is up?
> - Drop it: resuming waits one peer round trip (~50 ms, hidden by a short lock-in animation), and the ahead-of-host states leave the normal path.
> - Keep it: zero-delay resume, but every ahead-of-host state stays in the hot path.
>
> **Recommendation:** drop it while linked; keep it only for the HTTP fallback.

> [!DECISION] Who writes order rows to the server?
> - Host only (joiners POST only when the host link is down): one writer, no append/prune races, fewer requests.
> - Both, as today plus the host's copy: more redundancy if the host dies mid-batch, but two writers again.
>
> **Recommendation:** host only, with joiners holding unconfirmed rows to re-send.

### P0.3 Run the preview on a shadow engine and show plans as ghosts
**Complexity:** Large (ITS session, BattleSession, renderer, a ghost render pass; it replaces most of the commit-mode code). **Helps:** removes every visible rewind and the preview-vs-real desync family.

- The live engine only ever runs real orders. Your ability preview runs on a copy taken at the mark (the "shadow engine"), and the renderer draws whichever engine you are looking at.
- **Nobody else can change your turn:** on Continue the live engine catches up in the background and the view switches to it. If it matches the preview, nothing moves on screen.
- **A teammate still can:** the view returns to the live world, waiting at the mark, with your plan drawn as a ghost (path, hits, end pose). The turn plays for real once everyone locks in.
- A preview that differs from the real run can no longer desync anyone. The worst case is a short visual snap and a logged divergence, which also finds those bugs for us.

> [!DIAGRAM] mp-shadow-flow
> What Continue does. The live engine never leaves the real timeline, so there is never anything to rewind.

> [!DIAGRAM] mp-ghost-mockup
> The same moment for the player: today the screen rewinds. Proposed, your plan stays on screen as a ghost and you can watch your teammate's aim move while they decide.

> [!DETAILS] Technical details: how it works
> - `itsBegin` already takes the mark with `engine.toJSON()`. Build the shadow from it with `GameEngine.fromJSON` and run the preview there; assumed waits and dropped pauses then live only on the shadow.
> - `GameRenderer` already moves between engines (`unbindFromEngine`, reused by `teardownEngineAndRendererOnly` on every rewind today). Point it at the shadow during the preview and back to the live engine after.
> - **Certain commit** (today's `in_place`): queue the finalized order on the live engine at the mark batch, step it headless (a capped number of `fixedUpdate` calls per frame while the Done frame stays up) to the shadow's tick, then compare fingerprints tick by tick. On a match, swap. On a mismatch, swap with a 150 ms sprite tween and log a `preview/canon divergence` diagnostic with both rings.
> - **Uncertain commit** (today's `rollback` and `plane`): queue the order on the live engine, switch the view back to it, and draw the shadow's path, hit markers and end pose as a ghost pass (next to `PreviewRenderer`). The ghost clears when the live run reaches the end of the plan.
> - **Teammate order arrives mid-preview:** rebuild a second shadow from the mark with their order and your collected picks (today's Replay inputs), run it to the current tick in the background, and swap shadows with the same tween.

> [!DETAILS] Technical details: what it removes, risks, tests
> - **Removes:** `getCommitMode` and its three modes, `ItsCommitPlane`, `finalizePlaneSnapshot`, `promotePreviewAtPlane`, `heldRemoteOrders`, the rewind overlay and canvas capture, `restoreFromInMemorySnapshot` on commit, `reemitSuppressedTerminalOutcome`, and the joiner freeze vs host drop split (`freezeItsOnLocalPlayerParallelPause`).
> - **Two engines on one page:** audit module-level state first. `resetGameObjectIdCounter` is global and called from `fromJSON`, and `tickStateHistory` is shared. Each engine needs its own id sequence and history.
> - **CPU:** catching up runs the real simulation for the length of the preview (usually under 3 s of game time). Measure with `tickPerformanceTracker` before choosing the per-frame cap.
> - **Memory:** a second live engine while previewing; checkpoints are ~100 KB serialized.
> - **Tests:** shadow lifecycle (begin, swap, rebuild on a teammate order, abort on resync) in `interactiveTargeting.test.ts`; `previewCanonEquivalence.test.ts` becomes a check that the swap path finds no divergence for each ability it covers.

> [!DECISION] What should the screen show at a shared pause after you press Continue?
> - A ghost over the live world (as drawn): the world waits at the mark with your plan translucent on top. Honest about what is decided; needs a ghost render pass.
> - Your preview's last frame, frozen until everyone locks in, then a cut to the real run: no ghost pass, but the cut at the end is a jump.
>
> **Recommendation:** the ghost.

---

## P1: Good to do

### P1.1 Add a TURN relay to the mesh
**Complexity:** Low (config plus a credential endpoint). **Prerequisite for P0.2** (without it, some players never get the fast path).

- `ICE_SERVERS` in `WebRtcLobbyMesh.ts` lists one public STUN server and no TURN relay. Players behind strict NATs or firewalls never connect, and they would silently stay on the slow path.
- Add a TURN relay with short-lived credentials from the backend, and show each peer's link as direct, relayed or none in the debug console so slow-path players are visible.

> [!DETAILS] Technical details
> - Credentials: a small `GET …/webrtc/ice` handler returning time-limited TURN username and password (HMAC with a shared secret), read when the mesh builds a peer connection.
> - Link type: `RTCPeerConnection.getStats()` reports the selected candidate pair; `relay` means TURN.
> - Signaling still rides the lobby message poll (~2.5 s a hop), so the first connection takes a few seconds. That is fine because links open at `pre_mission_story`.

> [!DECISION] Where should the TURN relay run?
> - A hosted TURN service: nothing to operate, pay per GB relayed (battle traffic is small).
> - coturn on our own server: free, but another service to keep up and secure.
>
> **Recommendation:** a hosted service first; move it in-house only if cost matters.

### [x] P1.2 Show what each teammate is doing
**Complexity:** Low. **Helps:** P2.1; makes waiting feel shorter even before P0.2 and P0.3.

- Ghost plans already stream every 100 ms, but during a preview the outbound plan is empty, so the waiting player sees nothing while a teammate previews, and nothing says who has locked in.
- Add a chip per player over the battle: "Planning Swing Bat…", "Locked in ✓", or "Thinking · 12 s". The order row stays the truth; the chip is a hint.

> [!DETAILS] Technical details
> - `buildOutboundGhostPlan` (`game/interaction/ghostPlanRenderPolicy.ts`) returns `null` during ITS playahead. Send a separate `planning_status` mesh event instead (ability id, phase, locked in) so the ghost rules stay as they are.
> - "Locked in" comes from the local order state (a finalized row queued for that unit at the open batch), so it is right even without the mesh.
> - Draw the chips next to the `TurnIndicator` plaque; add a Storybook case to the Turn Plaque entry.
> - The chips are drawn in the mock-up under P0.3.

### P1.3 Let players queue their unit's next order
**Complexity:** Medium (engine order rules, serialization, one UI gesture). **Helps:** fewer stops for everyone, fewer previews that run into a teammate's pause.

- Today every unit's idle moment stops the whole battle, even when its player already knows what it should do next.
- At any pause, a player whose unit is still busy can queue one order for it. The queued order rides that pause's batch like any order, so every client stores it at the same tick. When the unit goes idle, the engine starts it instead of stopping the battle.
- If the queued order is no longer valid when its turn comes (target dead, out of range, no uses left), the pause forms as it does today.

> [!DIAGRAM] mp-queue-timeline
> Two units over ten seconds. Every red line stops both players. With queued orders, three of the seven stops disappear.

> [!DETAILS] Technical details
> - Order shape: `BattleOrder.queued: true`, applied at the open batch but stored as `Unit.queuedOrder` (serialized in `unitToJSON`) rather than started.
> - Engine: before `OrderManager.shouldPauseForOrders` makes a unit a waiter, `OrderPauseController` checks for a queued order and validates it with the same checks `applyOrder` runs. Valid: apply and skip the waiter. Not valid: drop it and pause as today. The same rule runs in the preview, so preview and real run agree.
> - UI: shift-click a card (or shift-number key) while your unit is busy; a small chip on the unit shows what is queued; click the chip to clear it.
> - Later, the same slot can hold standing rules as unit data, for example "auto-Wait while channeling" or "continue the Combo".
> - Tests: an engine test where the queued order starts on the idle tick with no pause, one where it is invalid and the pause forms, and a `toJSON` round trip mid-queue.

> [!DECISION] How many orders can a unit queue?
> - One: easy to show and to clear, and it matches "what next".
> - A list (RTS shift-queue): more power, more UI, more to go stale.
>
> **Recommendation:** one.

### P1.4 Catch desyncs early and fix them over the mesh
**Complexity:** Medium (BattleNet, RecoveryCoordinator, a renderer tween). **Needs P0.2's link.**

- Today a joiner only compares fingerprints with the host through the server, usually at the next pause. In lobby DA8A43 the games split at tick 1245 and nobody noticed until 1293. Recovery then runs HTTP tiers and can end in a page reload.
- The host sends a tiny fingerprint every 15 ticks over the mesh. A joiner checks it right away, asks the host for its state over the mesh on a mismatch, loads it, and slides units to their corrected places in 150 ms instead of showing a spinner.

> [!DIAGRAM] mp-desync-recovery
> Ticks from playtest 0003, lobby DA8A43.

> [!DETAILS] Technical details
> - Fingerprint event: `{ tick, fp }` from `FingerprintBatcher`'s queue, sent alongside the HTTP batch. Joiners compare against their own ring (`session.getLatestFingerprint` history).
> - State transfer: the host sends `engine.toJSON()` at its current tick in 16 KB chunks (about seven for a typical 100 KB checkpoint) with a checksum; the joiner loads it through the existing recovery load (`teardownEngineAndRendererOnly` + load), with the order replay rule `ordersBakedThroughTick`.
> - Tween: remember each unit's last drawn position before the swap and ease to the new one in `UnitRenderer`.
> - The first bad tick goes into the desync log, which makes bisecting much faster.
> - HTTP tiers in `RecoveryCoordinator` stay as the fallback.

---

## P2: Nice to do

### P2.1 Let teammates who go idle close together plan together
**Complexity:** Medium (pause formation rules). **Works best after P0.3 and P1.2.**

- Two pauses a fraction of a second apart means two stops, with each player watching the other decide. One shared pause lets both plan at once.
- The co-op cancel already does this for units in their co-op cooldown window. Widen it to any teammate who will be idle within a short window (about 0.5 s).
- Until P0.3 lands, a shared pause means a rewind for whoever commits first, so this should wait.

> [!DIAGRAM] mp-merge-window
> Stormy goes idle at 2.0 s and Rocky at 2.4 s. The two rows below are the two ways to make that one pause.

> [!DETAILS] Technical details
> - Pull in: extend `planCoopCancelForUnit` with "remaining action time under the window" as another way to qualify, and cancel the tail like the co-op cancel does today.
> - Push back: when a pause forms, check whether a teammate's unit will be idle within the window; if so, hold the pause until then (the idle units stand still) and form one pause with all of them.
> - Either way the rule must run identically in the preview (`resolveMergedPauseWaiters`) so the shadow and the real run agree.

> [!DECISION] How should two nearly-simultaneous idle moments become one pause?
> - Pull in: cut the teammate's last fraction of a second (a wider co-op cancel). No idle time, but it shortens their recovery.
> - Push back: the first unit stands still until the teammate is free. Nothing is cut, but the first unit loses up to the window's length.
>
> **Recommendation:** pull in, with a window of about 0.5 s, because it reuses the co-op cancel rules players already know.

### P2.2 Show when the host has tabbed out
**Complexity:** Low.

- When the host's tab is hidden the battle runs slowly for everyone. The worker-clock fallback (`game/loopClock.ts`) keeps the host's simulation going, but nobody is told why a turn is slow.
- Show "Host is in the background" when the host's tick rate drops (from the heartbeat, or the mesh once P0.2 lands). This is the open half of playtest [0003](plan:0003) P0.8.

### P2.3 Hand the host role over when the host leaves
**Complexity:** Large (election, server ownership change, reconnect). **Works best after P0.2.**

- A host who closes the tab ends the battle for everyone; `docs/game-sync-plan.md` still lists host migration as a TODO.
- With P0.2, every linked joiner holds the real timeline, so the remaining players can pick a new host (for example the lowest player id among linked peers), the server can switch its host id, and the battle carries on from the new host's engine.

> [!DETAILS] Technical details
> - Election over the mesh, confirmed by a server call that switches `Lobby` host id only if the old host's heartbeat has gone stale.
> - The new host flushes any rows it holds that the server lacks, saves a checkpoint, and starts sequencing.
> - Joiners that disagree with the new host's fingerprint load its state as in P1.4.

### P2.4 Add an optional decision timer
**Complexity:** Low.

- An optional per-lobby timer for each decision. A rope shows near the end, and Pass is sent when it runs out. Off by default.
- It uses the existing idle tracking (`usePlayerAttention`) for the warning.

---

## Suggested order

- **This week:** P0.1 (fade) and P1.2 (status chips). Both are small and players will feel them straight away.
- **Network track:** P1.1 (TURN), then P0.2 (orders over the mesh), then P1.4 (early desync catch), then P2.3 (host migration).
- **Engine track, in parallel:** P0.3 (shadow-engine preview), then P2.1 (plan together).
- **Any time:** P1.3 (order queueing), P2.2 (background-host banner), P2.4 (decision timer).
