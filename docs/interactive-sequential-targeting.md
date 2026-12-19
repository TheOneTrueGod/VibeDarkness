# Interactive Sequential Targeting

## Overview

Abilities with multiple `SelectTargetDef` entries (e.g. Double Punch) use an **interactive sequential targeting** flow instead of requiring all targets to be selected upfront before any animation plays.

When the player clicks such an ability card, the engine immediately begins a **local preview**: the simulation plays forward on the selecting player's engine only, pausing each time it needs a target. The player sees the windup animation, selects a target, watches the first hit land, sees the second windup, selects again, and so on. Once satisfied, the player either Confirms (submitting the real order) or Resets/Replays to try again.

The feature is gated by `USE_SEQUENTIAL_TARGETING` in `app/js/games/minion_battles/featureFlags.ts`. When `false`, the original upfront `AbilityTargetingTool` flow is used unchanged.

---

## Flow (Double Punch example)

```
Game pauses (waitingForOrders)
  ↓
Player clicks Double Punch card
  → activateAbilityTargeting() detects SelectTargetDefs + flag
  → submitOrder(abilityId, []) → BattleSession.submitPlayerOrder()
  → InteractiveTargetingSession.begin()
      • snapshot engine state → mark
      • null onParallelBatchResolved; queue assumed waits for other waiters
      • queue preview order { targetsByLabel: {} } → tryResumeParallel()
  ↓
Engine plays locally (0–0.2 s windup)
  ↓
Pre-tick lookahead: impending punch1 select interval
  → engine.signalWaitingForTarget("Target 1", ...) one tick before entry
  → engine.isPaused = true
  ↓
UI: pill shows "Paused", targeting cursor appears for "Target 1"
Player clicks an enemy
  → InteractiveTargetingSession.resolveTarget("Target 1", target)
  → active.targetsByLabel["Target 1"] = target
  → engine.waitingForTargetInput = null, engine.isPaused = false
  ↓
punch1 interval enters inline on the resumed tick (same pipeline as committed run)
Engine plays 0.2–0.5 s (punch hits + windup2)
  ↓
Lookahead pauses again for "Target 2"
  ↓
All targets collected → UI: pill shows "Done"
Player commits (auto if seamless, else Continue click)
  → InteractiveTargetingSession.commit()
      • refresh remote orders, then getCommitMode() (in_place | plane | rollback)
      • in-place: keep state → persist (host merge / non-host skipLocalApply) → unpause
      • rollback: rewind overlay → restoreFromInMemorySnapshot(mark) → apply held → submit
```

---

## Melee select: full positional targets (lock-ons + aim pixel)

For abilities with a `SelectTargetDef` that has a **melee lock-on hitbox** (e.g. Swing Bat, Swing Sword, Laser Sword), the sequential and upfront targeting paths submit the same `order.targets` array:

```
[primary lock-on (unit), …additional lock-ons, aim pixel at click position]
```

This is assembled by `buildMeleeSelectOrderTargets` in `abilities/targeting.ts`. The sequential click path (`BattlePhase.handleCanvasClick`) calls this helper and passes the full positional array to `InteractiveTargetingSession.resolveTarget` as the fourth argument, which stores it in `_orderPositionalTargets`. On preview queue and on commit, `_orderPositionalTargets` is used as `order.targets` instead of reconstructing from label map alone.

**Why the trailing aim pixel matters:**

- **Windup lunge** (`setupWindupLungePayload` in `abilities/WindupLunge.ts`): when a trailing `pixel` entry exists in `targets`, the player lunges toward that pixel rather than the primary lock-on unit. This preserves the click position as the swing center even when enemies shift during the windup.
- **Swing bar direction** (`MeleeAttack.onSetup` / `resolveMeleeSlideDirection`): the perpendicular bar is drawn through the click position rather than through the unit's live position.
- **Aim pixel is found by `findMeleeAimPixelInTargets`** (last `pixel` entry in the array), which works correctly when fewer enemies are locked on than the hitbox allows (e.g. 1 enemy in a 3-slot hitbox → `[unit, pixel]` with pixel at index 1).

Abilities that are NOT multi-lock melee (e.g. Double Punch, Light Blast) do not use this pattern; their `SelectTargetDef` produces only `[labelResolved]`.

---

## Select-target lookahead (replaces Pass A / Pass B)

Older designs blocked select intervals **after** entry (Pass A) and fired them one tick late when the target arrived (Pass B). That broke parity with committed runs.

The current mechanism runs **`findImpendingSelectTargetNeed`** at the top of `fixedUpdate` *before* `gameTime` advances. When an unresolved `SelectTargetDef` interval would enter on the next tick, the engine pauses via `signalWaitingForTarget` and sets `waitingForTargetInput`. While that signal is set, `fixedUpdate` returns early — the sim is frozen until the player picks.

After `resolveTarget` injects the label into `active.targetsByLabel` and unpauses, the interval enters through the normal `entered` path in `unitAbilityTick.ts` on the **same tick** as a prefilled committed order. If a select interval ever enters during preview without a resolved label, `unitAbilityTick` logs `console.error` and skips firing (parity is already broken).

### Select gate (same-tick effects before the pause)

Before the gate, a pause taken before a tick withheld every effect that tick scheduled at the select's start. Intervals ending exactly at the start, and their `isLastTick` hooks, were skipped until after the player picked.

The rule is:

- When a cast's tick window `(prev, next]` contains the start `s` of an interactive select (`start > 0`), `findSelectGateSplit` (`game/interaction/selectTargetLookahead.ts`) cuts that cast's processing at `s`. Effects scheduled at or before `s` run on that tick.
- The cast stores `processedElapsed = s` and `pendingSelectGate = <select interval id>` on its `ActiveAbility`. Both are serialized.
- The next tick resumes from `s` via `computeTickElapsed(..., resumeFrom)`. The select enters on that tick, and it is not split again because its start is no longer inside the window.
- The resumed tick **force-enters** the gated select (and any interval declared after it that starts at `s`; see `selectGateDeferredIds`). That tick's window can end up to two ticks after `s`, so a short select such as a one-tick `[s, s + FIXED_DT)` is no longer active at its end and `enteredTimingIds` alone would miss it. A forced interval that has already ended also exits on the same tick, like any one-shot entry.
- The lookahead pauses only for that pending entry, on the tick after the gate tick, and applies the same forced-entry rule. The gate tick itself never pauses.
- Snapping a cast to cooldown (`skipToCooldown`) clears `processedElapsed` and `pendingSelectGate`, since the resume point no longer belongs to the cast's timeline.

The split depends only on the timing structure, never on whether a label is resolved. Preview and committed runs therefore split on the same tick. A select's entry is one tick later than before. Selects at `start = 0` are not gated and keep the original pre-tick pause, because `findPreviewDeferredSelectLabel` already handles them.

Abilities whose first target must be known **before any cast ticks** defer queueing the preview order until that target is collected (`begin()` signals the pause up front via `findPreviewDeferredSelectLabel`):

| Condition | Why defer |
|---|---|
| First `SelectTargetDef` starts at elapsed 0 | Lookahead cannot pause before the cast order applies |
| Ability has windup `lunge` (e.g. Swing Bat) | `beginActiveCast` / `setupWindupLungePayload` needs positional `targets[]` before windup movement |

When deferring, **no simulation ticks run** until the player picks. After `resolveTarget`, the session queues the preview order with both `targetsByLabel` and positional `targets[]` (same label order as commit) so `Unit.executeAbility` passes the aim point into `beginActiveCast` on the first cast tick.

Abilities without windup lunge (e.g. Double Punch, Light Blast) keep using pre-tick lookahead for the first pause.

### Movement at a frame-0 pause

A deferred first select pauses before any simulation tick, so that pause is the same frame as the turn the card was picked from (Swing Sword and Throw Torch are the first users). A right-click there is swallowed by `handleItsCanvasRightClick` and becomes `resolveMovement`. Without special handling it would only be stored per label for the cast's later apply point, and picking another card (a zero-frame rewind) would lose the destination.

**Frame-0 predicate** (`isFrameZeroPausePlane`, `game/interaction/frameZeroMovement.ts`): ITS is active, this run is not missing-pick resume, the preview order is not queued yet, `waitingForTargetInput` is set, and `engine.gameTick === savedLocalTick`. It is a rule on the pause, not a list of abilities: a combo follow-up still on its own mark tick qualifies too, and its "initial turn" is the pause it was begun from (the mark).

**What a frame-0 `resolveMovement` writes** (`propagateFrameZeroMovement`, after the existing `setMovement`, only for a non-empty path). It copies; it does not post a network order:

1. `originalOrder`: `movePath`, `moveTargetUnitId`, `moveTargetPixel`. Commit and `_buildPreviewOrder` spread this order, so casting the same ability still walks with the turn. Target fields the payload omits are deleted, so a second click does not keep the previous pursuit or pixel.
2. The caster's unit on `its.mark`: structured clones of the live unit's `movement` and `walkIntent`, taken after `setUnitMovement` ran. `issuedTick` is not re-stamped, so `endWalkQueuedBeforeCast` keeps the walk. A swap restores this snapshot, `setWaitingForOrders` seeds `DefaultTool` from the unit, and the next card's `submitOrder` copies `pendingMovePath`.
3. A **draft** order row for this unit in `its.mark.orders` at `its.mark.waitingForOrders.atTick` (`endTurn !== true`), with the same move-field rules. No row is inserted and a row with `endTurn === true` is never touched.

**Unchanged:**

- `collectedMovementByLabel` (and the live ghost) is still recorded. A frame-0 click that is then cast therefore has both `movePath` (the turn walk) and `movementByLabel` (the cast's own repath, e.g. from the post-slide cell for a lunge via `applyMovementByLabel`).
- A right-click on a **later** pause (windup already played, a second select, the final-move pause) stays a per-label re-input only. Those pauses are a different frame from the mark, so a rewind there still drops the click.
- `checkpointRuntimeFingerprintHex` is not touched. It is a rolling mix restored from that hex, not a rehash of unit state. The mark's ghost is local, like `DefaultTool`'s `setMovement` before the batch runs; every client applies the walk when the order's `movePath` runs.
- Out of scope: unit pursuit in `handleItsCanvasRightClick` (plain, ctrl and shift-waypoint clicks follow `DefaultTool` through `resolveItsRightClickMove`), any network submit during the preview, and the zero-frame rewind overlay.

---

## Commit-time in-place decision

`begin()` always uses the rollback-style setup: null `onParallelBatchResolved`, auto-queue assumed waits for other mark-batch waiters (units already confirmed keep their real orders). The commit path is decided at **`commit()`** via `getCommitMode(session)`, which returns one of three modes: `'in_place' | 'plane' | 'rollback'`. `wouldCommitInPlace(session)` is kept as a wrapper (`getCommitMode(...) === 'in_place'`), so the Continue label, auto-commit and combo-window callers behave as before. Host and non-host follow the same rules.

### Commit plane

During preview, the playahead may drop a parallel order pause that includes another player (as if they passed). Nothing before that pause can differ from the preview: other players' orders only enter at pause planes, and the local picks are the same picks the finalized order carries. So the commit only needs to rewind to the first such pause, not to the mark.

- The **commit plane** (`ItsCommitPlane`: `gameTick`, `snapshot`, dropped `waiters`, `naturalCompletionUnitIds`) is the **earliest dropped pause of any kind, except a missing-pick drop**. It is offered once, at the end of the drop tick (after `TICK_END`, where `commitDeferredOrderPauseAfterCompletedTick` would have formed the pause) and captured lazily: only while the session has no plane yet, so repeated drops of the same idle waiters cost nothing.
- A **missing-pick drop** changes the cast before the drop, so no clean snapshot exists. If one comes first, the plane is marked unavailable (`commitPlaneUnavailable`) and commit rolls back to the mark.
- **Merged waiters:** when a pause is dropped, the waiters are resolved *after* the natural-completion merge (extra idle player units, co-op cancels), computed without mutating (`resolveMergedPauseWaiters`). The non-host freeze decision and the assumed-remote-wait check both use the merged list and the co-op cancel owners. Previously a non-host dropped a pause that started as `[host's unit]` although canon would grow it to `[host's unit, my unit]` (the likely 5E0F6B shape).

**Mode rules:**

- `rollback`: assumed wait at `begin()` / **Replay** (the other player's real order belongs at the mark); plane marked unavailable (missing-pick drop first); a held remote order row at a tick other than the plane's batch tick (`plane.gameTick + 1`); or no persistence path.
- `plane`: a plane was captured and the preview has played past its tick.
- `in_place`: no plane, or the plane is on the stop tick (the stop-tick dropped-pause path covers it).

**Freeze is not uncertainty:** a non-host preview that **freezes** at a pause including another player stops on a real pause (merge, co-op cancels and `planeId` already applied), so it does not set the assumed-remote-wait flag. The commit is `in_place` and keeps that pause open and paused (`itsCommitInPlace` preserves it the same way as an Entombed / Combo decision). Only **drops** mark the preview as depending on another player.

**A freeze stops the preview for Done:** nothing can resume a frozen preview (remote orders are held and the local player cannot order), so the freeze is a stop point like the end of the cast. Any pause formed during the playahead records `frozenAtPause` on `sequentialTargetingPreviewCast`, and `isITSPreviewComplete` is true while that pause is open (`isPreviewFrozenAtPause`). This covers every freeze: an ally's mid-cast decision (Shield of Light's break-off freezes host and non-host alike), a Reaction, and a non-host pause that includes the local player. Picks the cast has not reached go into the order's `missingSelectLabels`, so the real cast asks for them with a missing-pick pause; a commit that keeps the preview's cast (in-place, or the plane snapshot) writes the same labels onto it (`applyMissingSelectLabelsToCast`). Auto End still needs every pick, so a freeze before a pick waits for Done. History: lobby 224DE9, where an ally's Shield of Light left every long preview with no Done, Pass or order (`itsAllyPausePlane.test.ts`).

**Combo window:** `shouldForceItsCommitAtComboWindow()` is the session-free "a commit now would not be `in_place`" check: an assumed pass or dropped other-player pause, a held remote row, a commit plane (the real timeline stops at that earlier pause first, even when only local units were involved), or a missing-pick drop. Then Done / Auto End commit throw 1 and the follow-up comes on the real pause.

**Removed rule:** non-host "`engine.gameTick` past the mark tick ⇒ rollback-only" no longer exists. A non-host with playahead past the mark and no dropped pause commits `in_place`; with a dropped other-player pause it commits via `plane`.

**Persistence needs (all modes except `rollback`):**

- A persistence path exists: host ⇒ `persistCommittedOrder`; non-host ⇒ submit with
  `skipLocalApply` (optimistic playahead). Unavailable while recovering / awaiting resync ack.
- No resync/engine replacement happened mid-preview (ITS is aborted in that case anyway).

**Plane commit:** the plane snapshot is cloned and the caster's preview order row (at the mark batch tick) is replaced with the finalized order; the preview cast is patched with every collected pick, including picks made after the plane (`finalizePlaneSnapshot`, using the same cast-injection helpers as `resolveTarget` / `resolveMovement`). The order is persisted at the mark batch tick without local re-apply, then the preview is promoted at the plane (`promotePreviewAtPlane`): restore the patched snapshot, set the timeline canonical, flush fingerprints at or before the plane tick (host: plus resolved batches; the buffered checkpoint is dropped), then `formItsCommitPlanePause` forms the pause exactly as a canonical run would (`onWaitingForOrders` and `onCheckpoint` fire there). Held rows at the plane batch tick are applied afterwards. If the plane snapshot is terminal, `reemitSuppressedTerminalOutcome` runs after the restore.

| | Rollback | Plane | In-place |
|---|---|---|---|
| When | Assumed wait at begin/Replay, plane unavailable, held row at another tick, no persistence path | A dropped pause was captured and the preview is past it | No dropped pause, or it is on the stop tick |
| `commit()` | Rewind overlay → restore mark → apply held → submit (re-applies locally) | Short rewind overlay → persist finalized order (no local re-apply) → restore patched plane → form the pause → apply held | Keep preview state → persist only (no local re-apply) |
| Host persist | Normal `submitOrder` after restore | `persistCommittedOrder`, then promote at the plane | `persistCommittedOrder` (append + `mergeAppliedOrdersForBatch`) |
| Non-host persist | Normal `submitOrder` after restore | `submitOrder(..., { skipLocalApply: true })`, then promote at the plane | `submitOrder(..., { skipLocalApply: true })` — rides optimistic client playahead |
| UI | Continue ⏪ (player-initiated when `AUTO_END_TURN`) | Continue ⏪ (a shorter rewind; not auto-committed) | Seamless auto-commit when `AUTO_END_TURN` |

**Design invariant:** once every *other* waiter is confirmed at `begin()`, no remote order can arrive that invalidates the previewed timeline *before the first pause plane that includes another player*. The commit never keeps timeline past that plane: it rewinds there and lets the engine form the pause canonically. Assuming a remote `wait` at the mark forces rollback to the mark.

**Non-host optimistic path:** an in-place-committed non-host is indistinguishable, to the sync layer, from a client that legitimately ran ahead (`docs/game-sync-plan.md`). Ahead-of-host gates still apply (`submitOrder` deferral, `waiting_for_host` pause-plane). Fingerprint mismatch once the host catches up uses the existing `RecoveryCoordinator` resync (`loadFromSnapshot` aborts any active ITS).

**What persists on in-place commit:**

1. Held pure-pass rows register their dedupe keys in `appliedRemoteOrderKeys` without re-queueing.
2. Finalized order is built from collected input (same bytes as rollback). `buildFinalizedSequentialTargetingOrder` spreads `baseOrder`, so optional `specialAction` (zero-frame special channel) chosen before ITS begins is preserved on commit.
3. Host: `persistCommittedOrder` appends + merges the whole mark batch. Non-host: POST without local apply; ahead-of-host deferral gates still apply.
4. `rebindEngineCallbacks()` restores `onParallelBatchResolved`; preview flags cleared; engine unpaused (except conditional-cancel in-place commit preserves the Entombed pause).

**Accepted limitation:** refreshing mid-preview recovers to the **pre-turn** checkpoint (the mark snapshot), not the in-progress preview — same as rollback Reset.

**Victory/defeat during preview:** `LevelEventManager` latches terminal state (`isTerminal`) when checks pass, but `BattleSession` wrappers skip `onVictory`/`onDefeat` while `isSequentialTargetingPreview` is set. In-place `commit()` calls `reemitSuppressedTerminalOutcome` so a one-shot result is not lost.

**Conditional cancel during preview (Entombed wall):** When a cast interval with `conditionalCancel` exits inside impassable terrain (e.g. Digging Claws dash into rock), `isITSPreviewComplete` returns true (same as natural cast completion). The UI shows **Done**, then `commit()` persists the finalized order in-place (in-wall position kept). After commit, `waitingForOrders` and the Entombed Continue/swap UI surface via `emitWaitingForOrdersIfPaused`.

### Rewind overlay

On every rollback restore (`commit` rollback path, `reset`, `replay`), ITS emits `sequential_targeting_rewind` **before** `_restoreToMark`. `BattlePhase` captures the canvas frame into a DOM overlay (not Pixi — the renderer is torn down), shows "⏪ Rewind", and fades it out over `REWIND_OVERLAY_FADE_MS` (250 ms; `'swap'` rewinds use `REWIND_OVERLAY_QUICK_FADE_MS`, about 150 ms, via `rewindFadeMsForReason` in `rewindFade.ts`) while the engine rebuilds underneath. The capture is a synchronous `canvas.toDataURL('image/png')`. `BattlePhase` calls `deferRewindPresentationUntilNotified()`, so `_restoreToMark` does not resolve — and the ITS chrome (`itsControls`) stays mounted while `rewindOverlay != null` — until the fade timer fires: every rollback commit/reset/replay therefore takes at least ~0.25 s end to end. In-place commit never restores and never emits.

### Reset / Replay / commit pre-restore refresh

`reset()`, `replay()`, and `commit()` call `refreshRemoteOrdersBeforeInteractiveTargetingAction()` first so held rows include orders already on the server but not yet polled. Held orders apply after restore via `applyHeldRemoteOrders`.

---

## Playahead state machine

The pill in the bottom-centre of the canvas reflects the current state of the preview:

| State | Pill | Meaning |
|---|---|---|
| **Playing** | Green / Play icon | Engine is running the preview animation (no input needed right now) |
| **Paused** | Amber / Pause icon | Engine is stopped waiting for the player to click a target |
| **Done** | Sky-blue / Stop icon | Preview complete (`isITSPreviewComplete`, including a freeze at a parallel pause formed during the playahead); player can Confirm or Replay |
| **Done (ended early)** | Sky-blue / Stop icon | The preview cast was interrupted, fizzled or its caster died; the preview played forward and stopped when the caster could act again, at a frozen parallel pause, on death, or at the frame cap (`getEndedEarlyPreviewStop`) |

Preview completion (`isITSPreviewComplete` in `game/interaction/isITSPreviewComplete.ts`) is true when the preview cast has finished naturally, the round advanced, or the cast entered **conditional cancel** (e.g. Entombed in-wall). While `waitingForTargetInput` is set, completion is false.

The **targeting cursor** (hitbox preview overlay) is only rendered when the state is **Paused**. During the Playing phase between target selections no cursor is shown.

## Ended-early preview

An interrupted cast is a valid game state, so the preview does not rewind when it happens. The interrupt and fizzle pipelines emit `cast_ended_early`; the engine records the first such event for the preview cast as `endedEarly` (matching by `isPreviewCastInstance`, so a Combo follow-up's recast of the previous cast is ignored). While `endedEarly` is set, `isITSPreviewComplete` is `getEndedEarlyPreviewStop(engine) != null` instead of "cast left active".

- Stops: caster dead, `engine.waitingForOrders` set (frozen local parallel pause), `orderMgr.shouldPauseForOrders(caster)` (the caster can act again), or `ITS_ENDED_EARLY_PLAYAHEAD_MAX_TICKS` after the interrupt (chained stuns).
- Until it stops, cards and hotkeys stay locked. Undo (button or Esc) works the whole time.
- At the stop, the Undo rule decides, not Auto End (`shouldAutoCommitItsPreview`). If Undo is not allowed at that point (`isItsUndoDisabled`, driven by `ONLY_UNDO_AT_START`), the timeline commits automatically. If Undo is allowed, the player commits with **Pass** (button or Space) or Done.
- Commit: the order carries `missingSelectLabels`, the select labels never collected. In place vs rollback is decided as usual.
- A notice ("Interrupted", "Fizzled", "Defeated") shows above the Your Turn plaque through the battle notice store, with a minimum visible time.

## Missing-pick pause and resume

A committed order with `missingSelectLabels` may reach one of those selects in the real timeline (the real run can differ from the preview). The cast copies the list, and:

- Real timeline, player-controlled caster: at the select gate the cast sets `awaitingPickLabel` and the caster becomes a waiter in a normal order batch (like conditional cancel). Only an `updateTargets` order for that ability or `wait` is accepted there.
- `updateTargets` fills the pick into the cast's positional `targets` (and `targetsByLabel`), narrows `missingSelectLabels`, and spends no cost or use. `wait` (Pass) keeps the cast; the select enters with the label still missing and fizzles it through the interrupt policy.
- Inside any preview, the pause is dropped (host and non-host): an automatic pass-and-fizzle. A drop always marks the preview as depending on another player, so the commit rewinds and the real timeline asks for the real pick.
- Not player-controlled: no pause; the select fizzles on entry. The lookahead (`signalWaitingForTarget`) never pauses for a missing label.
- The owner's UI calls `beginResume`: the cursor appears for the missing pick, later picks are collected while the cast plays ahead, and Done sends one `updateTargets` order (with any labels still missing if the resumed preview ended early). Undo returns to the pause; Pass sends `wait`.

**Saved-data-only rule:** every "pause here" and "which target" decision for missing picks reads only serialized cast data: `missingSelectLabels`, `awaitingPickLabel` and positional `targets`. It never reads `targetsByLabel`, which does not survive `toJSON` / `fromJSON` (checkpoints, resync, the ITS mark). Otherwise a client rebuilt from a snapshot would not pause where the others do and would desync.

---

## Swap during a preview

While a preview is running and Undo is allowed, clicking another ability card (or pressing its number key) rewinds to the preview's mark and starts the new ability's preview: one action instead of Undo plus click. It applies to every ITS preview.

**Rewind view:** because a click acts after the rewind, the cards (which keep showing live state) judge uses and costs at the mark: `getRewindTargetUnit` in `game/interaction/itsHandView.ts` returns the mark caster, and `getAbilityDisabledReason` takes it as `rewind`. A card usable now but not at the mark (for example uses refilled by a round boundary crossed in the windup) is disabled as `unusable_at_rewind`: red use pips and "No Uses Before <ability>" or "Not Enough <resource> Before <ability>". A card spent during the windup but usable at the mark stays enabled. `swapItsPreviewAbility` uses the same `getRewindUnusableCause`. At real decision frames the live state decides: a preview stopped on a Combo / Entombed decision, a reaction pause that froze the preview, and missing-pick resume. The round bar keeps updating during previews.

- One predicate, `getItsSwapBlockReason` (`game/interaction/itsSwap.ts`), is used by both the card row (`BattleAbilityBar`) and the handler. It blocks when ITS is not active, in resume mode, at an ended-early Done stop, on the ability already previewed (the preview keeps running), during a rewind crossfade, and when Undo is disabled (`isItsUndoDisabled`, in `itsUndoRules.ts`).
- `PlayerInteractionManager.swapItsPreviewAbility` runs `reset(..., 'swap')` and then `activateAbilityTargeting(newCard)`. The conditional-cancel follow-up path is unchanged. Specials and uncastable abilities do not swap.
- Swap rewinds use the `'swap'` reason on `SequentialTargetingRewindReason`: a quick fade (`rewindFadeMsForReason` returns `REWIND_OVERLAY_QUICK_FADE_MS`, about 150 ms, otherwise `REWIND_OVERLAY_FADE_MS`) and no "Rewinding" banner. `reset` still refreshes remote orders first.
- **Gotcha:** `reset` rebuilds `PlayerInteractionManager` (`restoreFromInMemorySnapshot` then `startEngine`). Work after the reset must continue on `session.getInteractionManager()` after `adoptOrderUiState` copies the order UI state (`canUseOrderUi`, ability ids, mode resolver, pause plane) over. The React bridge only re-pushes it on its next render.

## Combo auto-continue

At a Combo window you usually want the same ability again, so its follow-up preview starts by itself.

- Data, not code: `ConditionalCancelDef.followUpDefault: 'same_ability'` (set by `buildComboCancelDef`; Entombed does not set it). The pause copies it onto the paused `ActiveAbility` as `conditionalCancelFollowUp`, next to `conditionalCancelTagFilter`, and it is serialized with it.
- `PlayerInteractionManager.maybeAutoContinueCombo()` reads the decision cast (`getConditionalCancelDecisionCast`) and calls `activateAbilityTargeting` for the same ability. It is called from `setWaitingForOrders` (a real-timeline combo pause) and from `useInteractiveTargetingProgress` when a preview is `done` at a conditional-cancel pause (after the auto-commit, not alongside it).
- It skips when `shouldForceItsCommitAtComboWindow()` is true (it fires later, on the real pause after the forced commit), when the ability fails `canUseAbilityNow`, or when its card is not in the hand.
- It fires at most once per pause plane (`unitId` plus `atTick`). The memory lives on `InteractiveTargetingSession` (`hasComboFollowUpStarted` / `noteComboFollowUpStarted`), because the session outlives the manager rebuild. Any follow-up started at a combo pause, auto or clicked, records the plane, so Undo or a swap back to it does not restart the preview.
- To switch, click another card (swap). To stop the combo, press **Pass**: during a follow-up preview (`isAtFollowUpPreview(its)`, recorded at `begin` as `_beganAtFollowUpPause`) Pass rewinds with `reset(..., 'swap')` and then takes the Pass-at-decision path, which continues the paused cast. Missing-pick, ended-early and decision rules keep their precedence.

---

## Final-move pause

Optional, per player: the **Pause for final move** option in the battle Options card (gear right of Pass; it needs playahead targeting, which moved to the same card). At the preview cast's decision point the preview pauses once more. The plaque reads **Choose Move** and Pass reads **Move**. Right-click queues a move (`resolveMovement(FINAL_MOVE_LABEL, ...)`; shift-click adds waypoints, ctrl snaps to the tile); Move or Space continues (`resolveFinalMove`), with or without one.

- Pause point (`findFinalMovePauseElapsed`): an interval's `finalMovePauseAt` when one sets it (Spirit Storm: one frame after its first pulse, so the walk happens mid-storm); otherwise the cast's decision point (`findCastDecisionPointElapsed`): where a conditional cancel on the window that hands over to a Cooldown is decided (a Combo window's close), else the first Cooldown's start. None when less than `FINAL_MOVE_MIN_REMAINING_SECONDS` (0.1 s) of the cast is left after it: a dash whose last active frame ends the cast (Dodge) does not pause.
- **Combo and move pauses are one plane.** At the decision point the cast gets exactly one pause: the Combo / Entombed decision when it fires (its condition holds and an ability may follow, `resolveFiringConditionalCancel`, shared with the ability tick), else the move pause. So a chain pauses only at its Combo windows, and its finisher gets the one move pause. Before this they were one tick apart (the move pause at the Combo window's start, the decision at its end), and every link paused twice.
- Lookahead: `findImpendingFinalMoveNeed`, after the select lookahead, only for the preview cast and only while `sequentialTargetingPreviewCast.pauseForFinalMove` is set and not `finalMoveResolved`. Never during a story pause: casts do not tick then while their clock runs, so the point passes inside it and a boss death animation is not frozen.
- The move is stored as `movementByLabel[FINAL_MOVE_LABEL]` and committed with the order. `unitAbilityTick` applies it (repathed from the current cell) on the tick the cast crosses the point, in both runs, so in-place commits stay in step with canon (`finalMovePause.test.ts`). The lunge cooldown flush leaves it alone; `clearMovementOnComplete` abilities apply it again after the clear.
- Replay keeps the answer (`_finalMoveResolved`); Undo clears it. Debug Toggles → **Auto-pass final move pause** answers it at once.

## Controls

| Button | Colour | Action |
|---|---|---|
| **Reset** | Red | Refresh remote orders, restore to mark (rewind overlay), discard collected targets, abort the session |
| **Replay** | Sky-blue | Refresh remote orders, restore to mark (rewind overlay), re-queue with collected targets pre-filled, replay without pausing |
| **Continue** | Primary | Commit. Label is **Continue ⏪** when commit will rewind (`rollback` rewinds to the mark; `plane` rewinds only part of the turn, to the first dropped pause plane). When `AUTO_END_TURN` is true: auto-commit only if `wouldCommitInPlace()` (seamless); otherwise show Continue so the rewind is player-initiated. A late teammate pure-pass while sitting at Done no longer flips the predicate to in-place when assumed waits were used during preview. When seamless auto-commit fires, the status pill and buttons are hidden once all targets are collected. |
| **Another ability card / its number key** (while previewing) | Card | Swap: quick `'swap'` rewind to the mark, then the new ability's preview. Blocked when Undo is disabled, during a rewind, or on the card already previewed |
| **Pass** (follow-up preview) | Pass | Stop the combo: quick rewind to the combo pause, then continue the paused cast |

---

## Multiplayer isolation

The preview runs **only on the selecting player's engine**. Other players' engines remain at `waitingForOrders` and are unaffected — they keep full order UI at parallel pauses.

**Remote orders (HTTP):** held in `InteractiveTargetingSession.heldRemoteOrders` during preview (keyed by `unitId`, latest wins). On rollback paths they are applied **after** the snapshot is restored. On in-place commit, held rows are not allowed (any held row forces rollback). On plane commit, held rows are applied after promotion if they sit at the plane batch tick; a held row at any other tick forces rollback.

**Ghost plans (WebRTC):** cosmetic peer targeting previews. Responsibilities are split by client:

| Direction | While local ITS playahead is active |
|-----------|-------------------------------------|
| **Outbound** | Suppress — send `null` so peers do not see your playahead as a ghost plan. |
| **Inbound** | Hold — accumulate peer plans in a local buffer; **do not render** them (they would not match preview sim). |
| **After rewind** | Merge held peer ghosts into the canvas/timeline on the restored mark plane (same moment held orders apply). |

Peers **do not** block their own turn when someone else enters ITS. They continue planning and broadcasting ghost plans over WebRTC; only the ITS client filters/holds inbound ghosts. Sync correctness for real orders stays in BattleNet (`holdRemoteOrder`, rollback commit, etc.).

Implementation: `game/interaction/ghostPlanRenderPolicy.ts`, wired from `ui/pages/BattlePhase.tsx`.

---

## Sentinel: `targetsByLabel: {}`

Interactive preview orders set `targetsByLabel: {}` (empty object, not `undefined`) so `unitAbilityTick` can detect preview casts (`active.targetsByLabel !== undefined`). Normal pre-filled orders leave `targetsByLabel` undefined; committed runs use positional `targets[]` only.

---

## Key files

| File | Role |
|---|---|
| `featureFlags.ts` | `USE_SEQUENTIAL_TARGETING` on/off switch |
| `game/GameEngine.ts` | `waitingForTargetInput`, lookahead gate, preview stop condition, `isSequentialTargetingPreview` |
| `game/interaction/selectTargetLookahead.ts` | Pre-tick impending select detection; deferred-first-select helper (`findPreviewDeferredSelectLabel`) |
| `game/interaction/isITSPreviewComplete.ts` | Preview Done predicate (natural completion + conditional cancel) |
| `game/units/unitAbilityTick.ts` | Entered-loop interval fire; `movementByLabel` at select entry; loud missing-label guard |
| `game/interaction/InteractiveTargetingSession.ts` | Session lifecycle: begin / resolveTarget / reset / replay / commit; `getCommitMode` (`wouldCommitInPlace` wrapper) |
| `game/BattleSession.ts` | `restoreFromInMemorySnapshot`, `persistInPlaceCommittedTargetingOrder`, held-order hold/apply, pre-action poll |
| `game/battlenet/BattleNet.ts` | `persistCommittedOrder`; `submitOrder` `skipLocalApply`; `refreshRemoteOrdersForTargetingPreview` |
| `game/interaction/PlayerInteractionManager.ts` | `activateAbilityTargeting` skips `AbilityTargetingTool` when flag is on; `swapItsPreviewAbility`, `maybeAutoContinueCombo` |
| `game/interaction/itsSwap.ts` | `getItsSwapBlockReason`, the single swap predicate |
| `game/interaction/ghostPlanRenderPolicy.ts` | Hold / render policy for peer ghost plans during local ITS |
| `ui/pages/BattlePhase.tsx` | Targeting cursor, status pill, Reset/Replay/Continue, rewind overlay, ghost hold/merge, conditional auto-commit |
| `game/interactiveTargeting.test.ts` | Engine pause/resume, fingerprint parity, commit-time in-place, rewind emit |
| `game/interaction/AGENTS.md` | Short agent pointer for this folder |
| `docs/plans/done/sequential-targeting-rollback-ux.md` | Plan for commit-time in-place, rewind UX, non-host path |
| `abilities/targeting.ts` | `buildMeleeSelectOrderTargets`, `findMeleeAimPixelInTargets`, `getSelectTargetDefsFromTimings` |
