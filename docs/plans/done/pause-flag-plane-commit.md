# Plan: Pause-flag correction after an ITS plane commit

> **Completed 2026-11-26.**
> - **Server.** It accepts a same-hash running→paused fingerprint row as an appended correction, and readers upgrade to it (Step 1).
> - **Engine.** A pause formed late (ITS plane or in-place commit) marks the tick's existing ring row paused and re-sends the stored hash, via `FingerprintRing.markLatestPaused` and `GameEngine.markCompletedTickPaused` (Step 2).
> - **Non-host.** A non-host treats the matching order-batch pause mismatch as synced and records the anchor tick (Step 3).
> - **Verification.** The PHP test, 5 Vitest files (90 tests), `lint:changed` and `tsc --noEmit` pass.
>
> Note from Step 4: on the plane path the restored engine usually already has `paused: true` for the plane tick, because `fromJSON` infers a wait from idle player units. This leaves the bug as described: the bad server row comes from the preview-buffer flush, not the ring. But the ring amend matters mainly on the in-place path, and the non-host mirror there.
>
> Follow-ups: none required. The optional stale-row flush cleanup is under Out of scope. Not checked in a live two-player lobby.

Lobby **0540F9** (South Gate Swarm). The non-host reloaded forever on `pause-flag-equal-tick-mismatch` at tick 1708. The world hash matched (`491c3a706af2b5e9`). The pause bit did not.

The host committed an interactive-targeting preview with `commitMode: "plane"`. During that preview an ally-only pause is dropped, so tick 1708 is fingerprinted as **running**. `promotePreviewAtPlaneFor` flushes those rows, then `formItsCommitPlanePause` forms the real pause and saves snapshot `1708.json` (`waitingForOrders.atTick` 1709, waiter `unit_1`). The snapshot POST already sends `checkpointFingerprintPaused: true` (`SnapshotPersistence.buildPauseCheckpointPayload` reads `getFingerprintTailPaused()`). `BattleStorage::appendFingerprints` treats any pause change as a conflict and keeps the first row, so `paused: false` stays canonical. Heartbeat `hostPaused` is that row. The non-host reached the same tick on the canonical timeline, where the pause is committed before the fingerprint is recorded, so their ring says `paused: true`. Recovery loads the matching snapshot, still sees the pause mismatch, rewinds to snapshot 1048, fails to catch up, and calls `window.location.reload()`. The next load repeats it.

Pause is not part of the hash. A same-hash pause mismatch is metadata, but only one shape is safe to ignore.

Scope: new lobbies. Lobby 0540F9's stored `fingerprints.jsonl` has no `paused: true` row for tick 1708 (that write was rejected, not appended), so nothing here repairs it on disk. Lobbies are throwaway; no migration or one-off repair. On that lobby, Step 3 does stop the equal-tick reload at 1708, but it is not expected to survive the next turn: after the batch resolves the server keeps `hostTick` at 1708 (the latest snapshot still has `waitingForOrders.atTick` 1709) with `hostPaused: false`, so the non-host's ahead-of-tail check (`pause-flag-tail-mismatch`) fires instead.

The same mismatch has a mirror on a non-host. A non-host also drops ally-only pauses during a preview, so it can take the plane or in-place commit path too. Its ring then says `paused: false` for the tick while the host's canonical row says `paused: true`, and the equal-tick check resyncs. Step 2 fixes both directions because the re-emit lives in the engine, not in host-only code.

## Decisions

1. **Same-hash pause correction is one direction only.** `paused: false` → `paused: true` with the same `fp` becomes canonical. `paused: true` → `paused: false` stays a conflict and must not revert a correction. A different `fp` stays a conflict and keeps the first hash. Readers must observe the correction (today the first line wins, and a rejected write is not even appended).
2. **The late-formed pause marks the tick's existing row paused; it never writes a new hash.** `formSavedParallelPause` is the only path that forms a pause after the tick was already fingerprinted (`formItsCommitPlanePause` and `commitDroppedItsPreviewPauseForStopTick`). After it commits, the engine flips that tick's ring row to `paused: true` and re-emits it.
   - **Ring: one row per tick, `paused` only.** The ring's latest row is already this tick: the plane restore has just pushed the plane tick (`pausedRestore`), and on the in-place path `tickFinish` pushed the drop tick, which is still the current tick. Amend that row's `paused` flag in place; keep its stored `fp`. A second row would make `latest()` say `true` while `getEntryAt` and `range(t, t)[0]` still said `false`, and `isFingerprintAlignedWithHeartbeat` reads `range[0]` once the local sim is ahead of the host tick, so it would fail a pause check the equal-tick path had already passed.
   - **Amend only, never push.** The amend applies only when the latest row's tick is the given tick. Otherwise it changes nothing and reports that, so a future caller with an older tick cannot recreate the duplicate this removes.
   - **Callback: the stored hash, re-emitted.** Call `onTickComplete` with `paused: true` and the hex already stored for that tick. The host batcher then queues `paused: true` after the preview's `paused: false` row. The snapshot POST is the other writer of `paused: true`; the server rule makes whichever arrives second win, and a later `paused: false` retry cannot undo it.
   - **Same hash only.** The server correction applies to the same `fp`; a different hash is a conflict and the server keeps the original row. Co-op cancels and `snapshotIndex++` run inside `commitDeferredOrderPauseAfterCompletedTick` before the re-emit, and neither mixes the runtime fingerprint today (`itsCommitPlane.engine.test.ts` already expects the hex to match a canonical pause). If the live runtime hex ever differs from the stored row's, `console.warn` both. Do not write the new hash into the ring or the callback: it would only turn a pause-flag mismatch into a `hash-mismatch` resync.
   - **Normal path unchanged.** `tickFinish` is not touched. It commits through `commitDeferredOrderPauseAfterCompletedTick` before it records the row, so a normal end-of-tick pause is still recorded once.
3. **Non-host equal-tick pause mismatch is synced only for that formed plane.** New `SyncReconciler.nonHostPauseFlagMismatchBenignForFormedPlane`. Do not widen `hostPauseFlagMismatchBenignForParallelBatch` (it stays host-only) and do not change `isFingerprintAlignedWithHeartbeat` (recovery must not treat every pause mismatch as success). The reconciler uses the new method only in the existing equal-tick branch, immediately before `requestResync('pause-flag-equal-tick-mismatch')`.

The safe shape, all required:

- non-host
- `local.tick === engineTick === heartbeat.hostTick`
- `local.fp === heartbeat.hostFingerprint`
- `local.paused === true` and `heartbeat.hostPaused === false`
- `session.isPausedForOrderSync()`
- local `waitingForOrders.atTick === engineTick + 1`
- `heartbeat.orderBatchAtTick === engineTick + 1`

Still resync (`pause-flag-equal-tick-mismatch`, or the existing hash-mismatch branch when the hash differs):

- `orderBatchAtTick` null or any other tick (host snapshot is not in this pause)
- local batch tick is not `engineTick + 1`, or the engine is not paused for order sync (story pause and other pauses)
- the opposite flags (`local.paused === false`, `hostPaused === true`)
- host (unchanged host path)

`orderBatchAtTick` is set only while `expectingFromPlayerIds` is non-empty, so the heartbeat already says a parallel batch is open. Do not also require that the local player is in that expecting list: the other player in the same batch is paused too.

No new AbilityTest. This is fingerprint metadata and heartbeat reconciliation, not a combat scenario. Do not run `npm run test:sim`.

## Agent Instructions

Executed by **`/jp-implement-plan`**. The invoking agent is the orchestrator only: it runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`), owns this plan file, checks each wave, and reports completion. Each worker implements exactly one step, edits only that step's files, does not edit this plan file, reports a one-line summary per item, and stops without spawning agents. Workflow: `.cursor/skills/jp-implement-plan/SKILL.md`.

Skills: `working-on-minion-battles`, `game-sync-data-flow`, `game-engine`.

Per step: write the step's tests, run ESLint on the step's files, and run `npx tsc --noEmit` only if the step crosses an interface boundary (judge only errors in the step's files). Do not run Vitest or the PHP test until Step 4. Each step ends with a `Verify:` line that names what Step 4 runs.

## Step 1: Accept a same-hash running-to-paused correction

Depends on: none
Model: sonnet
Files: `backend/BattleStorage.php`, `backend/Http/Handlers/Battle/AppendFingerprintsHandler.php`, `backend/tests/FingerprintPauseCorrectionTest.php` (new)

- [x] In `BattleStorage::appendFingerprints`, keep first-writer-wins for a new tick, an identical `(fp, paused)` duplicate, and any different `fp`. Add one exception: canonical `paused: false` and incoming `paused: true` with the same `fp` is a pause correction. Append that row (do not rewrite the file), count it in a new `pauseCorrections` field on the returned `{appended, duplicates, conflicts, pauseCorrections}`, and update the in-memory canonical row so a later record in the same call sees `paused: true`. `paused: true` then incoming `paused: false` with the same `fp` increments `conflicts` and writes nothing. Update the method docblock to state these rules.
  - Done: same-hash false→true appended as a correction (`pauseCorrections`, in-memory canonical upgraded); true→false and different hash stay conflicts; the existing-file scan also upgrades on a later true line, so a retry after a correction is a duplicate. Empty-records return includes `pauseCorrections: 0`.
- [x] Teach `getFingerprintsRange` and `getLatestFingerprint` the same rule. First line still wins the `fp` (and `adminReason`). A later line for that tick with the same `fp` and `paused: true` upgrades a canonical `paused: false`. A later different `fp` does not replace the hash. A later `paused: false` does not downgrade `paused: true`. `getLatestFingerprint` must apply the upgrade when the later line's tick equals the current max tick, not only when the tick is greater. Heartbeat `hostPaused` reads `getFingerprintsRange` for `hostTick`, so that reader is the one non-hosts see the correction through.
  - Done: first line keeps `fp`/`adminReason`; a later same-hash true upgrades false; `getLatestFingerprint` upgrades at the current max tick.
- [x] `AppendFingerprintsHandler` returns `pauseCorrections` alongside the existing counts. `rejectedReason` stays `conflicting_fingerprint_for_tick` only when `conflicts > 0`. A correction alone leaves `rejectedReason` null.
  - Done: handler returns `pauseCorrections`; `rejectedReason` only when `conflicts > 0`.
- [x] Add `backend/tests/FingerprintPauseCorrectionTest.php` in the style of `backend/tests/ReactionClaimRecordTest.php` (`php backend/tests/FingerprintPauseCorrectionTest.php`, temp `BattleStorage` root, non-zero exit on failure). Cover: `false` then `true` (range and latest both `paused: true`, `pauseCorrections === 1`, `conflicts === 0`, and `fingerprints.jsonl` still has two lines with the first still `paused: false`, so a rewrite of the first line fails the test); one call with `[false, true]` for the same tick (ends `paused: true`); `true` then `false` (stays `paused: true`, `conflicts === 1`, `pauseCorrections === 0`); a different `fp` (conflict, original `fp` kept); identical row (duplicate, no correction).
  - Done: 18 checks pass, including the two-line append-only assertion and a running retry after a correction. Conflict cases print expected `[BattleStorage] fingerprint conflict` error_log lines.

Verify: `php backend/tests/FingerprintPauseCorrectionTest.php`

## Step 2: Re-emit the formed pause on the fingerprint ring

Depends on: none
Model: opus (the late-form path must emit once; the normal tickFinish path must not emit twice)
Files: `app/js/games/minion_battles/game/Fingerprint.ts`, `app/js/games/minion_battles/game/Fingerprint.test.ts`, `app/js/games/minion_battles/game/GameEngine.ts`, `app/js/games/minion_battles/game/orderPause/OrderPauseController.ts`, `app/js/games/minion_battles/game/orderPause/formedPauseFingerprint.test.ts` (new)

- [x] **Ring amend.** Add `FingerprintRing.markLatestPaused(tick: number): FingerprintRingEntry | null`. When the ring is non-empty and the latest entry's tick equals `tick`, set that entry's paused flag to `true` in place (fp, `count` and `head` unchanged) and return the updated entry. Otherwise change nothing and return `null`; never push. Docblock: amends only the newest row, so it cannot create a second row for a tick. Leave `push`, `getEntryAt` and `range` as they are. In `Fingerprint.test.ts`'s `FingerprintRing` block, cover: an amend keeps one row (`range(t, t)` has length 1, and `getEntryAt`, `range(t, t)[0]` and `latest()` all report `paused: true` with the original fp); an older or newer tick returns `null` and leaves the ring unchanged; an empty ring returns `null`; after the ring wraps, the amend changes the newest slot, not the oldest.
  - Done: `markLatestPaused` flips the newest row in place and returns it; `null` with no change for an empty ring or a different tick; never pushes.
- [x] **Engine method.** Add a public `GameEngine.markCompletedTickPaused(): boolean`, with a docblock saying it is for a pause formed after the tick's row was recorded. It calls `runtimeFingerprintRing.markLatestPaused(this.gameTick)`. On `null`, `console.warn` the tick and the latest row's tick and return false without calling the callback. Otherwise, when `getRuntimeFingerprintHex()` differs from the amended entry's hex, `console.warn` the tick and both hexes (the engine has no lobby-log hook; do not add one). Then call `onTickComplete(this.gameTick, <amended entry's hex>, true)` and return true. Do not touch `tickFinish`, and do not cast or index into private members (`as any`, `engine['onTickComplete']`) from `OrderPauseController`.
  - Done: `markCompletedTickPaused` warns and returns false on `null`; otherwise warns on a hex mismatch and emits the stored hex with `paused: true`. `tickFinish` untouched.
- [x] **Re-emit after a late pause.** At the end of `formSavedParallelPause`, when `commitDeferredOrderPauseAfterCompletedTick()` returns true, call `engine.markCompletedTickPaused()`, then return true (the pause formed whatever the amend returns).
  - Done: `formSavedParallelPause` returns false when no pause formed; otherwise calls `markCompletedTickPaused()` and returns true.
- [x] Add `formedPauseFingerprint.test.ts`. Follow the preview setup in `orderPause/itsCommitPlane.engine.test.ts` (read it; do not edit it). Cover all of:
  - Done: host plane (incl. stored-hash check), host in-place, non-host plane, normal `tickFinish` pause, plus a mismatched-tick case. Note: the non-host case uses `LONG_ID` for the local unit to keep the pause ally-only; check that first if its hash comparison fails.
  - **Host plane commit.** A preview drops the pause, the plane snapshot is restored, `formItsCommitPlanePause` returns true. `onTickComplete` was invoked for that tick with `paused: true` and the same hex as a canonical run that paused on the tick. `runtimeFingerprintRing` has exactly one row for that tick, and `latest()`, `getEntryAt` and `range(t, t)[0]` all report `paused: true`.
  - **Host in-place commit.** The preview stops on the drop tick, preview flags are cleared, `commitDroppedItsPreviewPauseForStopTick` returns true. Same assertions: one ring row for the tick, `paused: true` from every reader, `onTickComplete` re-invoked with `paused: true`.
  - **Non-host.** The same plane commit on an engine with `freezeItsOnLocalPlayerParallelPause = true` and an ally-only pause (waiters owned by another player, so the preview drops it). After `formItsCommitPlanePause`, `latest()` for the tick is `paused: true` with the canonical hex.
  - **Normal pause.** A canonical run that pauses inside `tickFinish` invokes `onTickComplete` once for the pause tick, with `paused: true`, and the ring has one row for it.
  - **Stored hash.** In the host plane case, the re-emitted hex equals the hex the ring stored for the tick before the pause formed.

Verify: `npx vitest run app/js/games/minion_battles/game/Fingerprint.test.ts app/js/games/minion_battles/game/orderPause/formedPauseFingerprint.test.ts`

## Step 3: Treat the matching order-batch pause mismatch as synced

Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/game/battlenet/SyncReconciler.ts`, `app/js/games/minion_battles/game/battlenet/HeartbeatTerminalReconciler.ts`, `app/js/games/minion_battles/game/battlenet/HeartbeatTerminalReconciler.test.ts`

- [x] Add `SyncReconciler.nonHostPauseFlagMismatchBenignForFormedPlane(engineTick, hb, local)` returning true only for the safe shape in **Decisions**. Return false for a host, agreeing flags, the opposite pause direction, a hash or tick mismatch, a missing or different `orderBatchAtTick`, a local batch other than `engineTick + 1`, and when `isPausedForOrderSync()` is false. Comment that this is the lobby 0540F9 plane-commit case: the sim hash matches and the heartbeat order batch is this pause; the stored `paused` bit was written before the pause was formed.
  - Done: added in `SyncReconciler.ts`; true only for the full safe shape; doc comment cites lobby 0540F9. Host benign check and `isFingerprintAlignedWithHeartbeat` untouched.
- [x] In `HeartbeatTerminalReconciler.reconcileFingerprintsEqualHostTick`, in the non-host branch that currently calls `requestResync('pause-flag-equal-tick-mismatch')`, call the new method first. When it returns true, record the sync the way the non-host full-match branch does: `resetNonHostAheadStreak()`, `notePreviouslySyncedAnchorTick(hb.hostTick)`, clear `lastHostMismatchKey`, `setStatus('synced')`, return. Do not copy the host benign branch, which does neither and would leave the anchor stall timer and the ahead streak on stale values. Leave every other resync reason on its current path.
  - Done: checked before the log and `requestResync`; on true it resets the ahead streak, notes the anchor tick, clears `lastHostMismatchKey`, sets `synced`.
- [x] Extend `HeartbeatTerminalReconciler.test.ts` with a `describe` block for the formed-plane pause (read the file first and reuse its stub context; do not edit `BattleNet.test.ts`). The safe shape (tick 1708, matching fp, local paused, `hostPaused` false, local batch 1709, `orderBatchAtTick` 1709, paused for order sync) does not call `requestResync`, sets `synced`, and calls `notePreviouslySyncedAnchorTick(1708)` (same expectation as the existing "non-host: full match sets synced and records anchor tick" case). These still call `requestResync('pause-flag-equal-tick-mismatch')`: `orderBatchAtTick` null, `orderBatchAtTick` a different tick, local batch not `engineTick + 1`, not paused for order sync, and local running while `hostPaused` is true. A different `fp` still requests the hash-mismatch resync, not the benign path.
  - Done: 7 cases (safe shape synced + anchor 1708; five `pause-flag-equal-tick-mismatch` cases; different fp takes `hash-mismatch` with no anchor). Reused the existing stub context.

Verify: `npx vitest run app/js/games/minion_battles/game/battlenet/HeartbeatTerminalReconciler.test.ts`

## Step 4: Verification

Depends on: Step 1, Step 2, Step 3
Model: sonnet
Files: none unless a failure is in a step's files (fix it there)

- [x] Run `php backend/tests/FingerprintPauseCorrectionTest.php`, then `npx vitest run app/js/games/minion_battles/game/Fingerprint.test.ts app/js/games/minion_battles/game/orderPause/formedPauseFingerprint.test.ts app/js/games/minion_battles/game/battlenet/HeartbeatTerminalReconciler.test.ts app/js/games/minion_battles/game/orderPause/itsCommitPlane.engine.test.ts app/js/games/minion_battles/game/battlenet/SyncReconciler.test.ts`. Then `npm run lint:changed` and `npx tsc --noEmit`. Fix failures in the owning step's files. Do not run `npm run test:all` or `npm run test:sim`.
  - Done: PHP test passes; Vitest list 5 files / 90 tests pass; `lint:changed` and `tsc --noEmit` pass. One fix in `formedPauseFingerprint.test.ts` (host plane case): it asserted the restored plane-tick row was `paused: false` before formation, but the restored engine carries the `waitingForOrders` that `fromJSON` infers from idle player units, so `pausedRestore` is `true`. The pre-formation check now asserts one row only; all post-formation assertions are unchanged. The in-place case still covers the false→true amend.

Verify: the commands above.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 2, 3 | Disjoint files. Server rule (PHP), ring amend + `markCompletedTickPaused` + late-form re-emit (engine), non-host reconciler (battlenet). Step 2 adds a public `GameEngine` method, so it runs `npx tsc --noEmit`. |
| 2 | Step 4 | Runs the Step 1–3 tests once. |

## Out of scope

- Recovery's 600-tick lookback treating an evicted ring slot as a hash break, and the reload that follows. These fixes stop the `pause-flag-equal-tick-mismatch` resync, so that path is not entered for this case.
- Rewriting `fingerprints.jsonl` in place. Corrections are appended; readers upgrade.
- Changing `hostPauseFlagMismatchBenignForParallelBatch` or `isFingerprintAlignedWithHeartbeat`.
- Repairing existing lobbies (0540F9 included). New lobbies only.
- Not sending the stale row at all. `promotePreviewAtPlaneFor` (and `promotePreviewFor` on the in-place path) still flushes the preview's `paused: false` row for the plane tick; Steps 1 and 3 absorb it. Skipping that row and letting the formed pause send it would mean this bug never writes a running row, but the in-place path would need the flush reordered around `commitDroppedItsPreviewPauseForStopTick`. Steps 1 and 3 would then no longer be needed for this bug; keep them as the safety net for any other path that records a tick before its pause forms. A possible later cleanup.
