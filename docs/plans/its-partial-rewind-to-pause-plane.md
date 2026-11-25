# ITS commit: rewind to the first skipped pause plane, not the mark (host and non-host)

**Completed 2026-11-25 (automated steps), nothing committed.** An ITS commit now picks one of three modes through `getCommitMode`:
- `in_place`: keep the preview;
- `plane`: rewind only to the first pause the preview skipped, and form it there exactly as a canonical run would;
- `rollback`: rewind to the mark, only for an assumed wait at the mark, a missing-pick drop first, or a held row at another tick.

The non-host "playahead past mark ⇒ rollback" rule is removed. The two likely 5E0F6B causes are fixed: skip/freeze decisions use the waiters after the natural-completion merge, and the earliest skipped pause becomes the commit plane.

Results: the 9 listed test files pass (332 passed, 2 skipped), including 8 new end-to-end plane-commit tests and kept-path equivalence for PunchNEW, Double Punch and Digging Claws. Lint and tsc are clean. `npm run test:sim` has 3 failing loadout scenarios that fail the same way on a clean HEAD.

**Follow-ups done the same day:**
- **Freeze is no longer uncertainty.** `sessionEngineBinding.ts` notes another player only on a *drop*. A non-host freeze at a real pause that includes another player now commits `in_place`, and `itsCommitInPlace` keeps that pause open and paused (re-emitting it, like an Entombed / Combo decision) instead of setting `isPaused = false`.
- **Combo window.** `shouldForceItsCommitAtComboWindow` now also forces when a commit plane exists or the plane is unavailable. Before, a local-only skipped pause left the flag unset, so a combo would try to chain in place on a timeline the commit then rewinds.
  - A combo after a skipped *other-player* pause still commits throw 1 first. That is correct: the real timeline gives the other player their turn at the plane before the combo window, and that commit is now a short rewind.
- Tests: the 5E0F6B end-to-end case now expects `in_place` with the frozen pause kept; the plane and in-place cases assert the combo-window check. 11 ITS / sync test files: 363 passed, 2 skipped. Lint and tsc are clean.

Still open: the manual two-player browser check (Step 9).

## Context

In multiplayer, an ITS (Interactive Targeting Session) preview plays ahead locally. When the playahead reaches a parallel order pause that includes another player (for example, their cast ends partway through mine), the preview **drops** that pause and keeps going, as if the other player passed. `sessionEngineBinding.ts` then calls `noteMultiplayerUncertaintyDuringPreview()`, which sets `assumedRemoteWaitDuringPreview`. That rules out an in-place commit, so `itsCommitImpl` restores the **mark** (the start of the turn), submits the finalized order, and the engine replays the whole turn until it reaches the other player's pause again.

That replay is wasted. Between the mark and the first dropped pause, nothing can differ from the preview:

- other players' orders only enter at pause planes, and the first one they get is the dropped pause;
- the local player's picks are the same picks, in the same order, that the finalized order carries.

So the commit only needs to rewind to that pause plane (the **commit plane**), form the pause there exactly as a canonical run would, and hand the turn on.

On top of that, a non-host whose preview has played past the mark always rewinds today, even with no other player involved. That rule (`wouldCommitInPlace`, lobby 5E0F6B) is removed by this plan. **Goal: fewer rollbacks, on host and non-host.**

### Why the non-host rule existed, and the likely cause of the 5E0F6B drift

From `docs/plans/kept-playahead-desync-fixes.md`: a non-host committed in place at batch 508 and kept its preview timeline. The host then paused at batch 580 waiting for `[unit_1, unit_2]`; the non-host never formed a pause at 580 and next paused at 602. Fingerprints agreed at the host tick, so this was a *structural* difference in pause formation, not drifted unit state. The later equivalence harness (`previewCanonEquivalence.test.ts`) found no divergence, but it only ran the rollback path and stopped at the first pause. The lobby log is no longer on disk, so this could not be confirmed. A short code read found two holes that match "a pause the preview never formed":

1. **The drop decision uses the waiters before the merge.** `scheduleParallelPauseAfterUnitTick` decides drop vs freeze from the raw `collectParallelWaiters()` list. The natural-completion merge (extra idle player units joining the pause, plus co-op cancels) only happens later, in `commitDeferredOrderPauseAfterCompletedTick`. On a non-host, a pause that starts as `[host's unit]` is treated as ally-only and dropped. Canonically it would grow to `[host's unit, my unit]`. That is exactly the 580 shape.
2. **A pause dropped before the stop tick is lost on an in-place commit.** `commitDroppedItsPreviewPauseForStopTick` re-forms a dropped pause only when it happened on the tick the preview stopped (`stop_tick_mismatch` otherwise). A pause dropped earlier, for example one with only local waiters, which does not set the uncertainty flag, is never formed on the kept timeline. The canonical run forms it.

Both holes are closed by this plan's design: the waiters are resolved after the merge when a pause is dropped, and the **earliest** dropped pause becomes the commit plane, so a kept timeline never runs past a pause that a canonical run would form. The existing divergence logging and resync in `BattleNet` (soft-align, structural-divergence error) stay as the safety net.

### Existing parts this builds on

- **Forming a dropped pause as canon would:** `OrderPauseController.commitDroppedItsPreviewPauseForStopTick` already rebuilds a dropped pause from its saved `waiters` and `naturalCompletionUnitIds` by setting `deferredOrderPause` and calling `commitDeferredOrderPauseAfterCompletedTick`. That call runs the co-op cancels, merges the extra waiters, mints `planeId`, and fires `onWaitingForOrders` and `onCheckpoint`.
- **Drop sites:** `scheduleParallelPauseAfterUnitTick` (host / solo, and non-host when the local player is not a waiter) and `commitDeferredOrderPauseAfterCompletedTick` (non-host ally-only, and missing-pick). Both call `engine.onItsParallelPauseDecision('drop', …)`. The same idle waiters are usually dropped again on every following tick, so anything done per drop must be cheap.
- **Persisting without re-applying:** in-place commit calls `session.persistInPlaceCommittedTargetingOrder(realOrder, atTick, commitToken)` (host merge; non-host submit with `skipLocalApply`), then `promotePreview`. Promotion flushes buffered fingerprints, the latest checkpoint and resolved batches (`promotePreviewFor`, `sessionOrders.ts`).
- **Non-host ahead of host:** a non-host sitting at a pause plane past the host's batch is the normal `waiting_for_host` / staged-order state from `kept-playahead-desync-fixes.md`. Host orders for that batch are staged until the host catches up.
- **Injecting a pick into the running cast:** `InteractiveTargetingSession.resolveTarget` writes `active.targets` and `active.targetsByLabel[label]`; `resolveMovement` writes `active.movementByLabel`.

### Decisions

- **Three commit modes, one predicate.** Replace the boolean `wouldCommitInPlace` with `getCommitMode(session): ItsCommitMode` (`'in_place' | 'plane' | 'rollback'`). Keep `wouldCommitInPlace` as `getCommitMode(...) === 'in_place'`, so the existing callers (Continue label, auto-commit, combo window) keep their behaviour.
- **Remove the non-host "playahead past mark ⇒ rollback" rule** from in-place, and do not add it to `plane`. Host and non-host follow the same rules.
- **Resolve the waiters after the merge when a pause is dropped.** The non-host freeze decision and the uncertainty check both use the merged waiter list and the owners a co-op cancel would hit, computed without changing anything. The formed pause itself still goes through the mutating path.
- **The commit plane is the earliest dropped pause of any kind, except missing-pick.** It is captured once, at the end of that tick, where `commitDeferredOrderPauseAfterCompletedTick` would have formed it (after `TICK_END`, never mid-tick). The snapshot is taken lazily, only when the session still has no plane, so repeated drops of the same idle waiters cost nothing.
  - Missing-pick drops change the cast before the drop, so no clean snapshot exists. If one comes first, the preview is marked "no plane available" and rolls back to the mark (as today).
  - An assumed wait at `begin` / Replay still forces a rollback to the mark: the other player's real order belongs at the mark.
- **Mode rules:**
  - `rollback`: assumed wait at begin/Replay, plane marked unavailable (missing-pick first), a held remote row at a tick other than the plane's batch tick (`plane.gameTick + 1`), or no persistence path (`isInPlaceCommitPersistenceAvailable()`).
  - `plane`: a plane was captured and the preview has played past its tick.
  - `in_place`: no plane, or the plane is on the stop tick (the existing `commitDroppedItsPreviewPauseForStopTick` path covers it).
- **The snapshot gets the finalized order before the restore.** In a clone of the plane snapshot, replace the caster's preview order row (`orders`, at the mark batch tick, for that `unitId`) with the finalized order. Then patch the caster's preview cast (`targets`, `targetsByLabel`, `movementByLabel`) with every collected pick, including picks made after the plane. The injection code in `resolveTarget` / `resolveMovement` moves into one helper used by both, so the two paths cannot drift apart.
- **Order persistence is the in-place path.** Persist the finalized order at the mark batch tick without applying it again locally, then promote at the plane. On promotion, flush only the fingerprints at or before the plane tick and the resolved batches (host), and drop the buffered checkpoint: forming the pause at the plane fires `onCheckpoint` with the right state.
- **UI:** a plane commit still rewinds (a shorter one), so Continue keeps the "Continue ⏪" label and `AUTO_END_TURN` still does not auto-commit it. The rewind overlay's zero-frame check compares against the plane tick. No new controls.
- **Victory / defeat:** if the plane snapshot is terminal, call `reemitSuppressedTerminalOutcome` after the restore (same as in-place).

### Contracts (exact names every step codes against)

Step 1 creates the types and session state; the other names are created by the step in brackets. Workers run in parallel and never see each other's code before it lands, so use these names and signatures exactly.

```ts
// game/interaction/itsCommitPlane.ts (Step 1)
export interface ItsCommitPlane {
    gameTick: number;                       // tick whose end the pause would have formed at
    snapshot: SerializedGameState;          // engine.toJSON() at the end of that tick
    waiters: OrderWaiter[];                 // dropped waiters, before the merge
    naturalCompletionUnitIds: string[];
}
export type ItsCommitMode = 'in_place' | 'plane' | 'rollback';
export interface MergedPauseWaiters {
    waiters: OrderWaiter[];                 // final list after the natural-completion merge
    coopCancelOwnerIds: string[];           // owners a co-op cancel would hit
}
export interface ItsCommitPlaneCandidate {
    gameTick: number;
    waiters: OrderWaiter[];
    naturalCompletionUnitIds: string[];
    takeSnapshot: () => SerializedGameState; // call only if the plane is wanted
}

// InteractiveTargetingSession (Step 1)
commitPlane: ItsCommitPlane | null;
commitPlaneUnavailable: boolean;
offerCommitPlane(candidate: ItsCommitPlaneCandidate): boolean; // keeps the first; no-op when inactive, unavailable or already set
markCommitPlaneUnavailable(): void;                            // no-op once a plane exists

// OrderPauseController / GameEngine (Step 2)
OrderPauseController.resolveMergedPauseWaiters(waiters: OrderWaiter[], naturalCompletionUnitIds: readonly string[]): MergedPauseWaiters;
GameEngine.setOnItsCommitPlaneCandidate(cb: ((c: ItsCommitPlaneCandidate) => void) | null): void;
GameEngine.formItsCommitPlanePause(plane: ItsCommitPlane): boolean;
// onItsParallelPauseDecision's `info` argument gains: mergedWaiters: OrderWaiter[]; coopCancelOwnerIds: string[]

// game/interaction/itsOrderBuilders.ts (Step 3)
applyCollectedPickToCast(active: ActiveAbility, label: string, target: ResolvedTarget, positionalTargets: readonly ResolvedTarget[]): void;
applyCollectedMovementToCast(active: ActiveAbility, label: string, payload: MovementReInput): void;
finalizePlaneSnapshot(snapshot: SerializedGameState, args: {
    unitId: string; abilityId: string; markAtTick: number; realOrder: BattleOrder;
    collected: Record<string, ResolvedTarget>; movementByLabel?: Record<string, MovementReInput>;
    positionalTargets?: readonly ResolvedTarget[];
}): SerializedGameState; // returns a patched clone

// BattleSession (Step 4)
promotePreviewAtPlane(runId: number, plane: ItsCommitPlane): boolean; // via promotePreviewAtPlaneFor in sessionOrders.ts

// InteractiveTargetingSession (Step 5)
getCommitMode(session: BattleSession): ItsCommitMode;
```

## Agent Instructions

This plan is run by `/jp-implement-plan`. The invoking agent is the **orchestrator only**: it runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`), owns this plan file (it checks items off from the workers' reports), checks each wave with `npm run lint:changed` and `npx tsc --noEmit`, and reports completion to the user. Each worker implements exactly one step, edits only its step's `Files`, **does not edit this plan file**, reports a one-line summary per item, and **stops without spawning agents**. Follow `.claude/skills/jp-implement-plan/SKILL.md`.

Relevant project material:
- `app/js/games/minion_battles/AGENTS.md`, especially "Build the engine, not the feature".
- `app/js/games/minion_battles/game/interaction/AGENTS.md` and `docs/interactive-sequential-targeting.md` (ITS lifecycle, commit modes, rewind overlay).
- `docs/plans/kept-playahead-desync-fixes.md` (5E0F6B history, non-host staging, divergence logs).
- `game-engine` skill (tick loop, `toJSON` / `fromJSON`).
- `game-sync-data-flow` skill (order persistence, checkpoints; never bypass `BattleNet`).
- `scoped-testing` skill.

Rules:
- **Code against the Contracts section.** Use those names and signatures exactly. If a contract turns out to be wrong, report it as a question instead of inventing a different name.
- **Verification cadence: tests run once, at the end.** Per step, write the step's test file but **do not run Vitest**. Run ESLint on your own files, plus `npx tsc --noEmit` when the step crosses interface boundaries; judge only errors in your files, since other workers may be mid-edit. The final step runs every listed test file once. Never run `npm run test:all`.
- **Tests go in each step's own new test file.** Don't add to `game/interactiveTargeting.test.ts` (over 4,000 lines) except in Step 6, which owns it. Where a step needs an ITS session harness, build it in its own test file by following the setup in `interactiveTargeting.test.ts`; Step 7 owns the shared helper `game/interaction/itsTestHarness.ts`.
- Don't touch unrelated uncommitted files. Keep each file's existing CRLF or LF line endings.
- Tests use Vitest, never Jest.

## AbilityTest coverage

None new. The headless AbilityTest runner calls `orderMgr` directly and never runs an ITS preview, so it cannot exercise this. Coverage comes from ITS session tests that compare each commit mode with a canonical run of the same order (Steps 6 and 7). The final step runs `npm run test:sim` once as a regression check, since Step 2 touches `OrderPauseController`.

## Steps

### Step 1: Contracts: types and session plane state
Depends on: none
Model: sonnet
Files: `game/interaction/itsCommitPlane.ts` (new), `game/interaction/InteractiveTargetingSession.ts`, `game/interaction/itsBegin.ts`

- [x] Create `itsCommitPlane.ts` with `ItsCommitPlane`, `ItsCommitMode`, `MergedPauseWaiters` and `ItsCommitPlaneCandidate`, exactly as in Contracts.
  - Done: new file exports the four types as specified, importing `OrderWaiter` / `SerializedGameState` from `../types`.
- [x] On `InteractiveTargetingSession`, add `commitPlane`, `commitPlaneUnavailable`, `offerCommitPlane(candidate)` and `markCommitPlaneUnavailable()`. `offerCommitPlane` calls `candidate.takeSnapshot()` only when it will keep the plane.
  - Done: first plane kept; no-op when inactive, unavailable or already set; `markCommitPlaneUnavailable` no-ops when inactive or a plane exists.
- [x] Clear both fields in `_clearActive`, and at `begin` and Replay (`itsBegin` / `itsReplay` in `itsBegin.ts`). Add `commitPlaneTick` and `commitPlaneUnavailable` to `getDiagState()`.
  - Done: cleared in `_clearActive`, `itsBegin`, `itsBeginResume` (also present in that file) and `itsReplay`; both added to diag state.
- [x] `npx tsc --noEmit`.
  - Done: clean.
- Verify: none (types and plain state; covered by Steps 2 and 7).

### Step 2: Engine: merged waiters, plane candidates, forming a saved pause
Depends on: Step 1
Model: opus (pause formation is determinism- and sync-sensitive; the merge must match `commitDeferredOrderPauseAfterCompletedTick` exactly)
Files: `game/orderPause/OrderPauseController.ts`, `game/GameEngine.ts`, `game/sessionEngineBinding.ts`, `game/orderPause/itsCommitPlane.engine.test.ts` (new)

- [x] Extract `resolveMergedPauseWaiters(waiters, naturalCompletionUnitIds)` from `commitDeferredOrderPauseAfterCompletedTick`: the merged, sorted waiter list and the co-op cancel owners, computed without cancelling anything. `commitDeferredOrderPauseAfterCompletedTick` keeps its mutating behaviour but takes its merged list from the helper, so there is one source of truth.
  - Done: shared planning helpers (`naturalMergeTriggerTeamIds`, `planCoopCancelForUnit`, `collectMergedWaiters`); the real path applies cancels via `applyCoopCancel`, unchanged behaviour. Prediction temporarily removes would-be-cancelled casts / Wait, then restores, firing no events; on-cancel side effects are not simulated.
- [x] Non-host freeze decision, in both `scheduleParallelPauseAfterUnitTick` and `commitDeferredOrderPauseAfterCompletedTick`: freeze when the **merged** waiters include the local player.
  - Done: both sites use the merged list; the merge only does work on a tick with a natural completion.
- [x] Pass `mergedWaiters` and `coopCancelOwnerIds` in `onItsParallelPauseDecision`'s `info`. In `sessionEngineBinding.ts`, a drop is uncertain when either list has a non-local owner; a missing-pick drop calls `interactiveTargeting.markCommitPlaneUnavailable()`.
  - Done: `info` is now required, typed `ItsParallelPauseDecisionInfo` (exported from `OrderPauseController.ts`); lobby log gains `mergedWaiterUnitIds` / `coopCancelOwnerIds`. Orchestrator fixed the resulting TS2322 in `game/units/missingPickPause.test.ts` (`info?: { missingPick?: true }`).
- [x] Plane candidates: both non-missing-pick drop sites record the dropped waiters and natural-completion ids for the tick (the scheduling site already does in `droppedItsPreviewPause`; make the `commitDeferred…` ally-only drop do the same). At the tick tail, where `commitDeferredOrderPauseAfterCompletedTick` returned false and a drop was recorded this tick, call the `setOnItsCommitPlaneCandidate` callback with `takeSnapshot: () => engine.toJSON()`. The binding forwards it to `interactiveTargeting.offerCommitPlane`.
  - Done: `recordDroppedItsPreviewPause` (same-tick drops join); `offerItsCommitPlaneCandidateAfterTick()` in `tickFinish`; `takeSnapshot` is `engine.takeItsCommitPlaneSnapshot()` = `toJSON()` plus `checkpointRuntimeFingerprintHex`, like the mark.
  - Side effect (intended): non-host ally-only drops are now recorded, so the in-place stop-tick path can form them too. A missing-pick drop on the same tick as another drop leaves no plane (conservative).
- [x] Extract the part of `commitDroppedItsPreviewPauseForStopTick` that sets `deferredOrderPause` and calls `commitDeferredOrderPauseAfterCompletedTick` into a private `formSavedParallelPause({ waiters, naturalCompletionUnitIds })`, used by the existing method with no behaviour change. Expose `GameEngine.formItsCommitPlanePause(plane)`: requires `isSequentialTargetingPreview === false` and no `waitingForOrders` / `deferredOrderPause`, runs `runVictoryChecks()`, then forms the pause. Returns whether a pause formed.
  - Done: declines while previewing, off `plane.gameTick`, or with a real pause open or deferred.
  - **Note for Step 4:** `fromJSON` infers a pause from idle player units when a snapshot has no `waitingForOrders`, and plane snapshots never have one. So after `restoreFromInMemorySnapshot(plane.snapshot)` the engine holds an inferred pause (no `planeId`, no co-op cancels). `formItsCommitPlanePause` discards it when `plane.snapshot.waitingForOrders == null` and forms the real one. `finalizeEngine` emits `pause_state` / `waiting_for_orders` for the inferred pause first; the real pause re-fires `onWaitingForOrders` / `onCheckpoint`, so the last event is correct.
- [x] Tests in `itsCommitPlane.engine.test.ts`, at engine level:
  - Done (not run): 5E0F6B freeze with both units and `teamworkCancelledOwnerIds`; host drop reports merged waiters and cancels nothing; candidate fires on the first drop tick and skips the snapshot when declined; restored-from-candidate pause matches a never-previewed run (`atTick`, waiters, `teamworkCancelledOwnerIds`, `planeId`, runtime fingerprint); `formItsCommitPlanePause` declines while previewing and off the plane tick.
  - the 5E0F6B shape: a non-host preview where the other player's unit completes naturally and the merge adds a local idle unit freezes instead of dropping;
  - the candidate fires at the end of the first drop tick with the pre-merge waiters, and `takeSnapshot` is not called when the callback declines;
  - `formItsCommitPlanePause` on an engine restored from a candidate snapshot forms the same `waitingForOrders` (`atTick`, waiters, `teamworkCancelledOwnerIds`) as an engine that never previewed.
- [x] `npx tsc --noEmit`.
  - Done: clean after the orchestrator's one-line test fix; wave 2 `lint:changed` clean.
- Verify: `app/js/games/minion_battles/game/orderPause/itsCommitPlane.engine.test.ts`.

### Step 3: Finalize the plane snapshot with the committed order
Depends on: Step 1
Model: sonnet
Files: `game/interaction/itsOrderBuilders.ts`, `game/interaction/InteractiveTargetingSession.ts`, `game/interaction/finalizePlaneSnapshot.test.ts` (new)

- [x] Move the cast-injection code from `resolveTarget` and `resolveMovement` into `applyCollectedPickToCast` and `applyCollectedMovementToCast` in `itsOrderBuilders.ts`, and call them from both methods. No behaviour change.
  - Done: both helpers in `itsOrderBuilders.ts`, called from `resolveTarget` / `resolveMovement`; also re-exported from `InteractiveTargetingSession.ts` along with `finalizePlaneSnapshot`.
- [x] Add `finalizePlaneSnapshot` per Contracts. It works on a `structuredClone`, replaces the caster's order row at `markAtTick` in `snapshot.orders` with `realOrder`, and, when the caster in the snapshot still runs the preview cast, applies every collected pick and movement through the helpers. It returns the patched clone.
  - Done, with an orchestrator correction: `targetsByLabel` is not serialized, and a restored cast reads picks from positional `targets`. So the patch fills only *empty* positional slots from `realOrder.targets[i]`, never overwrites a slot (earlier picks may be downgraded to a frozen pixel), writes no `targetsByLabel`, and applies `movementByLabel`. `collected` / `positionalTargets` args are now unused but kept per the contract.
  - Note for Step 5: if no order row matches `markAtTick` + `unitId` in the plane snapshot, `orders` is left alone (the cast patch still carries the picks). Check whether the preview row is still there at the plane.
- [x] Tests in `finalizePlaneSnapshot.test.ts`: the order row is replaced; a pick missing from the snapshot's cast is added; picks and movement already there are unchanged; the input snapshot is not mutated; a caster whose cast already ended is left alone.
  - Done (not run): order row replaced; later pick lands in positional `targets`; existing downgraded slot kept and no `targetsByLabel` key; movement kept / added after the plane; input not mutated; ended cast left alone.
- Verify: `app/js/games/minion_battles/game/interaction/finalizePlaneSnapshot.test.ts`.

### Step 4: Promote the preview at the plane
Depends on: Step 2
Model: sonnet
Files: `game/sessionOrders.ts`, `game/BattleSession.ts`

- [x] Add `promotePreviewAtPlaneFor(session, runId, plane)` in `sessionOrders.ts`, next to `promotePreviewFor`, and the `BattleSession.promotePreviewAtPlane` wrapper. In order:
  1. stale `runId` check (same as `promotePreviewFor`);
  2. `restoreFromInMemorySnapshot(plane.snapshot)`;
  3. set the timeline canonical, clear `previewEmissionBuffer`, clear `isSequentialTargetingPreview` and `sequentialTargetingPreviewCast`, `rebindEngineCallbacks()`;
  4. host only: flush buffered fingerprints with `tick <= plane.gameTick` and the resolved batches; drop the buffered checkpoint;
  5. `engine.formItsCommitPlanePause(plane)`, and return its result.
  - Done: `promotePreviewAtPlaneFor` next to `promotePreviewFor`, wrapped by `BattleSession.promotePreviewAtPlane`; steps 1-5 in that order. A stale runId logs `diag: promotePreviewAtPlane stale ...` and returns false. The host flush runs in the same try/catch as `promotePreviewFor`.
  - Notes for Step 5: the return value doesn't tell a stale runId apart from "no pause formed" (check `session.timeline.kind` if needed). Apply held rows only after this returns, since the real pause replaces the inferred one inside it. Pass the patched plane from `finalizePlaneSnapshot`, keeping `gameTick` / `waiters` / `naturalCompletionUnitIds` unchanged.
- [x] `npx tsc --noEmit`.
  - Done: clean.
- Verify: covered by Step 7's tests.

### Step 5: Commit modes and removing the non-host rule
Depends on: Steps 1, 3, 4
Model: opus (commit ordering across restore, persistence and the rewind overlay; the fallback paths must stay correct)
Files: `game/interaction/InteractiveTargetingSession.ts`, `game/interaction/itsCommit.ts`, `game/interaction/itsLobbyLog.ts`

- [x] Add `getCommitMode(session)` per Decisions and make `wouldCommitInPlace` a wrapper. Delete the non-host `engine.gameTick > markTick` rollback rule and its comment.
  - Done: rollback on no mark / batch / persistence path, assumed wait at the mark, plane unavailable, or a held row off the plane batch tick; `plane` when past the plane tick (or held rows at its batch); `in_place` on the stop tick; with no plane, rollback if another player's pause was dropped, else `in_place`. Non-host rule deleted.
  - Added `_playaheadUncertaintyRunId` (set by `noteMultiplayerUncertaintyDuringPreview`, cleared in `_clearActive`) to tell a playahead drop from an assumed wait at the mark. An assumed wait counts when `assumedWaitUnitIds.size > 0` or the flag is untagged (covers Replay).
  - Departures: a stop-tick plane with held rows at its batch commits as `plane` (zero-frame restore); "other player's pause dropped but no plane" stays rollback.
- [x] In `itsCommitImpl`, add the `plane` branch after the refresh, in this order:
  1. capture the inputs and build `realOrder`;
  2. `finalizePlaneSnapshot` into a patched plane;
  3. emit the rewind overlay (`turn_committed`; skip it when the plane tick equals the current tick);
  4. persist with `persistInPlaceCommittedTargetingOrder(realOrder, atTick, commitToken)`;
  5. await the overlay;
  6. `session.promotePreviewAtPlane(runId, patchedPlane)`;
  7. apply the held rows at the plane batch tick;
  8. `reemitSuppressedTerminalOutcome`, `clearNonconfirmedOrder`, `_clearActive`.

  Re-check `getCommitMode` after the refresh, as the in-place branch does, and fall back to rollback if it changed. The `rollbackCertain` shortcut uses `getCommitMode(...) === 'rollback'`.
  - Done: new `itsCommitAtPlane` in `itsCommit.ts` follows this order; any mode change after the refresh falls back to rollback.
  - Persist failure: waits for the overlay, restores the preview engine's `isPaused`, puts held rows back, emits `emitOrderSubmitFailed`, and leaves the preview active (same as in-place).
  - If `promotePreviewAtPlane` returns false, the commit logs `formed: false`, applies held rows and clears; `BattleNet` resync is the safety net.
  - Held rows that arrive during the overlay are applied when `atTick >= plane.gameTick + 1`. Earlier rows are left unmarked so the next poll delivers them again, and logged as `skippedRowTicks`.
- [x] Logging: `logItsPreviewEnded(..., 'submitted', 'plane', { commitMode: 'plane', planeTick, markTick })`, plus a `diag: ITS plane commit` lobby line with the formed pause's `atTick`, its waiters and `isHost`. Widen the `commitMode` type in `itsLobbyLog.ts`.
  - Done: diag line carries `formed`, `isHost`, plane / mark / batch ticks and the formed pause; `ItsEndDetail` gains `'plane'`, `extra.commitMode` typed `ItsCommitMode`.
- [x] `npx tsc --noEmit`.
  - Done: clean.
  - Follow-up, not done: `shouldForceItsCommitAtComboWindow` still reads the raw uncertainty flag, so a combo window after a dropped other-player pause still forces a throw-1 commit.
- Verify: covered by Steps 6 and 7.

### Step 6: Update the tests that pin the old non-host rule
Depends on: Step 5
Model: sonnet
Files: `game/interactiveTargeting.test.ts`, `game/interaction/previewCanonEquivalence.test.ts`

- [x] In `interactiveTargeting.test.ts`, update "non-host in-place commit (Fix C + Fix B)" so the past-mark cases expect `in_place` (no dropped pause) or `plane` (a dropped other-player pause) instead of rollback. Keep the assumed-wait cases as rollback.
  - Done: the past-mark test now expects `in_place`, plus `plane` with a commit plane and a tagged playahead flag, and `rollback` when the plane is unavailable; the EC110E test expects `in_place`; assumed-wait cases still roll back.
- [x] In `previewCanonEquivalence.test.ts`, refresh the stale rollback-only comments and extend the harness to also run the kept path (in-place / plane) as non-host for PunchNEW, Double Punch and Digging Claws, comparing past the first pause.
  - Done: `runPreviewCanonEquivalence(setup, path)` with `'rollback' | 'kept'`; new `assertEquivalentPastFirstPause` passes every waiter and compares at the next pause too; the stub `submitOrder` now honours `skipLocalApply` like `BattleNet`. The solo fixture has no dropped pause, so the kept path exercises `in_place` only; `plane` is covered by Step 7.
- Verify: `app/js/games/minion_battles/game/interactiveTargeting.test.ts`, `app/js/games/minion_battles/game/interaction/previewCanonEquivalence.test.ts`.

### Step 7: End-to-end plane-commit tests
Depends on: Step 5
Model: sonnet
Files: `game/interaction/itsTestHarness.ts` (new), `game/interaction/itsPlaneCommit.test.ts` (new)

- [x] Build `itsTestHarness.ts`: a two-player `BattleSession` setup (host or non-host) paused at a batch, following the setup in `interactiveTargeting.test.ts` without editing that file, plus a `runCanonical(mark, order)` helper that restores the mark, applies the order and runs to the first pause.
  - Done: `mountItsHarness({ isHost, extraLocalUnit? })` on `dark_awakening`, with a full stub net adapter (records persisted / submitted orders in `h.persisted`; `h.applyOnSubmit` mimics `BattleNet`'s local apply), plus `runCanonical`, `summarizeEngine`, `getItsMark`, `stepUntil` and small test abilities.
- [x] Every "matches canon" assertion below compares with `runCanonical`: same `gameTick`, same `waitingForOrders` (`atTick`, waiters, `teamworkCancelledOwnerIds`), same state fingerprint.
  - Done: `summarizeEngine` compares those plus `getRuntimeFingerprintHex()`.
- [x] **Plane commit, host and non-host:** A previews a two-select ability, B's cast ends partway through, and A's second pick comes *after* the plane. The commit is `plane` and matches canon. Then B submits an order: the engine resumes and finishes A's cast with the later pick.
  - Done: Double Punch vs. a short cast; plane captured with p2 as waiter; matches canon before and after p2 acts; the later pick lands.
- [x] **Merged waiters, end to end (the 5E0F6B shape):** non-host; the other player's unit finishes while the local player has an idle unit the merge adds. The commit ends at a pause with both units and matches canon.
  - Done: the preview freezes at a real `[local, other]` pause with `teamworkCancelledOwnerIds`; the commit matches canon. Mode is `rollback`, because the binding also notes uncertainty on a *freeze* with another player's units (as before this plan). See the follow-up below.
- [x] **Local-only drop before the stop tick:** the commit is `plane`, not `in_place`, and matches canon.
  - Done: second local unit's cast ends between picks; flag stays false; mode `plane`; matches canon.
- [x] **Non-host in place:** playahead past the mark with no dropped pause commits `in_place` and matches canon.
  - Done.
- [x] **Fallbacks to rollback (mark):** assumed wait at `begin`; a missing-pick drop first; a held remote row at another tick. Each asserts `getCommitMode` is `rollback` and the engine ends at the mark batch.
  - Done: all three, each with one persisted submit at the mark batch. The worker ran this one file early: 8/8 pass.
  - Follow-up, not done: a **freeze** at a pause that includes another player still counts as uncertainty, so that commit rewinds to the mark. The pause there is real, so an in-place commit could be safe, but the non-host in-place-at-freeze path (lobby 39E984) has never run. Worth a separate change with its own tests.
- Verify: `app/js/games/minion_battles/game/interaction/itsPlaneCommit.test.ts`.

### Step 8: Docs
Depends on: Step 1
Model: sonnet
Files: `docs/interactive-sequential-targeting.md`, `app/js/games/minion_battles/game/interaction/AGENTS.md`, `docs/plans/kept-playahead-desync-fixes.md`

- [x] In "Commit-time in-place decision", describe the three modes, the commit plane, the merged-waiter rule and the removed non-host rule, from this plan's Decisions. Update the Controls row for Continue: it may rewind only part of the turn.
  - Done: section rewritten (modes, commit plane subsection, mode rules, removed rule, plane commit flow, updated table and invariant); Continue row, held-orders paragraph, flow diagram and key-files row updated.
- [x] Update the "ITS commit" paragraph in `interaction/AGENTS.md` to name `getCommitMode` and plane mode.
  - Done: names `getCommitMode`, the three modes and the `wouldCommitInPlace` wrapper.
- [x] Add a line to the follow-ups in `kept-playahead-desync-fixes.md`: non-host kept playahead is re-enabled by this plan, with the two likely 5E0F6B causes and their fixes.
  - Done: added an Update line; the old equivalence-gate follow-up is marked superseded.
- Verify: none (docs only).

### Step 9: Final verification
Depends on: Steps 1-8
Model: sonnet
Files: any file a failing test points to (fix it in the owning step's files)

- [ ] Run once: `npx vitest run app/js/games/minion_battles/game/orderPause/itsCommitPlane.engine.test.ts app/js/games/minion_battles/game/interaction/finalizePlaneSnapshot.test.ts app/js/games/minion_battles/game/interaction/itsPlaneCommit.test.ts app/js/games/minion_battles/game/interactiveTargeting.test.ts app/js/games/minion_battles/game/interaction/previewCanonEquivalence.test.ts app/js/games/minion_battles/game/BattleSession.submitOrder.test.ts app/js/games/minion_battles/game/interaction/isITSPreviewComplete.test.ts app/js/games/minion_battles/game/battlenet/BattleNet.test.ts app/js/games/minion_battles/game/units/missingPickPause.test.ts`. Fix failures in the files of the step that owns them. Note any failure that also fails on a clean checkout, instead of fixing it.
  - Done: 9 files, 332 passed, 2 skipped. Fixed 4 failures with 3 causes:
    1. `formItsCommitPlanePause` discarded its own formed pause on a second call; it now discards only an inferred pause, one with no `planeId` (`OrderPauseController.ts`).
    2. The `previewCanonEquivalence.test.ts` stub lacked `hasDeferredOrderFor`.
    3. The `interactiveTargeting.test.ts` stub lacked `saveSnapshotOnPause`, which forming the plane pause now calls through `onCheckpoint`.
  - The expected pre-existing failures in `interactiveTargeting.test.ts` / `BattleSession.submitOrder.test.ts` no longer occur: the shared stub already covers `isReactionClaimUndecidedFor`. Orchestrator re-ran the 5 core files: 172 passed, 2 skipped.
- [x] `npm run test:sim` once (regression for the `OrderPauseController` changes).
  - Done: 196 passed, 3 failed. The 3 (`loadout_rocks_no_light_charge_passive`, `loadout_rocks_charged_rock_hits`, `loadout_swapped_weapon_ignores_old_research`) fail the same way on a clean HEAD worktree, so they predate this plan.
  - Incident: removing that temporary worktree followed a `node_modules` junction and deleted part of the main `node_modules`. The worker ran `npm install` and reverted `package-lock.json`; `package.json` and `package-lock.json` are unmodified.
- [x] `npm run lint:changed` and `npx tsc --noEmit`.
  - Done: both clean.
- [ ] Manual browser check (left for the user) (two local players, see the `session-testing` skill; turn on "Log user state to server" in the Debug Console on **both** clients):
  - as the host, preview a multi-select ability that runs past the other player's cast end and press Continue: the rewind is short, the other player gets the turn at their pause, and after they act the host's cast finishes with the later pick;
  - repeat as the non-host;
  - as the non-host, preview with no other player involved: no rewind;
  - afterwards, `storage/lobbies/<CODE>/lobby_log.jsonl` shows no `playahead fingerprint divergence` or `structural divergence` errors.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Step 1 | Contracts: types and session plane state |
| 2 | Steps 2, 3, 8 | Engine (opus), snapshot finalizing, docs; disjoint files |
| 3 | Step 4 | Promotion; needs Step 2's `formItsCommitPlanePause` |
| 4 | Step 5 | Commit modes (opus); needs 3 and 4 |
| 5 | Steps 6, 7 | Old-test updates and new end-to-end tests; disjoint files |
| 6 | Step 9 | Final verification |
