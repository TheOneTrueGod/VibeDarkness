# Plan: Active Frame Time Lock

> **Completed 2026-12-20.** Steps 1–12 and the automated part of Step 13 are done; only the live-battle check is left. The mode is latched into engine state at battle start from a sticky lobby setting (remembered in the browser), and runs as one controller over generic pieces: growable Time Stop membership, projectile `sourceCastId`, an order-pause hold with consumed decision points, a per-ability lock window resolver, rule-scoped tuning rows, presentation cues, an audit Storybook entry, three AbilityTest scenarios and an off-mode guard. With the rule off, existing tests and saved JSON are unchanged. Follow-ups: play-test Rock Slide in a live battle; balance the abilities the audit flags as long (Crystal Laser, Pinwheel and Double Pinwheel at 5 s exceed the 4 s cap); summons made during a lock don't join it; the P0.8 presentation gaps listed in Step 13; the two pre-existing `pet_displacement_*` sim failures.

Implements the P0 and P1 items of browser plan [0017](../ideas/plans/0017_2026-12-20_active-frame-time-lock.md) (Ideas → Plans → 0017). Read it for the why and the diagrams; this file is the how. P2 items are out of scope.

**The mode.** A lobby toggle, "Active Frame Time Lock" (default off, remembered in the browser for new lobbies). When on, a player unit entering the active frames of an ability opens a **lock**: a Time Stop where only the caster, what its cast fires, and the units it strikes keep moving. Each caster freezes once its own active frames end. Teammates whose windup ends within 0.1 s of the lock opening keep winding up and join it (shared lock). When nothing in the lock is still moving, the lock closes and every caster in it gets one **release pause** (a real order pause): a Combo follow-up if one fires, otherwise a move point or Wait. Then the battle resumes and cooldowns play out in normal time.

**Decisions already taken** (browser plan 0017): browser storage for "remember"; battle start only (no mid-battle switching); Rock Slide unchanged; close casts share one lock (0.1 s window); the caster freezes when its strike ends; the release decision is a real pause.

**Isolation rules (every step):**
- The rule is latched into engine state at battle start (`engine.battleRules`). Nothing reads the lobby setting during a battle.
- `game/activeFrameLock/ActiveFrameLockController.ts` is the only code that knows the mode. It exists only when `battleRules.activeFrameLock` is true. Other code sees generic pieces only (Time Stop exempt membership, `sourceCastId`, the order-pause hold, `decisionPointConsumed`, rule tuning rows).
- With the rule off: no controller, no new JSON fields (`battleRules`, `activeFrameLock`, projectile `sourceCastId` are all omitted), no new fingerprint mixes. Existing test expectations must not change; if one needs new numbers, that is a regression.

Paths are under `app/js/games/minion_battles/` unless they start with `app/`, `backend/` or `docs/`.

## Contracts (Step 1 creates these; later steps code against them)

`game/battleRules.ts` (new):
```ts
export interface BattleRules { readonly activeFrameLock: boolean }
export const DEFAULT_BATTLE_RULES: BattleRules; // { activeFrameLock: false }, frozen
export function parseBattleRules(raw: unknown): BattleRules; // missing or mistyped fields fall back to the default
export function isDefaultBattleRules(rules: BattleRules): boolean;
```

`abilities/activeFrameLockTypes.ts` (new):
```ts
export type ActiveFrameLockPresetId = 'default' | 'strikeOnly' | 'none';
/** Per-ability override (AbilityStatic.activeFrameLock or a tuning row). */
export interface ActiveFrameLockSpec {
    preset?: ActiveFrameLockPresetId;          // default 'default'
    /** Interval id whose start opens the lock (overrides the derived open point). */
    openAtIntervalId?: string;
    /** Interval id whose end ends the caster's own movement (overrides the derived point). */
    casterUntilIntervalId?: string;
}
/** Cast seconds (caster local time). Null window = this cast never locks. */
export interface ActiveFrameLockWindow { openAt: number; casterUntil: number; waitForChildren: boolean }
export const ACTIVE_FRAME_LOCK_PRESETS: Readonly<Record<ActiveFrameLockPresetId, { lock: boolean; waitForChildren: boolean }>>;
// default: { lock: true, waitForChildren: true }; strikeOnly: { lock: true, waitForChildren: false }; none: { lock: false, waitForChildren: false }
export const ACTIVE_FRAME_LOCK_SHARE_WINDOW_SECONDS = 0.1;
export const ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS = 4;
/** Tag filter used at a release pause with no Combo: no ability carries it, so only Wait (with a move) is valid. */
export const ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG = '__activeFrameLockMoveOnly';
/** Stable id of one cast: `${unitId}|${abilityId}|${castTick ?? startTime}`. */
export function castKeyOf(unitId: string, active: { abilityId: string; castTick?: number; startTime: number }): string;
/** What the engine asks the controller (installed as `engine.activeFrameLockHooks`). */
export interface ActiveFrameLockHooks {
    isLockOpen(): boolean;
    /** True for actors that move during the open lock (casters still acting, children, struck units). */
    isLockMember(actorId: string): boolean;
    /** True while `unitId` is a caster of the open lock: its order pauses are held until release. */
    isOrderPauseHeld(unitId: string): boolean;
}
export interface SerializedActiveFrameLock {
    timeStopId: string;
    casters: { unitId: string; castKey: string; openAt: number; casterUntil: number; waitForChildren: boolean; done: boolean }[];
    struckUnitIds: string[];
}
export interface SerializedActiveFrameLockState { open: SerializedActiveFrameLock | null; lockedCastKeys: string[] }
```

`balance/activeFrameLockTuning.ts` (new): per-mode balance rows, applied only when the rule is on.
```ts
export interface ActiveFrameLockTuningRow {
    abilityId?: string;          // one of abilityId / tag is required
    tag?: string;                // an AbilityTag string
    modifier?: AbilityModifier;  // from app/js/researchTrees/types.ts, merged like research
    lock?: ActiveFrameLockSpec | false;
    note: string;                // why the row exists
}
export const ACTIVE_FRAME_LOCK_TUNING: readonly ActiveFrameLockTuningRow[]; // [] for now
export function getActiveFrameLockOverride(abilityId: string, tags: readonly string[]): ActiveFrameLockSpec | false | undefined; // first matching row with `lock`
export function getActiveFrameLockModifiers(abilityId: string, tags: readonly string[]): AbilityModifier[]; // every matching row's modifier, table order
```

Engine fields (Step 1):
- `AbilityStatic.activeFrameLock?: ActiveFrameLockSpec | false` (`abilities/Ability.ts`). Omitted = `default` preset.
- `ActiveAbility.decisionPointConsumed?: boolean` (`game/types.ts`): the cast's mid-cast decision (Combo / conditional cancel, final-move pause) was already offered; skip any later one. Serialized only when true (Step 5).
- `SerializedGameState.battleRules?: BattleRules` and `SerializedGameState.activeFrameLock?: SerializedActiveFrameLockState` (`game/types.ts`).
- `GameState.battleRules: BattleRules` (default `DEFAULT_BATTLE_RULES`); `GameEngine` getter/setter `battleRules`; `GameEngine.activeFrameLockHooks: ActiveFrameLockHooks | null = null`; `GameEngine.isUnitOrderPauseHeld(unitId: string): boolean` returning `this.activeFrameLockHooks?.isOrderPauseHeld(unitId) ?? false`.
- `EngineContext` (`game/EngineContext.ts`): optional `battleRules?: BattleRules` and optional `isUnitOrderPauseHeld?(unitId: string): boolean` (optional so test stubs need no change).

Game payload (server → clients): `battleRules: { activeFrameLock: boolean }`, written once by the server when the lobby leaves character select, next to `battleSeed` (Step 6). Lobby setting key: `activeFrameTimeLock`.

---

### Step 1: Contracts
Depends on: none
Model: sonnet
Files: `game/battleRules.ts` (new), `abilities/activeFrameLockTypes.ts` (new), `balance/activeFrameLockTuning.ts` (new), `abilities/Ability.ts`, `game/types.ts`, `game/GameState.ts`, `game/GameEngine.ts`, `game/EngineContext.ts`, `game/battleRules.test.ts` (new)

- [x] Create `game/battleRules.ts`, `abilities/activeFrameLockTypes.ts` and `balance/activeFrameLockTuning.ts` exactly as in **Contracts** (implement `parseBattleRules`, `isDefaultBattleRules`, `castKeyOf`, the presets, and the two tuning lookups; a row matches when `abilityId` equals or `tag` is in `tags`).
  - Done: the three contract files as specified; `ACTIVE_FRAME_LOCK_TUNING` is empty; a row matches on `abilityId` equality or `tag` membership. `parseBattleRules` returns the frozen default object when the result equals it.
- [x] Add `activeFrameLock?: ActiveFrameLockSpec | false` to `AbilityStatic` with a doc comment pointing at `abilities/activeFrameLock.ts` (Step 4) and the browser plan.
  - Done.
- [x] In `game/types.ts`: `ActiveAbility.decisionPointConsumed?: boolean` (doc: see Step 5's rules), `SerializedGameState.battleRules?` and `SerializedGameState.activeFrameLock?` with the contract types.
  - Done.
- [x] `GameState.battleRules` field; `GameEngine` `battleRules` getter/setter (like `enemyScalingPlayerCount`), reset to `DEFAULT_BATTLE_RULES` wherever `enemyScalingPlayerCount` is reset in `prepareForNewGame`; `activeFrameLockHooks` field; `isUnitOrderPauseHeld(unitId)`.
  - Done: reset in `prepareForNewGame` next to `enemyScalingPlayerCount`.
- [x] `EngineContext`: the two optional members.
  - Done.
- [x] Test `game/battleRules.test.ts`: parse (missing, mistyped, valid), `isDefaultBattleRules`, `castKeyOf` with and without `castTick`, tuning lookups on an empty table return `undefined` / `[]`.
  - Done: written, not run.
- Verify: `game/battleRules.test.ts`

### Step 2: Time Stop exempt membership
Depends on: Step 1
Model: opus (determinism and checkpoint-sensitive clock code)
Files: `game/time/TimeManager.ts`, `game/GameEngine.ts`, `game/EventBus.ts`, `game/time/timeStopExempt.test.ts` (new), `game/time/AGENTS.md`

- [x] `TimeManager`: `getTimeStop(id): TimeStop | undefined`, `addExempt(stopId, actorId): boolean` (no duplicates; false for an unknown stop or no change) and `removeExempt(stopId, actorId): boolean`. Membership is saved by the existing `toJSON` / `restoreFromJSON`.
  - Done: false for an unknown stop, a duplicate add or a non-member remove; membership was already serialized.
- [x] `GameEngine.addTimeStopExempt(stopId, actorId)` / `removeTimeStopExempt(stopId, actorId)` calling them and emitting a new `time_stop_exempt_changed` event `{ id, actorId, exempt: boolean, gameTick }` (add the event type to `EventBus.ts` next to `time_stop_started`). A change takes effect from the next tick's clock advance (`advanceUnitLocalClocks` reads the stops), which is deterministic.
  - Done: event emitted only when the set changes; methods return a boolean.
- [x] Check that a unit removed mid-stop becomes `localFrozen` next tick, keeps its orders, stores knockback, and releases it when it thaws; a unit added mid-stop thaws next tick. Projectiles likewise (frozen projectiles skip `advance`).
  - Done (read and tested): units feel a change at the next tick's clock advance; frozen units re-queue orders and store knockback; hitstop/hitstun still freeze an exempt body (tempo 0).
- [x] Document the methods in `game/time/AGENTS.md` ("Time Stop and frozen-hit policy").
  - Done: "Growable exempt set" bullet and event list.
- [x] Test `game/time/timeStopExempt.test.ts`: join mid-stop, leave mid-stop, unknown stop id, duplicate add, a checkpoint `toJSON` → `fromJSON` mid-stop after a membership change yields the same fingerprint ring as the uninterrupted run (pattern: `timeStop.test.ts` "Time Stop checkpoint determinism").
  - Done: written, not run (80-tick checkpoint fingerprint parity after a membership change).
- Verify: `game/time/timeStopExempt.test.ts`, `game/time/timeStop.test.ts`

Notes from Step 2 for Step 8:
- A projectile reads its rate in the projectile phase (after units), so adding/removing one right after `unitManager.gameTick` affects it the same tick; units feel it next tick. Both deterministic.
- `engine.addProjectile` replaces `projectile.id`: read `proj.id` after adding.
- Membership is not mixed into the fingerprint (only pace and stop count); differences still show via positions and local times.
- With two stops at once, an actor exempt in any stop moves; `getFrozenHitPolicy` uses the first stop that does not exempt it (relevant for a lock plus a super's Time Stop).

### Step 3: Stamp `sourceCastId` on projectiles
Depends on: Step 1
Model: sonnet
Files: `game/projectiles/Projectile.ts`, `game/managers/ProjectileManager.ts`, `game/projectiles/projectileSourceCast.test.ts` (new)

- [x] `Projectile.sourceCastId?: string` (optional config field; `toJSON` writes it only when set; `fromJSON` reads it).
  - Done.
- [x] `ProjectileManager.addProjectile`: when `this.ctx.battleRules?.activeFrameLock` is true and the projectile has no `sourceCastId`, find its source unit (`sourceUnitId`) and that unit's active cast of `sourceAbilityId` (the latest by `castTick`, then `startTime`) and stamp `castKeyOf(unitId, active)`. No cast found (fired after the cast ended, enemy-owned with no cast) = leave unset. With the rule off nothing is stamped, so saved JSON is unchanged.
  - Done: source unit via `ctx.getUnit`; latest cast by `castTick`, then `startTime`; an existing id is kept.
- [x] Test: stamped with the rule on, not stamped with it off, survives `toJSON`/`fromJSON`, two casts of the same ability get different keys.
  - Done: written, not run (also no unit / no cast, latest cast chosen).
- Verify: `game/projectiles/projectileSourceCast.test.ts`

### Step 4: Lock window resolver
Depends on: Step 1
Model: opus (interprets timing structures across many ability shapes)
Files: `abilities/activeFrameLock.ts` (new), `abilities/activeFrameLock.test.ts` (new)

- [x] `resolveActiveFrameLockWindow(ability: AbilityStatic, caster: unknown, engine: unknown): ActiveFrameLockWindow | null`. Spec precedence: `getActiveFrameLockOverride(ability.id, tags)` (tags from the ability's tag list), then `ability.activeFrameLock`, then the `default` preset. `false` or a preset with `lock: false` → null.
  - Done: `ability` is typed structurally as `ActiveFrameLockAbility` (`AbilityTimingsResolvable` + `id`, `tags?`, `activeFrameLock?`); `AbilityStatic` fits without a cast.
- [x] Derivation from the resolved intervals (use `resolveAbilityTimingEntries` and `normalizeAbilityTimingsToIntervals` from `abilities/abilityTimings.ts`, as `OrderPauseController` does):
  - Done: 1e-6 tolerance on "ends after `lastPickEnd`". Overrides look up raw entry ids first, so an id still matches after the coop tail split renames it; unknown ids are ignored. Added: a window with `openAt >= casterUntil` returns null.
  - `lastPickEnd` = the latest `end` of intervals whose `targetDef.kind === 'select'` (0 when none).
  - Strike intervals = `AbilityPhase.Active` intervals that are not selects and end after `lastPickEnd`. None → null.
  - `openAt` = max(`lastPickEnd`, earliest strike start). `casterUntil` = latest strike end.
  - `openAtIntervalId` / `casterUntilIntervalId` replace them with that interval's start / end (unknown id → ignore the override).
  - `waitForChildren` from the preset.
- [x] Export `getActiveFrameLockTags(ability)` if needed, and keep everything pure (no engine mutation).
  - Done: also exports `getActiveFrameLockTags` and `resolveActiveFrameLockSpec(ability)` returning `{ spec, source: 'default' | 'ability' | 'tuning' }` (type `ActiveFrameLockSpecSource`) for the Step 11 audit.
- [x] Tests: a plain windup → active → cooldown ability; an ability with no Active interval (null); `activeFrameLock: false`; `strikeOnly`; interval-id overrides; Rock Slide `0537` (`openAt` = `ROCK_SPIKE_AIM_END`, `casterUntil` = `ROCK_SPIKE_SLIDE_END_TIME`, `waitForChildren` true).
  - Done: written, not run. Tuning precedence is tested by `vi.mock`-ing `../balance/activeFrameLockTuning`.
- Verify: `abilities/activeFrameLock.test.ts`


Notes from Step 4 for later steps:
- Collapse (0905) strikes inside its Active `select` interval `release`, so its lock opens only after the release has fired and covers the pull/settle. The audit (Step 11) should show it; a tuning row or `openAtIntervalId` can change it.
- Combo-granted casts add a 1/60 s Active `_combo_cancel_linger` interval before cooldown. It counts as a strike (`casterUntil` one frame later), and the release lookup (Step 8) will find its `conditionalCancel`.

### Step 5: Order-pause hold and consumed decision points
Depends on: Step 1
Model: opus (pause formation and ITS interplay are sync-sensitive)
Files: `game/managers/OrderManager.ts`, `game/orderPause/OrderPauseController.ts`, `game/interaction/finalMovePause.ts`, `game/units/unitAbilityTick.ts`, `game/units/unitToJSON.ts`, `game/units/unitFromJSON.ts`, `game/orderPause/orderPauseHold.test.ts` (new)

Generic rules, with no mention of the mode beyond doc comments ("a hold is used by the Active Frame Time Lock"):
- [x] `OrderManager.shouldPauseForOrders`: return false when `this.ctx.isUnitOrderPauseHeld?.(unit.id)` (next to the `localFrozen` check).
  - Done: right after the `localFrozen` check.
- [x] `OrderPauseController.requestMidCastOrderPause`: when the unit is held, do not add the waiter. The cast keeps whatever flag the caller set; the holder re-requests the pause on release. Doc comment says so.
  - Done: early return for held units covers conditional-cancel, reaction and missing-pick requests.
- [x] `unitAbilityTick.ts`: skip the `conditionalCancel` evaluation for a cast when `active.decisionPointConsumed` is true or the unit is held (`engine.isUnitOrderPauseHeld?.(unit.id)`). The cast keeps ticking.
  - Done.
- [x] `finalMovePause.ts` (`findImpendingFinalMoveNeed`): no final-move pause for a held unit or a cast with `decisionPointConsumed`.
  - Done: returns null for a held unit or a consumed cast.
- [x] Serialize `decisionPointConsumed` (only when true) in `unitToJSON.ts`, and restore it wherever active casts are rebuilt from JSON (`unitFromJSON.ts`, or the shared path it uses).
  - Done: written only when true; restored only when exactly `true`. These are the only two places active casts go to / come from JSON.
- [x] Test `game/orderPause/orderPauseHold.test.ts`: install a stub `engine.activeFrameLockHooks` that holds one unit; an idle held unit forms no pause; a held unit's firing conditional cancel neither pauses nor sets `conditionalCancelPaused`; after the hold is removed the idle unit pauses on the next tick; `decisionPointConsumed` suppresses a conditional cancel and survives a checkpoint.
  - Done: written, not run (stub hooks, a plain and an `innateCombo: 1` probe ability, checkpoint parity).
- Verify: `game/orderPause/orderPauseHold.test.ts`, `game/conditionalCancel.test.ts`, `game/comboCancel.test.ts`, `game/interaction/finalMovePause.test.ts`

Notes from Step 5 for Step 8: while a unit is held, `requestMidCastOrderPause` drops its waiter and `shouldPauseForOrders` returns false. Flags set on a held caster (`awaitingPickLabel`, `reactionPending`) stay set with no waiter, so the release must re-request those pauses too.

### Step 6: Lobby setting, browser memory and the server latch
Depends on: none
Model: sonnet
Files: `app/js/lobbySettings/lobbySettings.ts`, `app/js/lobbySettings/rememberedLobbySettings.ts` (new), `app/js/lobbySettings/rememberedLobbySettings.test.ts` (new), `app/js/lobbySettings/lobbySettings.test.ts`, `app/js/contexts/LobbySettingsContext.tsx`, `app/js/LobbyClient.ts`, `app/js/games/minion_battles/ui/components/lobbySettings/LobbySettingsList.tsx`, `app/js/games/minion_battles/ui/components/lobbySettings/LobbySettings.test.tsx`, `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/lobbySettingsStory.tsx`, `backend/LobbySettings.php`, `backend/LobbyManager.php`, `backend/Http/Handlers/CreateLobbyHandler.php`, `backend/tests/LobbySettingsTest.php`, `backend/tests/BattleRulesLatchTest.php` (new)

- [x] TS: `LobbySettingValues.activeFrameTimeLock: boolean`; `LobbySettingDef` gains `sticky?: boolean` and `appliesFrom?: 'now' | 'nextBattle'`; new def: key `activeFrameTimeLock`, label "Active Frame Time Lock", description (one or two sentences: the battle freezes while a unit's ability plays out; then that unit picks a combo or a move), `defaultValue: false`, `sticky: true`, `appliesFrom: 'nextBattle'`.
  - Done: new def `activeFrameTimeLock` ("Active Frame Time Lock", default false, `sticky`, `appliesFrom: 'nextBattle'`); `LobbySettingDef` gained `sticky?` / `appliesFrom?`.
- [x] `rememberedLobbySettings.ts`: `readRememberedLobbySettings(): Partial<LobbySettingValues>` (sticky keys only, booleans only, tolerant of missing/corrupt localStorage) and `rememberLobbySettings(patch: Partial<LobbySettingValues>): void` (writes sticky keys only). Key `vibedarkness.lobbySettingDefaults.v1`.
  - Done: `readRememberedLobbySettings` / `rememberLobbySettings`, key `vibedarkness.lobbySettingDefaults.v1`, sticky booleans only, tolerant of missing/corrupt/throwing storage.
- [x] `LobbySettingsContext`: when the host saves a patch successfully, call `rememberLobbySettings(patch)`.
  - Done: a successful host save calls `rememberLobbySettings(patch)`.
- [x] `LobbyClient.createLobby`: send `initialSettings` = `readRememberedLobbySettings()` when non-empty (keep `copySettingsFromLobbyId` as today).
  - Done: `createLobby` sends `initialSettings` when the remembered set is non-empty.
- [x] `LobbySettingsList`: rows whose def has `appliesFrom: 'nextBattle'` show a short hint ("Takes effect from the next battle") when shown in battle (the `LobbySettingsSection` used by the battle Options card). Extend the Storybook entry with a control for the new value.
  - Done: `LobbySettingsRows` takes `inBattle`; `LobbySettingsSection` appends `NEXT_BATTLE_HINT` ("Takes effect from the next battle.") to next-battle rows. Storybook gained `activeFrameTimeLock` and `inBattle` controls.
- [x] PHP `LobbySettings::DEFAULTS` gains `'activeFrameTimeLock' => false`.
  - Done.
- [x] `CreateLobbyHandler`: read `initialSettings` (array, optional), apply it to the new lobby through a new `LobbyManager::applyInitialLobbySettings(string $lobbyId, array $patch): void` (uses `LobbySettings::applyPatch` on the defaults; written as revision 1 like `copyLobbySettings`; invalid patch ignored), then `copyLobbySettings` as today so a copy wins.
  - Done: `LobbyManager::applyInitialLobbySettings` writes revision 1 only for a valid patch that differs from the defaults. `CreateLobbyHandler` applies `initialSettings` only when not copying; a copy wins.
- [x] `LobbyManager`: `ensureBattleRules(array &$gameState, string $lobbyId)` called right next to `ensureBattleSeed` (same condition: the merged phase left `character_select`). Only when `battleRules` is missing: `$gameState['battleRules'] = ['activeFrameLock' => (bool) <lobby setting activeFrameTimeLock>]`. Add `'battleRules'` next to `'battleSeed'` in the carried-key list around `LobbyManager.php:1441`, and clear or keep it wherever `battleSeed` is cleared or kept (mirror the seed's lifecycle exactly).
  - Done: `ensureBattleRules` is called wherever `ensureBattleSeed` is (leaving character select, and `resetMinionBattleMissionAfterStory`); `battleRules` sits beside `battleSeed` in the carried-key list.
- [x] Tests: `rememberedLobbySettings.test.ts`; `lobbySettings.test.ts` (new key parsed, default false); `LobbySettings.test.tsx` (hint shown for the new row in battle); PHP `LobbySettingsTest.php` (new default, patch) and new `BattleRulesLatchTest.php` (standalone script like the others: `initialSettings` applied, copy wins, `battleRules` written once from the setting when leaving character select and not overwritten later).
  - Done: tests written (not run). Both PHP scripts pass. Orchestrator note: `LobbySettingsContext.test.tsx` needed `activeFrameTimeLock: false` in its snapshot helper for tsc; fixed by the orchestrator.
- Verify: `app/js/lobbySettings/rememberedLobbySettings.test.ts`, `app/js/lobbySettings/lobbySettings.test.ts`, `app/js/games/minion_battles/ui/components/lobbySettings/LobbySettings.test.tsx`, `app/js/contexts/LobbySettingsContext.test.tsx`; `php backend/tests/LobbySettingsTest.php`, `php backend/tests/BattleRulesLatchTest.php`

### Step 7: Latch the rule into the engine
Depends on: Step 1
Model: sonnet
Files: `game/sessionLoad.ts`, `game/BattleSession.ts`, `game/engineSerialization.ts`, `api/types.ts`, `testing/harness/buildTinyBattleEngine.ts`, `game/battleRulesLatch.test.ts` (new)

- [x] `api/types.ts`: the game payload gains `battleRules?: { activeFrameLock?: boolean }` next to `battleSeed`.
  - Done.
- [x] `sessionLoad.ts` fresh-battle path: set `engine.battleRules = parseBattleRules(<the payload battleSeed comes from>.battleRules)` right after `prepareForNewGame` and before `mission.initializeGameState` (player spawn reads it in Step 9). Do the same in `BattleSession.ts`'s other init path that reads `init?.battleSeed`.
  - Done: `loadSession` sets `engine.battleRules = parseBattleRules(battleRules ?? snapshotRecord?.battleRules)` after `prepareForNewGame`; `BattleSessionLoadArgs.battleRules?` added and `loadFreshMission` passes `init?.battleRules`. `battleBootstrap.ts` passes the whole payload as `initialSnapshot`, so the snapshot fallback covers it.
- [x] `engineSerialization.ts`: `toJSON` writes `battleRules` only when `!isDefaultBattleRules`; `fromJSON` restores `parseBattleRules(data.battleRules)`.
  - Done: written only when non-default; restored before `enemyScalingPlayerCount`. Snapshot resync goes through `fromJSON`, so it needs no change.
- [x] `buildTinyBattleEngine`: optional `battleRules?: Partial<BattleRules>` option applied before units spawn.
  - Done: applied right after `prepareForNewGame`, before spawns.
- [x] Test: default rules omitted from JSON; on rules round-trip; harness option sets them; payload parsing.
  - Done: written, not run (also checks `prepareForNewGame` resets the rules).
- Verify: `game/battleRulesLatch.test.ts`

### Step 8: The lock controller and release pause
Depends on: Step 2, Step 3, Step 4, Step 5, Step 7
Model: opus (new deterministic engine subsystem, serialization, pause interplay)
Files: `game/activeFrameLock/ActiveFrameLockController.ts` (new), `game/activeFrameLock/lockRelease.ts` (new), `game/activeFrameLock/AGENTS.md` (new), `game/activeFrameLock/ActiveFrameLockController.test.ts` (new), `game/activeFrameLock/activeFrameLockCheckpoint.test.ts` (new), `abilities/activeFrameLockTypes.ts`, `game/GameEngine.ts`, `game/engineSerialization.ts`, `game/EventBus.ts`

- [x] **Lifecycle:** `GameEngine` creates the controller (and sets `activeFrameLockHooks`) when `battleRules.activeFrameLock` is true: lazily on the first tick, and on `fromJSON` when the rule is on. Reset on `prepareForNewGame`. Subscribe to EventBus once per engine (no duplicate listeners after a restore).
  - Done: private controller + `engine.activeFrameLock` getter + `restoreActiveFrameLock(data)`; `prepareForNewGame` disposes it before `registerCoreEventListeners`, which re-subscribes with stable handlers.
- [x] **Hook:** `controller.update()` runs in `GameEngine.tickLevelEventsAndUnits` right after `unitManager.gameTick(...)` and before the `isITSPreviewComplete` check and `scheduleParallelPauseAfterUnitTick`. Measure it with `tickPerformanceTracker`.
  - Done: measured under `PERF_ENGINE_ACTIVE_FRAME_LOCK = 'activeFrameLock'` (exported from the controller; `tickPerformanceTracker.ts` was outside the step).
- [x] **Eligible casters:** alive, `isPlayerControlled()`, units a player gives orders to (not pets, summons or AI-controlled allies; use the existing predicates on `Unit`), not `localFrozen`, with an active cast whose `castKeyOf` is not in `lockedCastKeys` and whose `resolveActiveFrameLockWindow` is non-null. Cast elapsed via `getCastElapsed(unit, active, engine)`.
  - Done (`isActiveFrameLockCasterUnit`): also skips casts waiting on a decision; null-window casts are locked at once so the resolver isn't re-run.
- [x] **Open** (no lock open): openers = eligible casts with `openAt <= elapsed < casterUntil`, sorted by (ownerId, unitId). Share: other eligible casts with `0 < openAt - elapsed <= ACTIVE_FRAME_LOCK_SHARE_WINDOW_SECONDS` join as casters. `engine.startTimeStop({ sourceActorId: first opener, durationTickSeconds: ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS, exemptActorIds: all casters, frozenHitPolicy: 'immediate' })`. Add every caster's cast key to `lockedCastKeys`. Emit `active_frame_lock_started { timeStopId, casterIds, gameTick }` (new event in `EventBus.ts`). A cast that skipped past its whole window without locking is added to `lockedCastKeys` too.
  - Done: projectiles the casts already fired join on the open tick.
- [x] **Grow and shrink** (lock open, each tick): a caster is done when dead, its cast is gone, or `elapsed >= casterUntil`. Then `removeTimeStopExempt`. Children = active projectiles whose `sourceCastId` is a caster's cast key, exempt while active. Struck units are units hit during the lock by a caster or a child (EventBus `projectile_hit` via the projectile's `sourceCastId`, `attack_hit` / `damage_taken` with a caster as `sourceUnitId`). Each is exempt while settling (`isInKnockback()`, hover flight, lifted, or a hit-stun buff); removed otherwise.
  - Done: exempt set synced each tick, removals first then adds in a fixed order; settling = knockback, hover flight, lifted, hit-stun.
- [x] **Close:** when the Time Stop is gone (cap reached), or every caster is done and no child or struck unit is still exempt (children of `waitForChildren: false` casts are not waited for). `endTimeStop`, emit `active_frame_lock_ended { timeStopId, casterIds, reason: 'settled' | 'cap', gameTick }`, **clear the open-lock state first** (so `isOrderPauseHeld` is false for the casters; a held unit's pause request is dropped, see the Step 5 notes), then run the release (`lockRelease.ts`). All of it happens before `scheduleParallelPauseAfterUnitTick` in the same tick, so the pause forms this tick.
  - Done: open state cleared first, then `endTimeStop`, the event, and the release, all before the pause is scheduled.
- [x] **Release** (`lockRelease.ts`), per caster still alive: if its cast is still active, find the first interval ending after `openAt` that has a `conditionalCancel` and resolve it with `resolveFiringConditionalCancel` (`game/units/unitAbilityQueries.ts`). If a def fires, set `conditionalCancelPaused`, `conditionalCancelTagFilter`, `conditionalCancelFollowUp` exactly as `unitAbilityTick.ts` does; otherwise set `conditionalCancelPaused = true` with `conditionalCancelTagFilter = [ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG]`. Always set `decisionPointConsumed = true`, then `engine.requestConditionalCancelPause(unit)`. A caster whose cast already ended gets `engine.requestConditionalCancelPause(unit)` too, so it is a waiter at the same pause (any order is valid for it). A caster with `awaitingPickLabel` or `reactionPending` set during the hold also gets its pause re-requested.
  - Done: a cast still waiting on a pick or reaction keeps that decision; every living caster is a waiter, in ownerId/unitId order.
- [x] **Hooks:** `isLockOpen`, `isLockMember` (current exempt ids of the lock's stop), `isOrderPauseHeld` (caster of the open lock).
  - Done.
- [x] **Serialization:** `toJSON(): SerializedActiveFrameLockState | null` (null when no lock is open and `lockedCastKeys` is empty) written by `engineSerialization.ts` only when non-null; restored on `fromJSON`. Prune `lockedCastKeys` of casts no longer active each tick. Extend the contract types in `activeFrameLockTypes.ts` only if needed.
  - Done: restored right after `battleRules` in `deserializeEngine`; the waiter merge and inference there also skip held units (no effect with the rule off). Added `SerializedActiveFrameLockCaster` and `ActiveFrameLockEndReason` types; JSON shape unchanged.
- [x] `game/activeFrameLock/AGENTS.md`: what the folder owns, the isolation rules, the tick position, open/grow/close/release, and pitfalls.
  - Done.
- [x] Tests (`buildTinyBattleEngine` with `battleRules: { activeFrameLock: true }`):
  - Done: written, not run.
  - `ActiveFrameLockController.test.ts`: Rock Slide (`0537`) into two enemies and a walking enemy off the lane. The walker does not move while the lock is open; the rock moves; struck enemies move while knocked back, then freeze; the caster freezes after `casterUntil`; the lock closes after the rock stops; a pause forms with the caster as waiter and `conditionalCancelPaused`; Wait resumes and the cast's cooldown runs. Shared lock: a second player's probe cast with `openAt` 0.05 s behind joins; one 0.5 s behind freezes and gets its own lock later. Cap: a child that never settles closes the lock at the cap. Caster death mid-lock. Rule off: no controller, the walker keeps moving.
  - `activeFrameLockCheckpoint.test.ts`: `toJSON` → `fromJSON` mid-lock, then both runs reach the same fingerprints and the same release pause.
- Verify: `game/activeFrameLock/ActiveFrameLockController.test.ts`, `game/activeFrameLock/activeFrameLockCheckpoint.test.ts`

Notes from Step 8:
- Struck **player** units are held too (`isOrderPauseHeld`), so a friendly-fire victim can't form a pause between settling and freezing; at release they join the pause if alive, able to act and without a pending order.
- Units struck in the projectile phase become members one tick after the hit (deterministic).
- Summons made during a lock are not members (known gap, in AGENTS.md).
- Game time stops during a lock: time a cast with `getCastElapsed`, not `engine.gameTime - start`.
- For Step 10: the controller exposes `openTimeStopId` and `openCasterIds`, reachable via `engine.activeFrameLock`.

### Step 9: Rule-scoped tuning at spawn
Depends on: Step 1
Model: sonnet
Files: `storylines/playerCharacterSpawn.ts`, `balance/activeFrameLockTuning.ts`, `balance/activeFrameLockTuning.test.ts` (new)

- [x] In `playerCharacterSpawn.ts`, after `unit.abilityModifiers = computeAbilityModifiersFromResearch(...)` and before `applyAbilityResearchModifiersToRuntime`: when `engine.battleRules.activeFrameLock`, merge each ability's `getActiveFrameLockModifiers(abilityId, tags)` into `unit.abilityModifiers[abilityId]` with `mergeAbilityModifierInto` (`app/js/researchTrees/abilityModifierMerge.ts`).
  - Done: loops `expandAbilityIdsForResearchModifiers(unit.abilities)`, tags from `getAbilityTagsForId`, merge starts from `{}` so rows are never mutated.
- [x] Add a test-only override to the tuning file (`setActiveFrameLockTuningForTest(rows | null)`) so tests can inject rows; the shipped table stays empty.
  - Done: lookups read injected rows when set; exports unchanged (Step 4's `vi.mock` still fits).
- [x] Test: a row by id and by tag applies only with the rule on; no rows = no change.
  - Done: written, not run. Risk: the tag case assumes the `[CommandCore, '002']` hero has a tagged ability; pick other equipment if it fails.
- Verify: `balance/activeFrameLockTuning.test.ts`

### Step 10: Show the lock on screen
Depends on: Step 8
Model: sonnet
Files: `game/activeFrameLock/lockPresentation.ts` (new), `game/activeFrameLock/lockPresentation.test.ts` (new), `game/GameRenderer/renderers/UnitRenderer.ts`, `game/GameRenderer/renderers/ProjectileRenderer.ts`, `game/GameRenderer/renderers/HudEffectLayer.ts`, `ui/components/BattleTimeline.tsx`, plus the component that titles the Combo decision pause (find it from `conditionalCancelPaused` in `ui/`; no other step touches battle UI)

- [x] `lockPresentation.ts`: pure helpers: `isFrozenByLock(engine, actorId)` (lock open and not a member), `isLockReleaseDecision(active)` (`conditionalCancelPaused && decisionPointConsumed`), and the tint constants.
  - Done: `isLockOpen`, `isFrozenByLock`, `lockTintFor`, `lockRowOpacity`, `isLockReleaseDecision`, `isNoFollowUpFilter`, `isLockMoveOnlyRelease`, `stepVignetteLevel`; reads only `engine.activeFrameLockHooks`, so nothing is tinted with the rule off.
- [x] Units and projectiles frozen by a lock get a cool grey tint; members keep full colour.
  - Done: `UnitRenderer` sets `visual.tint = lockTintFor(...)`; `ProjectileRenderer.render` takes an optional 4th `isFrozenByLock` callback (wired by Step 13 in `GameRenderer.ts`).
- [x] A light vignette while a lock is open, from `active_frame_lock_started` / `ended` (see the `hud-effects` skill).
  - Done inside `HudEffectLayer` (not a `HudEffect` subclass, `hudEffects.ts` was outside the step): eases on wall-clock time so it runs through pauses; reads lock state on engine change so a restored battle shows it.
- [x] `BattleTimeline.tsx`: dim rows of units frozen by the lock and show a small "Time lock" label while it is open.
  - Done: frozen rows at 0.45 opacity in rail and strip; "Time lock" badge in the rail header and as the first strip row.
- [x] The Combo decision prompt reads "Lock released: pick a combo or a move" for a release decision (and lists no ability when the filter is `ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG`).
  - Done in `ui/pages/battlePhase/BattleAbilityBar.tsx`: plaque "Lock released", tooltip "Lock released: pick a combo or a move" (+ "no combo is available: move or Wait" for the move-only filter). Gap: a caster whose cast already ended shows the normal "Your Turn".
  - Changed 2026-12-21: the release has no label of its own. A release offering a Combo reads as the ordinary Combo pause; a move-only release (`isLockMoveOnlyRelease`) reads as the move pause plane (Choose Move plaque, Move Pass, hand prompt). Terrain tiles stay clickable at a release, as at every Combo decision (`canSelectTile`).
- [x] Test the pure helpers.
  - Done: written, not run.
- Verify: `game/activeFrameLock/lockPresentation.test.ts`

### Step 11: Lock-length audit in the Storybook
Depends on: Step 4
Model: sonnet
Files: `abilities/activeFrameLockAudit.ts` (new), `abilities/activeFrameLockAudit.test.ts` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/activeFrameLockAuditStory.tsx` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.ts`

- [x] `buildActiveFrameLockAudit(): ActiveFrameLockAuditRow[]` over every ability a player card uses (from the card registry): id, name, `openAt`, `casterUntil`, caster seconds, `waitForChildren`, where the spec came from (default / ability / tuning), and `flag: 'long' | 'none' | null` (`long` when caster seconds > 1.0).
  - Done: one row per distinct ability in `CARD_DEF_MAP` (enemy cards included: the registry has no player-only marker); `flag` threshold `ACTIVE_FRAME_LOCK_LONG_CASTER_SECONDS` = 1.0; resolved with no caster/engine, so caster-dependent timings show base values. Also exports `auditActiveFrameLockAbility(id)`.
- [x] A Storybook entry "Active Frame Lock audit" showing the table sorted by caster seconds, with a `flag` filter control (URL parameter), per `Ideas/storybook/AGENTS.md`.
  - Done: entry id `active-frame-lock-audit` under "Ability effects", longest first; URL controls `flag` (all / long / none / unflagged) and `ability` search. `storybook/AGENTS.md` entry list not updated (outside the step's files).
- [x] Test: Rock Slide row values; rows are unique by id.
  - Done: written, not run.
- Verify: `abilities/activeFrameLockAudit.test.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.test.tsx`

### Step 12: AbilityTest scenarios and the off-mode guard
Depends on: Step 8
Model: sonnet
Files: `testing/scenarios/general/activeFrameLock.ts` (new), `testing/scenarios/registry.ts`, `game/activeFrameLock/offModeGuard.test.ts` (new)

- [x] Scenarios (section "Active Frame Time Lock", pattern: `testing/scenarios/general/timeDilation.ts`): (a) Rock Slide with the rule on: a walking enemy stays put during the lock, struck enemies are knocked back, the lock closes, the release pause auto-Waits (default `onConditionalCancelPause`) and the battle continues; (b) the same with the rule off: the walker moves during the punch; (c) shared lock: two player casters 0.05 s apart release at one pause. Register them in `registry.ts`.
  - Done: `ACTIVE_FRAME_LOCK_SCENARIOS` (`active_frame_lock_rock_slide`, `active_frame_lock_off_rock_slide`, `active_frame_lock_shared`), section "Active Frame Time Lock" added to `GENERAL_GROUP_ORDER`. (c) overrides `onConditionalCancelPause` to answer every waiter and resume, because the runner's default auto-Wait answers one waiter per tick and never resumes with two.
- [x] `offModeGuard.test.ts`: a Rock Slide cast with the rule off: no controller, `engine.toJSON()` has no `battleRules` / `activeFrameLock` keys, projectile JSON has no `sourceCastId`, the `timeManager` stays default, and no `active_frame_lock_*` or `time_stop_*` events fire.
  - Done: checked every tick (no controller/hooks, no hold, default time manager, no new JSON keys, no `sourceCastId`), no lock or time-stop events, and a cast plus a live rock were seen (not vacuous).
- Verify: `game/activeFrameLock/offModeGuard.test.ts`; scenarios via `npm run test:sim`

### Step 13: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9, Step 10, Step 11, Step 12
Model: opus (fixes failures across steps)
Files: any file of the step that owns a failure; `docs/ideas/plans/0017_2026-12-20_active-frame-time-lock.md`; `app/js/games/minion_battles/game/AGENTS.md`; `app/js/games/minion_battles/game/GameRenderer/GameRenderer.ts`; `app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`

- [x] Run every `Verify:` test file above in one `npx vitest run --project unit <files…>` call, plus the existing suites named there; run both PHP scripts; then `npm run test:sim`. Fix failures in the owning step's files.
  - Done: 23 unit files (284 passed, 3 skipped) after three test/scenario fixes (no engine fix needed); both PHP scripts pass; `npm run test:sim` 220 tests with only `pet_displacement_strike_clones_hunt` and `pet_displacement_clone_finishes_cast` red, which fail the same way on a clean `HEAD` worktree (pre-existing). Note: the `test:sim` script exits 0 even with failures. Orchestrator re-ran the 7 core lock files: 46/46 pass.
- [x] `npx tsc --noEmit` and `npm run lint:changed` clean.
  - Done: both exit 0.
- [ ] Manual check in the browser (dev server, two players if possible; one is enough for the basics): the toggle shows on Prepare and in the battle Options card (with the next-battle hint); a new lobby starts with it on after turning it on; in a battle, Rock Slide freezes everything but the punch, the rock and knocked enemies; the release pause offers move / Wait; with the toggle off nothing changes.
  - Partly done: the toggle and the in-battle hint were checked in the Storybook (`lobby-settings?inBattle=1`) and the audit entry renders. Not yet checked in a live battle (needs a signed-in lobby with a Rock Slide character); the headless scenarios cover the lock itself.
- [x] Wire the projectile lock tint: in `app/js/games/minion_battles/game/GameRenderer/GameRenderer.ts` (~line 469) pass a 4th argument `(id) => isFrozenByLock(engine, id)` to `projectileRenderer.render(...)`, importing from `game/activeFrameLock/lockPresentation`.
  - Done.
- [x] Link the new docs: a row for `game/activeFrameLock/AGENTS.md` in `game/AGENTS.md`, and the `active-frame-lock-audit` entry in `app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md` if it lists entries.
  - Done: `game/AGENTS.md` (subsystem guide + `battleRules.ts` key-file row) and `Ideas/storybook/AGENTS.md` (audit entry).
- [x] Mark the implemented P0 and P1 items `[x]` in browser plan 0017 (P1.1's separate `test:sim:aftl` script was not needed: the scenarios run in `npm run test:sim`; say so in the item).
  - Done: P0.1–P0.8 and P1.1–P1.3 marked with a short **Done** note each (P0.4 is projectiles only; P0.8 gaps: no sound sting, no lock span on the caster's timeline row, no Storybook locked state, "Your Turn" for a caster whose cast already ended; P1.1 no separate script and no rule toggle on the Ability Test page; P1.3 children tail not computed).
- Verify: all of the above

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 6 | Contracts; lobby/server work touches no engine file |
| 2 | Steps 2, 3, 4, 5, 7, 9 | Independent engine pieces on disjoint files (only Step 2 edits `GameEngine.ts`) |
| 3 | Steps 8, 11 | Controller needs 2, 3, 4, 5, 7; audit needs 4 |
| 4 | Steps 10, 12 | Presentation and scenarios need the controller |
| 5 | Step 13 | Final verification |

## Agent Instructions

This plan is executed by `/jp-implement-plan` (see `.claude/skills/jp-implement-plan/SKILL.md`; don't restate it here). The invoking agent is the **orchestrator only**: it runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`), owns this plan file (it checks items off from the workers' reports), checks each wave, and reports completion to the user. Each worker implements exactly one step, edits only its step's files, **does not edit this plan file**, reports a one-line summary per item, and **stops without spawning agents**.

Verification cadence:
- **Per step:** write the step's tests but **do not run Vitest**. Run ESLint on your own files, and `npx tsc --noEmit` when the step crosses an interface boundary (judge only errors in your files; other workers may be mid-edit).
- **Between waves:** the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit` once all workers have stopped.
- **Final step:** Step 13 runs every test once, then `npm run test:sim`. Never `npm run test:all`.

Read first: `app/js/games/minion_battles/AGENTS.md` ("Build the engine, not the feature"), `game/time/AGENTS.md`, and browser plan 0017. Project skills: `time-dilation`, `game-engine`, `game-sync-data-flow`, `editing-card-behaviour`, `ability-tests`, `hud-effects`, `editing-and-creating-components`, `scoped-testing`. Commit only your own files by path (see `CLAUDE.md`); the orchestrator commits, workers do not.
