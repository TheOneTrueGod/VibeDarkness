# Active Frame Time Lock

An experimental way to play: when a player unit reaches the active frames of an ability, everything else in the battle freezes while the interesting part of the turn plays out (the punch, the rock flying, enemies knocked away). Then the caster gets a combo or move pause, and the battle resumes. It is a per-lobby toggle like "Direct orders": off by default, and once a host turns it on, new lobbies they make in that browser start with it on. This plan keeps the mode separate from the base game, so we can switch between the two and keep developing the engine while we try it out. Related: the multiplayer feel plan [0016](plan:0016).

- **Low:** a few changes to a few files.
- **Medium:** overhauls a small subsystem.
- **Large:** touches many parts of the code and likely needs a data migration.

Baseline: written against `master` on 2026-12-20 (after `61dc440d`). The decisions were answered the same day and are written into the items. Lobby settings exist with one key (`meshOrders`, "Direct orders"). Time Stop, hitstop and hitstun exist (`game/time/`). The Combo decision pause and "Pause for final move" exist (`game/interaction/finalMovePause.ts`).

---

## How it plays {section}

Rock Slide (`0537`, called "Rock Spike" in code) as the worked example:

- **Card pause.** The player picks Rock Slide. Today, the ITS preview already collects both picks (rock tile, then direction) before Continue.
- **Windup runs in normal time.** Enemies, teammates and projectiles keep moving while the spell circle charges.
- **Lock.** When the cast enters its active frames, the world freezes. Only the caster, the rock it launches and the units the rock hits keep moving. The punch plays, the rock flies, and hit enemies take damage and fly sideways.
- **Release pause.** When the rock comes to rest, the caster gets one decision: a Combo follow-up if one is available, a move point, or Wait.
- **Resume.** The battle runs again and the caster's cooldown plays out in normal time.

> [!DIAGRAM] aftl-rockslide-timeline
> Rock Slide's real numbers. With the mode off, enemies keep moving through the whole punch. With it on, the 1.2 s from the charge to the rock landing play while everyone else waits. The line moving across the lower panel is the current moment.

> [!DIAGRAM] aftl-lock-field
> The same turn on the field (loops). The status line at the top shows which state the battle is in.

**Findings that shape the design**

- **The engine can already freeze the world.** `engine.startTimeStop` sets world pace to 0 and lets listed actors keep acting. Frozen units hold their orders, never become pause waiters, store knockback until they thaw, and still take damage. Frozen projectiles do not move. The tick rate never changes, so BattleNet needs nothing: the lock is ordinary deterministic engine state.
- **What it lacks:** the exempt list is fixed when the stop starts, and the length is a fixed tick-time duration, capped at `MAX_TIME_STOP_TICK_SECONDS` (5 s). The lock needs actors to join mid-stop (the rock, each enemy it hits) and an end that depends on what is still happening.
- **The combo and move pause already exist, at a different moment.** A Combo decision (`conditionalCancel`) fires when the window that hands over to the final cooldown closes. "Pause for final move" is a preview-only pause at that same point, and the move it collects is carried in the order. Rock Slide's hand-over is at 1.0 s, but its rock lands at about 1.6 s. The mode needs this decision point moved to the end of the lock.
- **Active-frame data is uneven.** Interactive picks are tagged `AbilityPhase.Active` (Rock Slide's 2-tick `pickRock` at t = 0), and Rock Slide's cooldown starts while its rock is still flying. So the lock window cannot simply be "Active intervals"; it needs a rule (P0.5).
- **Direct orders and this mode are different kinds of setting.** Direct orders only picks a network path, so `BattleNet` reads it live and it can flip at any time. This mode changes the simulation, so every client, checkpoint, replay and late joiner must agree on it.

## How it stays separate from the base game {section}

- **One rule, latched into engine state** at battle start (like `enemyScalingPlayerCount`), never read from React or the lobby while the battle runs. Changing the setting mid-battle applies from the next battle.
- **One controller owns the mode** (`game/activeFrameLock/`). It is only created when the rule is on. No ability, manager or renderer checks the rule.
- **Everything else is a generic engine piece** that the controller drives and that is useful without the mode: a growable Time Stop, cast ids on what a cast creates, a movable cast decision point, and tuning scoped to a rule.
- **Off means byte-identical.** With the rule off, no new JSON fields are written and fingerprints match today's (a guard test, like the time system's pace-1 rule). Engine work on the base game cannot break because of the mode, and the mode's tests run separately.
- **Balance lives in one table per mode**, applied through the same pipeline as research modifiers, never as `if (lockMode)` in card code.

> [!DIAGRAM] aftl-isolation
> The red box is the only code that knows the mode exists. The green pieces extend systems that already exist.

---

## P0: Build the mode

### [x] P0.1 Add the lobby setting and remember it in the browser
**Complexity:** Low (one setting in the TS and PHP lists, a stored value, and an optional field on lobby creation). **Helps:** any future setting that should follow the host.
- **Done** (`docs/plans/active-frame-time-lock.md` Step 6): sticky setting, `rememberedLobbySettings.ts`, `initialSettings` on create (a copy wins), and a "Takes effect from the next battle" hint in battle. The server also latches `battleRules` into the game state when the lobby leaves character select.

- Add `activeFrameTimeLock` to `LOBBY_SETTING_DEFS` (`app/js/lobbySettings/lobbySettings.ts`) and `LobbySettings::DEFAULTS` (`backend/LobbySettings.php`), default `false`, label "Active Frame Time Lock". `LobbySettingsList` draws a row for every def, so the Prepare screen and the battle Options card get the toggle with no UI work.
- **Finding:** settings already carry over into the next mission's and retry lobbies (`copyLobbySettings`, `copySettingsFromLobbyId` in `useNextMissionHandoff.ts`). A lobby made from scratch starts from `DEFAULTS`.
- **Decided: remember it in the browser.** Add `sticky?: boolean` to `LobbySettingDef`. When the host changes a sticky setting, the client also saves it in localStorage (the `storedToggle.ts` pattern). `LobbyClient.createLobby` sends the remembered sticky values as `initialSettings`, and `CreateLobbyHandler` applies them with `LobbySettings::applyPatch`. A copied source lobby (next mission, retry) still wins. Turning the mode off is remembered too. Direct orders can opt in later with `sticky: true`.

> [!DIAGRAM] aftl-sticky-setting

> [!DETAILS] Technical details
> - TS: `LobbySettingDef.sticky`; a small `rememberedLobbySettings.ts` (read, write, keyed by setting) used by `LobbySettingsContext`'s save path and by `LobbyClient.createLobby`. Every create path (`useMissionStart.ts`, `useNextMissionHandoff.ts`) goes through `createLobby`, so they all pick it up.
> - PHP: `CreateLobbyHandler` reads `initialSettings`, applies it after `createLobby` and before `copyLobbySettings`, so a copy overrides it. `LobbyManager` writes it as revision 1, like `copyLobbySettings`.
> - Tests: `backend/tests/LobbySettingsTest.php` (the new key; `initialSettings` applied; copy wins), `lobbySettings.test.ts` (parse with and without the key), a test for the remembered values, and the `lobbySettingsStory` Storybook entry gets the new row.

### [x] P0.2 Latch the rule into the battle
**Complexity:** Medium (a new serialized engine field, set at mission start and read by the controller). **Prerequisite for P0.6.**
- **Done** (Steps 1, 7): `game/battleRules.ts`; the server writes `battleRules` beside `battleSeed` and `sessionLoad.ts` reads it at battle start, so it is not read from `BattlePhase.tsx`. Serialized only when non-default.

- Add `GameState.battleRules: BattleRules` (`{ activeFrameLock: boolean }`, open for later rules) next to `enemyScalingPlayerCount`, which is the model: set once at mission start in `BaseMissionDef.ts` / `placeMissionSpawns.ts`, serialized in `SerializedGameState`, restored in `engineSerialization.ts`.
- The host reads the lobby setting when it builds the starting snapshot (`BattlePhase.tsx` already reads `useLobbySettingsOptional()` for Direct orders) and writes the rule into it. Joiners, checkpoints, replays and the Ability Test runner all get it from the snapshot.
- Serialize `battleRules` only when it differs from the default, so off-mode JSON and fingerprints stay unchanged.

- **Decided: battle start only.** The Options card row still works mid-battle, but its hint says the change applies from the next battle. Nothing needs syncing during a battle.

### [x] P0.3 Let actors join and leave a Time Stop while it runs
**Complexity:** Medium (TimeManager, two engine methods, events, tests). **Helps:** any future time-stop ability whose thrown objects should keep moving.
- **Done** (Step 2): `addTimeStopExempt` / `removeTimeStopExempt` and `time_stop_exempt_changed`; the lock uses a 4 s capped stop that it ends itself. Tests in `game/time/timeStopExempt.test.ts`.

- `engine.addTimeStopExempt(stopId, actorId)` and `removeTimeStopExempt(stopId, actorId)`, plus an "ends when ended" stop that has no fixed duration (still capped as a safety net). The lock keeps its own shorter cap (proposed 4 s of tick time).
- Membership changes are made in tick order from engine events, so they are deterministic. They are saved through the existing `TimeManager` JSON.
- Keep the time system's rules: frozen hits stay `'immediate'`, hitstop and hitstun still freeze exempt bodies, and a thawed unit releases stored knockback.

> [!DETAILS] Technical details
> - `game/time/TimeManager.ts` (`timeStops[].exemptActorIds` becomes mutable through methods only; `getStepRate` unchanged), `GameEngine.startTimeStop` / `endTimeStop`, new `time_stop_exempt_changed` event.
> - Check `localFrozen` round-trips when a unit leaves the exempt set mid-tick (the pitfall in `game/time/AGENTS.md`: waiter inference after `fromJSON` reads it).
> - Tests in `timeStop.test.ts`: join mid-stop, leave mid-stop, checkpoint restore mid-stop with a changed set, knockback stored then released.

### [x] P0.4 Record which cast made each projectile and hit
**Complexity:** Low (a field stamped at spawn and on hit events). **Helps:** the combat log, Ability Tests, and per-cast hit rules such as Impact Wall's "strike each unit once per volley".
- **Done** (Step 3), narrower than proposed: `sourceCastId` (`castKeyOf`) is stamped on projectiles only, and only with the rule on. The controller maps hits to casts through it.

- **Finding:** projectiles carry `sourceUnitId` and `sourceAbilityId` only, so two casts of the same ability cannot be told apart, and a knockback does not say which cast caused it.
- **Proposal:** stamp the `ActiveAbility`'s instance id as `sourceCastId` on projectiles launched by cast behaviours (`ProjectileLaunchBehaviour`, held projectiles) and on the hit and knockback events. Serialize it only when set.

### [x] P0.5 Work out each ability's lock window from its timings
**Complexity:** Medium (one resolver, a small spec type with presets, tests across ability shapes).
- **Done** (Step 4): `abilities/activeFrameLock.ts`, presets in `activeFrameLockTypes.ts`; the interval-id overrides are `openAtIntervalId` / `casterUntilIntervalId`.

- A pure `resolveActiveFrameLockWindow(intervals, ability)` in `abilities/activeFrameLock.ts`:
  - **Opens** at the first Active interval after the cast's last interactive pick (for a plain windup → active → cooldown ability, the start of its active frames).
  - **The caster moves** until its last Active interval ends, then holds still (frozen) for the rest of the lock.
  - **The lock holds** while the cast's children are busy: its projectiles are in flight, or units it hit are in knockback or hitstun. It also ends if the caster dies or is interrupted, or at the cap.
- An optional `activeFrameLock?: ActiveFrameLockSpec | false` on `AbilityStatic`, with named presets in `ACTIVE_FRAME_LOCK_PRESETS`: `default` (as above), `strikeOnly` (no wait for children), `none` (never locks: channels, auras, casts you walk through such as Spirit Storm `0713`), and `from` / `until` interval ids for odd shapes. No per-ability code.
- **Finding:** in code, Rock Slide picks its rock at t = 0, before the windup, and its direction after the windup. The window rule above opens after the last pick, so the lock works without changing the card.

> [!DIAGRAM] aftl-lock-window

- **Decided: keep the card as it is.** The rock is picked with the card and the direction after the windup; the lock covers everything after the last pick.

### [x] P0.6 Build the lock controller
**Complexity:** Large (new engine subsystem, wired into the tick, serialized, in preview and committed runs). **Needs:** P0.2–P0.5.
- **Done** (Step 8): `game/activeFrameLock/ActiveFrameLockController.ts`, owned by `GameEngine`, with checkpoint tests. Known gap: summons made during a lock are not members.

- `ActiveFrameLockController` in `game/activeFrameLock/`, owned by `GameState` and created only when `battleRules.activeFrameLock` is on. It is the only place that knows the mode.
- Each tick, after the unit ability step:
  - **Open** a lock when a player-controlled unit enters its window: a Time Stop with the caster exempt.
  - **Share it** with teammates whose casts are close behind (decided): a player unit whose windup ends within `ACTIVE_FRAME_LOCK_SHARE_WINDOW` cast seconds (0.1 s) of the lock opening keeps winding up and joins the same lock. A unit further back freezes with the world and gets its own lock later.
  - **Add** each cast's children as they appear (projectiles with its `sourceCastId`, units it hits), and **remove** each when it settles. Each caster freezes when its own active frames end (decided), so its cooldown runs after the lock in normal time.
  - **Close** the lock when no caster in it is still acting and no child is left (a caster that dies or is interrupted just leaves), or at the cap. Then set up the release pause for every caster in it (P0.7).
- **What freezes:** world time (buff timers, DoTs, cooldowns, spawns, the round timer), enemy AI and movement, enemy projectiles, and teammates. Hits on frozen units still apply at once. Wall-time visuals (particles, spell circles) keep animating.
- **Only player units lock** (`lockOwners: 'players'` in the rule). Enemies never do.
- Its state (open lock, casters, members) round-trips `toJSON` / `fromJSON`. Because it runs inside the engine, the ITS preview shows the frozen world exactly as the real run will.
- Emits `active_frame_lock_started` / `active_frame_lock_ended` for the UI.

> [!DIAGRAM] aftl-shared-lock

> [!DETAILS] Technical details, risks, tests
> - Hook: one call from `GameEngine.fixedUpdate` after `UnitManager.gameTick`'s ability phase and one EventBus subscription (projectile spawned, unit hit, knockback ended). Instrument it with `tickPerformanceTracker`.
> - Pause interplay: frozen teammates are never waiters (`OrderManager.shouldPauseForOrders` already skips `localFrozen`), so no pause forms during a lock. Co-op cancel and reaction frames see a frozen world and do nothing.
> - Risk: in 3–4 player co-op, every cast freezes the other players for about 1 s. Sharing helps when casts start together; watch the rest in playtests (`/jp-playtest`) before tuning the share window.
> - Risk: checkpoint mid-lock. Covered by the `timeStop.test.ts` determinism pattern: a restored run must form the same pauses and fingerprints.
> - Tests: `activeFrameLock.test.ts` (open, grow, shrink, close, cap, death and interrupt), an engine test running Rock Slide into two enemies with the rule on (enemies frozen except while knocked, rock lands, lock closes), a shared-lock test (a second caster inside the window joins, one outside it freezes and locks later), and a test that the caster freezes while its rock flies.


### [x] P0.7 Release pause: combo or move
**Complexity:** Medium (moves an existing decision point, adds a move answer to it). **Needs:** P0.6.
- **Done** (Step 8, `lockRelease.ts`): the generic override is `ActiveAbility.decisionPointConsumed` plus an order-pause hold (Step 5). With no Combo the pause filters to `ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG`, so only a move or Wait is valid.

- **Decided: a real pause.** When a lock closes, the battle pauses for every caster that was in it, together, as one pause plane. Each chooses a Combo follow-up if its `conditionalCancel` / Combo grant fires, otherwise a move point, or Wait. In co-op this costs one order round trip per lock (about 50 ms with Direct orders).
- Generalise rather than special-case: a cast-level "decision point override" that the controller sets on each active cast. The Combo evaluation reads it before its default. Combo picks reuse today's flow (cancel the cast, start the new one); a move is an ordinary move order at that pause, and the cast's cooldown runs on while the unit walks.
- The ITS preview stops at the release pause like any other pause, so the player sees the whole lock before Continue.

### [x] P0.8 Show the lock on screen
**Complexity:** Medium (renderer tint, timeline, a HUD cue; no engine changes).
- **Done** (Step 10), with gaps: grey tint on frozen units and projectiles, a vignette, dimmed timeline rows with a "Time lock" label, and "Lock released" on the Combo prompt. Not done: the sound sting, a lock span on the caster's timeline row, and a Storybook "locked" state. A caster whose cast already ended sees the normal "Your Turn".

- Frozen units and projectiles get a cool grey tint; actors that move during the lock stay in full colour. Add a light vignette and a short sound sting when the lock opens and closes (`hud-effects`, driven by the P0.6 events).
- `BattleTimeline.tsx` shows the lock span on the caster's row, and the frozen part of teammates' rows.
- The release pause uses the existing Combo and final-move cards (`MovePauseCardsOverlay.tsx`), titled for the lock.
- Storybook: extend the existing battle UI entries with a "locked" state rather than adding a preview page.

---

## P1: Keep both modes healthy

### [x] P1.1 Test both modes, and guard the off mode
**Complexity:** Medium (sim harness parameter, a test tag, a fingerprint guard).
- **Done** (Steps 7, 12): `buildTinyBattleEngine` takes `battleRules`; three scenarios in the "Active Frame Time Lock" section (Rock Slide on, Rock Slide off, shared lock) and `game/activeFrameLock/offModeGuard.test.ts`. A separate `test:sim:aftl` script was not needed: the scenarios are quick and run in `npm run test:sim`. Not done: a rule toggle on the admin Ability Test page.

- The AbilityTest runner and the tiny-battle harness take `battleRules`. Scenarios tagged for the mode run with it on, in their own Vitest file so `npm run test:sim` time stays down. Add `npm run test:sim:aftl` and a step in `npm run ci`.
- **Off-mode guard:** one recorded battle per ability family keeps the same fingerprints with the rule off. If a change to the controller or its primitives alters an off-mode fingerprint, that is a regression.
- Add the toggle to the admin Ability Test page so the same scenario can be watched both ways.

### [x] P1.2 Put per-mode balance in one table
**Complexity:** Medium (a modifier layer in the existing ability-modifier pipeline). **Helps:** the "lot of rebalancing" without forking card files.
- **Done** (Step 9): `balance/activeFrameLockTuning.ts` (empty for now), merged into `abilityModifiers` at player spawn only with the rule on; rows can also set a lock spec.

- **Finding:** research already reshapes abilities through `abilityModifiers` and timing transforms such as `applyComboGrantToTimings`. Mode balance should be one more layer there.
- **Proposal:** `balance/activeFrameLockTuning.ts`: rows of `{ rule, abilityId or tag, modifier }` (damage, cooldown, cast timings, lock preset), applied where research modifiers are resolved and only when the rule is on. Card files stay mode-agnostic, and deleting the table removes the mode's balance.
- Likely first candidates: abilities that rely on enemies walking into them during active frames (zones, traps), long channels and beams (`none` preset), dashes that pass moving enemies, and enemy pressure overall, since players now get uninterrupted strikes.

### [x] P1.3 Audit lock lengths across player abilities
**Complexity:** Low (a script or test util over the registry, results as a Storybook table).
- **Done** (Step 11): `abilities/activeFrameLockAudit.ts` and the Storybook entry `active-frame-lock-audit` (`?flag=long`). It flags caster time over 1.0 s and covers every card ability (the registry has no player-only marker); the worst-case children tail is not computed.

- For every player ability: derived window, caster part, worst-case children tail, and whether it hits the cap. Flag anything over about 1.5 s for a preset or a tuning row (P1.2).
- Show the table in a Storybook entry so it updates as abilities change.

---

## P2: Later

### P2.1 Let boss signature attacks use the lock as a cinematic
**Complexity:** Low (a per-ability `lockOwners` override once P0.6 exists).

- The same controller can freeze the players while a boss's big attack plays, independent of the lobby rule. Out of scope for the experiment, but the pieces allow it.

### P2.2 Point the camera at the locking unit
**Complexity:** Low (`battle-camera`).

- In co-op, ease the camera towards a teammate's lock when it is off screen, and back after.

---

## Suggested order

- **Foundations, in parallel:** P0.1 (setting, UI and PHP), P0.3 (Time Stop exempt set), P0.4 (`sourceCastId`), P0.5 (lock window).
- **Then:** P0.2 (latch the rule), then P0.6 (controller) with P1.1's guard test written alongside it.
- **Then:** P0.7 (release pause), P0.8 (presentation), P1.3 (audit).
- **Playtest**, then P1.2 balance rows; P2 items as needed.
