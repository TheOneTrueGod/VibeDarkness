# Frame-0 pause: keep a movement on the turn's order

**Automated steps completed 2026-12-01, nothing committed.** A right-click on a frame-0 pause (Swing Sword, Throw Torch, any deferred first select still on the mark tick) is copied onto the turn order and the mark snapshot, so a card swap keeps the destination. `collectedMovementByLabel` is unchanged. Lint is clean. `tsc` still reports two pre-existing errors outside this plan (`0001Ability.test.ts`, `windSlide.ts`). `frameZeroMovement.test.ts`: 8 passed. Follow-up: the optional live-battle check (right-click on Swing Sword or Throw Torch, then swap cards) was not done in a browser.



## Goal

Swing Sword and Throw Torch pause before any simulation tick (a deferred first select). That pause is the same frame as the turn the card was picked from. A right-click there is stored only as a movement re-input for the cast's later apply point. Choosing another card rewinds to the turn, which is zero frames, and the destination disappears.

A movement issued on that frame-0 pause is also written into the instructions for the pause the preview started from, so the rewind still has it.

## Context

Both abilities defer their first select (`findPreviewDeferredSelectLabel` in `game/interaction/selectTargetLookahead.ts`):

| Ability | Id | Why the first select is deferred |
|---------|-----|----------------------------------|
| Swing Sword | `SwingSwordAbility.id` (`0112`) | Windup `lunge`. The aim must exist before `beginActiveCast`. |
| Throw Torch | `ThrowTorchAbility.id` (`0601`) | First select is a pixel aim (`nullHitbox`, not `pickAtEntry`). |

`itsBegin` then signals `waitingForTargetInput`, leaves `waitingForOrders` set, and does **not** queue the preview order. `engine.gameTick` stays on the mark. From the player, nothing has moved.

A right-click while ITS is active is swallowed by `handleItsCanvasRightClick` (`game/interaction/itsCanvasInput.ts`) and becomes `InteractiveTargetingSession.resolveMovement(label, payload)`:

- The path is stored in `collectedMovementByLabel[label]`.
- That record is applied later: when the select interval fires, or at cooldown for a lunge (`applyMovementByLabel`). The user is calling this the frame-1 plane: `resolveMovement` also stamps the live ghost with `OrderManager.getOrderEffectTick()`, which during this pause is `waitingForOrders.atTick` (usually `gameTick + 1`), the tick the batch applies.
- It is not written onto `originalOrder.movePath`, and the mark snapshot was taken in `itsBegin` before the click.

Choosing another card runs `swapItsPreviewAbility` → `reset` → `itsRestoreToMark`. The mark tick equals the live tick, so the rewind overlay is skipped (`zeroFrameRewind` in `itsCommit.ts`). `begin()` of the next ability then clears `collectedMovementByLabel` and snapshots a mark that never contained the walk. `submitPlayerOrder` is blocked for the whole preview (`sessionOrders.ts`), so the click never reached the turn order the way a right-click outside ITS does (`DefaultTool` → `updateNonconfirmedMovement`).

### What already works and must stay

- A right-click **before** the card is on `originalOrder.movePath`. `_buildPreviewOrder` and `buildFinalizedSequentialTargetingOrder` spread that order, so the walk is the turn's move.
- `collectedMovementByLabel` is still required when the ability is actually cast. For a lunge it is what repaths from the post-slide cell (`applyMovementByLabel`). Do not stop recording it.
- A right-click on a **later** pause (windup already played, a second select, the final-move pause) stays a per-label re-input only. Those pauses are a different frame from the mark; a rewind there is supposed to drop them.
- `endWalkQueuedBeforeCast` keeps a walk whose `walkIntent.issuedTick` is the cast's tick and clears an older one. `setUnitMovement` already keeps `issuedTick` when the same destination is sent again. The mark copy must use the live unit after that call, not a second stamp.

### Decisions

- **One predicate, not an ability list.** Frame-0 means: ITS is active, this run is not missing-pick resume, the preview order is not queued yet, `waitingForTargetInput` is set, and `engine.gameTick === savedLocalTick`. Swing Sword and Throw Torch are the first users. A combo follow-up that is still on its own mark tick uses the same rule; its "initial turn" is the pause it was begun from (the mark).
- **Propagate by copying, not by posting.** On a frame-0 `resolveMovement`, after the existing `setMovement`:
  1. Write the payload onto `originalOrder` (`movePath`, `moveTargetUnitId`, `moveTargetPixel`). This is what commit and `_buildPreviewOrder` spread, so casting the same ability still walks with the turn.
  2. Copy the live caster's `movement` and `walkIntent` onto that unit in `its.mark` (structured clone). Swap restores this snapshot; `setWaitingForOrders` seeds `DefaultTool` from the unit, and the next card's `submitOrder` copies `pendingMovePath`.
  3. If `its.mark.orders` has a **draft** row for this unit at `its.mark.waitingForOrders.atTick` (`endTurn !== true`), write the same move fields onto it. Do not insert a row. Do not touch a row with `endTurn === true`.
- **Leave `collectedMovementByLabel` and the live ghost as they are.** A frame-0 click that is then cast therefore has both `movePath` (the turn walk) and `movementByLabel` (the cast's own repath). That matches a destination chosen before the ability has visually started.
- **Do not change `checkpointRuntimeFingerprintHex`.** The fingerprint is a rolling mix restored from that hex (`engineSerialization.ts`), not a rehash of unit state. The ghost on the mark is local, the same as `DefaultTool`'s `setMovement` before the batch runs. Every client applies the walk when the order's `movePath` runs.
- **Omitted target fields are cleared.** If the payload has no `moveTargetUnitId` or `moveTargetPixel`, delete those keys on `originalOrder` and on the patched draft row, so a second click does not keep the previous pursuit or pixel.
- **Not in scope.** `handleItsCanvasRightClick` stays as it is (no shift-waypoints, no unit pursuit, no pixel snap). No network submit during the preview. No change to the zero-frame rewind overlay. No change to later pause planes.

## Contracts

Step 1 creates these. Use the names and signatures exactly.

```ts
// game/interaction/frameZeroMovement.ts
import type { BattleOrder, SerializedGameState } from '../types';
import type { MovementReInput } from './itsOrderBuilders';

export function isFrameZeroPausePlane(input: {
    isActive: boolean;
    isResumeMode: boolean;
    previewOrderQueued: boolean;
    savedLocalTick: number | null;
    gameTick: number;
    /** True when engine.waitingForTargetInput is set. */
    waitingForTarget: boolean;
}): boolean;

/**
 * Write a frame-0 movement into the pause the preview was begun from.
 * Mutates `originalOrder` and `mark` (the mark is already a clone owned by the session).
 * `liveMovement` / `liveWalkIntent` are the caster fields after `setMovement`; copied with structuredClone.
 * Either may be null (no walk). Does not insert an order row and does not touch `endTurn === true` rows.
 */
export function propagateFrameZeroMovement(args: {
    originalOrder: BattleOrder;
    mark: SerializedGameState;
    unitId: string;
    payload: MovementReInput;
    liveMovement: { path: { col: number; row: number }[]; targetUnitId?: string; targetPixel?: { x: number; y: number }; pathfindingTick: number } | null;
    liveWalkIntent: {
        dest: { col: number; row: number };
        issuedTick?: number;
        targetUnitId?: string;
        targetPixel?: { x: number; y: number };
    } | null;
}): void;
```

`resolveMovement` calls `propagateFrameZeroMovement` only when `isFrameZeroPausePlane` is true and `payload.movePath.length > 0`, and only after the existing `setMovement`. Pass `its.originalOrder` and `its.mark` (both non-null in that state). Read `liveMovement` / `liveWalkIntent` off the live caster. Do not recompute `issuedTick`.

## Agent Instructions

This plan is executed by `/jp-implement-plan` (see `.cursor/skills/jp-implement-plan/SKILL.md`). The **invoking agent is the orchestrator only**: it runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`), owns this plan file (it checks items off from the workers' reports), checks each wave, and reports completion to the user.

Each worker implements exactly one step and edits only that step's `Files:`. It **does not edit this plan file**, reports a one-line summary per checklist item, and **stops without spawning agents**.

Verification cadence:
- **Per step:** write the step's tests but **do not run Vitest**. Run ESLint on the step's own files, plus `npx tsc --noEmit` when the step crosses interface boundaries (judge only errors in your own files).
- **Between waves:** the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit` once all running workers have stopped.
- **Final step:** Step 3 runs the listed test file once. Do not run `npm run test:sim` or `npm run test:all`. Tests use Vitest, never Jest.

Relevant material:
- `app/js/games/minion_battles/AGENTS.md` ("Build the engine, not the feature").
- `app/js/games/minion_battles/game/interaction/AGENTS.md` and `docs/interactive-sequential-targeting.md`.
- `game-engine` skill. `scoped-testing` skill.
- Code: `InteractiveTargetingSession.resolveMovement`, `itsBegin` (deferred branch), `itsRestoreToMark`, `setUnitMovement` / `endWalkQueuedBeforeCast`, `DefaultTool.onCanvasRightClick`.

Rules:
- Code against the Contracts section. If a signature cannot be implemented as written, report a question instead of renaming it.
- Tests go in the new file from Step 1. Do not add cases to `game/interactiveTargeting.test.ts`.
- Keep each file's existing CRLF or LF line endings. Don't touch unrelated uncommitted files.
- No magic ability ids in tests: use `SwingSwordAbility.id` and `ThrowTorchAbility.id`.

## AbilityTest coverage

None. The headless runner never drives an ITS preview or a canvas right-click. Coverage is the session test in Step 1.

## Steps

### Step 1: Propagate a frame-0 movement onto the turn instructions
Depends on: none
Model: opus (the mark is what a zero-frame rewind restores, and a wrong `issuedTick` makes `endWalkQueuedBeforeCast` drop the walk; the committed order's `movePath` is what other clients apply)
Files: `app/js/games/minion_battles/game/interaction/frameZeroMovement.ts` (new), `app/js/games/minion_battles/game/interaction/InteractiveTargetingSession.ts`, `app/js/games/minion_battles/game/interaction/frameZeroMovement.test.ts` (new)

- [x] Add `frameZeroMovement.ts` with `isFrameZeroPausePlane` and `propagateFrameZeroMovement` exactly as in Contracts.
  - Done: both functions match the Contracts section. Omitted target fields are deleted; the mark unit is a structured clone of the live walk; only a draft row at the mark batch tick is patched.
  - `isFrameZeroPausePlane` is true only when `isActive && !isResumeMode && !previewOrderQueued && waitingForTarget && savedLocalTick != null && gameTick === savedLocalTick`.
  - `propagateFrameZeroMovement` copies `payload.movePath` onto `originalOrder.movePath`. Set `moveTargetUnitId` / `moveTargetPixel` from the payload, or delete the key when the payload omits it.
  - Replace the caster's `movement` and `walkIntent` on `mark.units` with structured clones of `liveMovement` / `liveWalkIntent`. Match the serialized shapes in `game/units/unitToJSON.ts` (`movement.targetUnitId`, `movement.targetPixel`, `movement.pathfindingTick`; `walkIntent.dest` and `walkIntent.issuedTick`). If `liveWalkIntent` is null, omit `walkIntent`. If `liveMovement` is null, set `movement: null`.
  - Patch one draft order row only: `mark.orders` entry with `gameTick === mark.waitingForOrders.atTick` and `order.unitId === unitId` and `order.endTurn !== true`. Same move-field rules as `originalOrder`. No matching row means leave `orders` unchanged. Do not read or write `checkpointRuntimeFingerprintHex`.
- [x] In `resolveMovement`, after the existing `setMovement`, call `propagateFrameZeroMovement` when `isFrameZeroPausePlane` is true for this session and engine and `payload.movePath.length > 0`. Keep the `collectedMovementByLabel` write and the `applyCollectedMovementToCast` write unchanged, including for this pause.
  - Done: called after `setMovement` with `originalOrder`, `mark`, and the live caster's movement and walk intent. `issuedTick` is not recomputed.
- [x] Tests in `frameZeroMovement.test.ts`. Follow the session mount in `game/interactiveTargeting.swap.test.ts` (`mountSwapFixture`: tiny battle, set `player.abilities`, step to `waitingForOrders`). Name the path in the test file (do not scatter raw cells).
  - Done: written, not run in this step. Predicate true/false, draft-row patch (end-turn and other units left alone, no insert, fingerprint unchanged), Swing Sword pixel then no-pixel, swap to Throw Torch, Throw Rock later pause. The file has 8 tests (Step 3: all passed).
  - Predicate: a deferred Swing Sword pause (`previewOrderQueued === false`, `gameTick === savedLocalTick`, `waitingForTargetInput` set) is frame-0. Resume mode is not. A pause after ticks have advanced is not.
  - Swing Sword: `resolveMovement` with a path (and a pixel on a second call). `originalOrder.movePath` / `moveTargetPixel` match the payload; the second call drops `moveTargetPixel` when the payload has none. The caster entry on `its.mark` has that `movement` and a `walkIntent.issuedTick` equal to the live caster's (the batch tick `getOrderEffectTick()` returns while `waitingForOrders` is still the turn pause). `collectedMovementByLabel` for the waiting label is still set.
  - Swap: after that right-click, `swapItsPreviewAbility` to Throw Torch (put both ids on the unit). When the new preview is up, the engine unit still has the path and the new run's `originalOrder.movePath` is that path. This is the zero-frame rewind the player sees.
  - Later pause: an ability that is not deferred (Throw Rock, `pickAtEntry`, already used by the swap fixture). Play to its select pause so `gameTick > savedLocalTick`, then `resolveMovement`. `originalOrder.movePath` stays unset and the mark caster's movement stays as it was at `begin`.
- [x] `npx eslint` on the three files, and `npx tsc --noEmit` (judge only errors in those files). Do not run Vitest.
  - Done: ESLint clean on the three files. `tsc` reports no errors in them (the process still exits 2 from errors in other files).
- Verify: `app/js/games/minion_battles/game/interaction/frameZeroMovement.test.ts`

### Step 2: Document the frame-0 rule
Depends on: none
Model: sonnet
Files: `docs/interactive-sequential-targeting.md`, `app/js/games/minion_battles/game/interaction/AGENTS.md`

- [x] In `docs/interactive-sequential-targeting.md`, after the deferred-first-select table, add a short "Movement at a frame-0 pause" subsection from this plan's Decisions: the predicate, the three writes (turn order, mark unit, draft row), `movementByLabel` still recorded, later pauses unchanged, fingerprint left alone.
  - Done: subsection added after the deferred-first-select table.
- [x] In `game/interaction/AGENTS.md`, add one or two sentences next to the pause-plane gate: a movement on a frame-0 pause is copied onto the mark's turn instructions so a swap rewind keeps it. Name `isFrameZeroPausePlane` and `propagateFrameZeroMovement`.
  - Done: two sentences appended to the pause-plane gate paragraph, with a link to the new doc section.
- Verify: none (docs only).

### Step 3: Final verification
Depends on: Step 1, Step 2
Model: sonnet
Files: any file owned by an earlier step, only to fix failures

- [x] Run `npm run lint:changed` and `npx tsc --noEmit`.
  - Done: lint exit 0. `tsc` exit 2 only from pre-existing errors in `0001Ability.test.ts` and `windSlide.ts`. No errors in this plan's files.
- [x] Run once: `npx vitest run app/js/games/minion_battles/game/interaction/frameZeroMovement.test.ts`. Fix failures in Step 1's files.
  - Done: 8 passed. No fixes needed.
- [ ] Manual check (optional, in the browser): at a turn pause, click Swing Sword or Throw Torch, right-click a destination, then click a different ability. The path is still drawn, and Pass or the new ability keeps that destination. A right-click after a windup has played (Throw Rock's aim pause) is still dropped by Undo.
  - Skipped: left for a live battle. The session test covers the swap.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 2 | Implementation and docs; disjoint files |
| 2 | Step 3 | Final verification |
