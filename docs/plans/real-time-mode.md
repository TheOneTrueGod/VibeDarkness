# Plan: Real time mode (experimental)

An optional real-time version of Minion Battles, switched on by a lobby setting, **"Real time (experimental)"**, that is fixed when the battle starts. The turn-based game stays the primary one and must not change.

Paths are under `app/js/games/minion_battles/` unless they start with `app/`, `backend/` or `docs/`.

## What the player gets

| Input | Effect |
|---|---|
| W / A / S / D | Walk in that direction. Cancels any move target. |
| Right click | Set a move target (ground or unit). Ignored while a walk key is held. |
| Q (more weapons: Z, X, C) | Select a weapon, by its place on the left of the bottom bar. Same key again, or Esc, deselects. |
| 1 to 5 (powers a core adds: 6 to 9) | Select a power, by its place in the middle. |
| E, R | Select a utility item, on the right. |
| Left click | Use the selected ability on the target. The card **stays selected**. |
| Space | Pause or unpause the battle for everyone. |
| Mouse wheel, T / F (in), G (out) | Zoom. R no longer zooms, because it is a card key. |

The camera stays on the player's own unit. The world runs at half speed by default. Walking works while aiming and while casting (with the cast's normal slowdown).

## Decisions taken with the user

| Topic | Decision |
|---|---|
| Netcode | **Host lockstep now, shaped so rollback can be added later.** The host stamps every input to a tick; everyone simulates only confirmed ticks. |
| Ability used mid-cast | **Short buffer.** A click is remembered for 0.5 s and fires at the first allowed moment (Combo window if it can chain, else when the cast ends). A newer click replaces it. |
| Reactions (Reflex) | **Off** in real time for the first version. Hits land. |
| Pause | **Anyone** can pause and unpause. Orders are allowed while paused and take effect on resume. |
| After a cast | **The card stays selected.** Abilities with no target also wait for a left click. |
| Multi-target abilities | **All picks first**, then the cast starts. |
| No link, or link lost | **Pause and wait**, with a notice naming the player. Anyone can choose to continue without them. |
| Card keys (changed 2026-12-27) | **Each section of the bottom bar has its own keys**, so what you carry in one never moves the keys of another. Before, Q 1 2 3 4 E R ran across the whole hand. |
| Terrain details (added 2026-12-27) | Turn based has a Terrain tab beside the combat log, which a tile click opens. Real time **keeps only the log**. |
| Mission start (added 2026-12-23) | The battle **waits until every player has clicked Start** on the objectives card, the host too. No way to skip someone who is still reading. |
| Speed | **Lobby setting** (25 / 50 / 75 / 100 %, default 50) **plus a live admin control**. |

### Assumptions (not asked; change them here if they are wrong)

- Active Frame Time Lock and real time cannot both be on. Real time wins, and the lock's toggle is disabled while real time is on.
- Tutorials do not run in real-time battles: they freeze only one player's simulation, which would stall everyone.
- W/A/S/D and the camera drive the player's own character (`engine.getLocalPlayerUnit()`). Other units the player owns (admin take-over) stand idle.
- Pressing the selected card's key again, or Esc, puts the card away.
- Spectators can watch but are never waited for.
- An admin Restart keeps the battle's real time setting; the setting can change again in the next mission's lobby.
- Lobby Archive replays and "Replay from start" are not supported for real-time battles.

## Why lockstep and not rollback

Measured with a scratch benchmark (2 players, Node on the dev machine, last 600 ticks; castle missions could not be loaded there, so the largest maps are **unmeasured**):

| Mission | Units | Tick p50 / p95 | Restore p50 / p95 |
|---|---|---|---|
| quest_crystal_corruption | 38 | 3.45 / 8.25 ms | 4.6 / 8.7 ms |
| swarmling_nest | 24 | 2.39 / 4.60 ms | 4.5 / 7.8 ms |
| quest_thorn_march | 21 | 2.31 / 6.79 ms | 4.2 / 7.7 ms |
| court_magician | 5 | 0.93 / 1.65 ms | 0.8 / 2.9 ms |

Estimate from those numbers: rewinding 100 ms (6 ticks) costs about 16-25 ms in a busy mission, more than a 16.7 ms frame, and W/A/S/D changes input all the time. A restore also replaces the engine and would replay effects. Lockstep needs neither. Its cost is input delay for joiners: their ping plus about 50 ms of buffering.

**What keeps rollback possible later:** inputs are plain data stamped with a tick, the engine applies them in one place, and "may this tick run?" is a small interface (`TickPacer`). A rollback version would replace the pacer and the client follower. Controls, messages and engine rules would stay.

## Design

```
 keyboard / mouse
      |  RealtimeInputController (new, replaces PlayerInteractionManager on this page)
      v
 RealtimeInput  --joiner: over WebRTC-->  RealtimeHostSequencer (host)
                                              | stamps inputs to tick N, closes tick N
                                              v
        every client:  RealTimeController.queueInputs --> engine tick N applies them
```

**Isolation rules (every step):**

1. **Separate page, net class and input controller.** `Game.tsx` mounts `RealtimeBattlePhase` instead of `BattlePhase`. `BattleNet`, `BattlePhase.tsx`, `PlayerInteractionManager`, `InteractiveTargetingSession` and `OrderPauseController` are **not edited** by any step.
2. **The rule is latched** into `engine.battleRules` at battle start. Nothing reads the lobby setting during a battle.
3. **`game/realtime/RealTimeController.ts` is the only sim code that knows the mode.** Everything else gets generic pieces that also work without it: base pace, unit steering, tick pacer, held-decision hook. The only mode checks allowed in shared engine code are where `GameEngine` installs the controller and the two getters in Step 6.
4. **With the rule off, nothing changes:** no controller, no new JSON keys, no new fingerprint mixes. Existing test expectations must not change; if one needs new numbers, that is a regression.

**No pause planes.** `engine.isUnitOrderPauseHeld(unitId)` already means "this unit never owes an order". It is honoured by idle pauses, mid-cast pauses, checkpoint restore and waiter inference. Real time returns `true` for every unit, so no order pause can form.

**Combo without a pause.** Today a cast at its Combo point stops the battle. In real time the held-decision hook opens a **combo window** instead: the cast keeps running, and a matching ability fired within 0.6 s of cast time replaces it using the existing Combo rules (refund, combo count). The 0.5 s input buffer covers presses that come early.

**Speed.** `TimeManager.basePace` multiplies the whole world: `gameTime`, units, projectiles, Time Stop exempt actors and tick-counted timers, plus effects that run on wall time. At 1 every formula takes its current path, byte for byte.

**Pause is not simulated.** To pause, the host stops closing ticks; everyone plays up to the last closed tick and stops. Inputs given meanwhile collect in the next open tick, latest per unit and kind.

**One recovery path, the rebase.** The host stops at tick T, saves a snapshot to the server, and announces `{ epoch, tick }`. **Everyone, including the host, loads that server copy** and reports ready. It is used for battle start, a player joining or rejoining, and desync. Because everyone restarts from the same bytes, state that a checkpoint does not carry cannot differ between players. It reuses the existing `POST/GET …/snapshot` endpoints, so there is no new server route.

**Desync check.** The host attaches its fingerprint every 30 ticks. A joiner that disagrees asks for a rebase. The controller also mixes unit positions and HP into the fingerprint every 30 ticks, so drift is noticed early.

**Slow player.** Joiners report their simulated tick 4 times a second. The host stops closing ticks when a present player is more than 60 ticks (1 s) behind.

## Contracts (Step 1 creates these; later steps code against them)

`game/battleRules.ts` (extend):
```ts
export interface BattleRules {
    readonly activeFrameLock: boolean;
    /** Real time mode (see `game/realtime/AGENTS.md`). */
    readonly realTime: boolean;
    /** World speed the battle starts at; 1 = normal. The live value is `TimeManager.basePace`. */
    readonly basePace: number;
}
export const BASE_PACE_MIN = 0.1;
export const BASE_PACE_MAX = 1;
export const DEFAULT_BATTLE_RULES: BattleRules; // { activeFrameLock: false, realTime: false, basePace: 1 }
/** Clamps basePace; bad values fall back to defaults; realTime on forces activeFrameLock off. */
export function parseBattleRules(raw: unknown): BattleRules;
export function isDefaultBattleRules(rules: BattleRules): boolean;
/** Only the non-default fields, so `{ activeFrameLock: true }` battles save exactly what they save today. */
export function serializeBattleRules(rules: BattleRules): Partial<BattleRules>;
```

`game/tickPacer.ts` (new):
```ts
/** Decides when the engine's frame loop may run the next tick. `engine.tickPacer` is null in turn-based battles. */
export interface TickPacer {
    /** Called right before the loop runs `nextTick`. False: do not run it now. May queue inputs for `nextTick`. */
    beforeTick(nextTick: number): boolean;
    /** Multiplies the frame time fed to the loop (catch-up / slow-down). 1 = normal. */
    timeScale(): number;
    /** True while the battle is stopped on purpose (paused, waiting), so effects hold as at a pause plane. */
    isHalted(): boolean;
}
```

`game/realtime/realtimeTypes.ts` (new, no network or UI imports):
```ts
export type SteerAxis = -1 | 0 | 1;
export interface SteerDirection { x: SteerAxis; y: SteerAxis }
export type RealtimeInput =
    | { kind: 'steer'; unitId: string; dir: SteerDirection | null }              // null = keys released
    | { kind: 'moveTo'; unitId: string; at: { x: number; y: number }; targetUnitId?: string }
    | { kind: 'cast'; unitId: string; abilityId: string; abilityMode?: string;
        targets: ResolvedTarget[]; targetsByLabel?: Record<string, ResolvedTarget> }
    | { kind: 'cancelCast'; unitId: string }                                      // drops a buffered cast
    | { kind: 'admin'; payload: AdminCommandPayload };
export interface StampedRealtimeInput { tick: number; playerId: string; seq: number; input: RealtimeInput }
export interface SerializedRealTimeState {
    bufferedCasts: { unitId: string; expiresAtTick: number; cast: Extract<RealtimeInput, { kind: 'cast' }> }[];
    comboWindows: { unitId: string; castKey: string; tagFilter?: string[]; closesAtElapsed: number }[];
}
```

`game/realtime/realtimeConstants.ts` (new):
```ts
export const REALTIME_CAST_BUFFER_TICKS = 30;          // 0.5 s of real time; does not run down while paused
export const REALTIME_COMBO_WINDOW_SECONDS = 0.6;      // cast (local) time after the Combo point
export const REALTIME_STATE_HASH_INTERVAL_TICKS = 30;
export const REALTIME_BUNDLE_TICKS = 2;                // ticks per message when there is no input
export const REALTIME_JITTER_TARGET_TICKS = 3;
export const REALTIME_MAX_LEAD_TICKS = 60;
export const REALTIME_STATUS_INTERVAL_MS = 250;
export const REALTIME_SNAPSHOT_INTERVAL_TICKS = 300;
export const REALTIME_MAX_INPUTS_PER_SECOND = 60;      // per player; the host drops the rest
```

`game/realtimenet/realtimeNetTypes.ts` (new):
```ts
export const REALTIME_EVENT = 'battle_realtime';
export type RealtimeRebaseReason = 'start' | 'join' | 'desync' | 'gap' | 'admin';
export type RealtimeMessage =
    | { kind: 'rt-hello' }                                                        // joiner -> host: linked, needs the battle
    | { kind: 'rt-input'; seq: number; input: RealtimeInput }                     // joiner -> host
    | { kind: 'rt-ticks'; epoch: number; from: number; through: number;
        inputs: StampedRealtimeInput[]; fingerprint?: { tick: number; fp: string } } // host -> all
    | { kind: 'rt-set-paused'; paused: boolean }                                  // joiner -> host
    | { kind: 'rt-continue-without'; playerId: string }                           // joiner -> host
    | { kind: 'rt-status'; epoch: number; simulatedTick: number }                 // joiner -> host
    | { kind: 'rt-rebase-request'; epoch: number; reason: RealtimeRebaseReason }  // joiner -> host
    | { kind: 'rt-rebase'; epoch: number; tick: number }                          // host -> all
    | { kind: 'rt-ready'; epoch: number }                                         // joiner -> host
    | { kind: 'rt-state'; epoch: number; status: RealtimeStatus };                // host -> all
export interface RealtimeStatus {
    phase: 'starting' | 'running' | 'paused' | 'waiting' | 'resyncing';
    /** Player who pressed pause; null when not paused by a player. */
    pausedBy: string | null;
    /** Players the battle is waiting for (no link, not ready, or too far behind). */
    waitingFor: string[];
    /** Players the group chose to continue without. */
    absent: string[];
}
/** What the page and the input controller may use. The rollback version would implement the same interface. */
export interface RealtimeNet {
    start(): Promise<void>;
    stop(): void;
    sendInput(input: RealtimeInput): void;
    togglePause(): void;
    continueWithout(playerId: string): void;
    issueAdminCommand(command: AdminCommand): string | null;
    getStatus(): RealtimeStatus;
    subscribe(listener: () => void): () => void;
    handleMessage(fromPlayerId: string, message: RealtimeMessage): void;
}
```
`epoch` is a number that only grows (`max(previous + 1, Date.now())`), so a reloaded host still outranks its old epoch. A message with an older epoch is ignored.

## Steps

### Step 1: Contracts
Depends on: none
Model: sonnet
Files: `game/battleRules.ts`, `game/battleRules.test.ts`, `game/tickPacer.ts` (new), `game/realtime/realtimeTypes.ts` (new), `game/realtime/realtimeConstants.ts` (new), `game/realtimenet/realtimeNetTypes.ts` (new), `api/types.ts`

- [x] Add the types, constants and `BattleRules` functions exactly as in **Contracts**
  - *Done:* All contract types, constants and `BattleRules` functions added; `battleRules.test.ts` extended.
  - Existing cases in `battleRules.test.ts` keep their meaning; extend the file for `realTime`, `basePace` clamping, "real time forces the lock off", and `serializeBattleRules` omitting defaults.
- [x] Widen `battleRules` in `api/types.ts` to `{ activeFrameLock?: boolean; realTime?: boolean; basePace?: number }`
  - *Done:* Widened as written.

Verify: `game/battleRules.test.ts`

Notes:
- `balance/activeFrameLockTuning.test.ts` set `battleRules` as a literal; the orchestrator switched it to `parseBattleRules(...)`.
- Until Step 2 uses `serializeBattleRules`, a lock battle saves the two new default fields too, so `game/battleRulesLatch.test.ts` and `game/activeFrameLock/activeFrameLockCheckpoint.test.ts` fail in between.

### Step 2: Base pace and tick pacer in the engine
Depends on: Step 1
Model: opus (tick loop, clocks and checkpoint shape; pace 1 must stay byte-identical)
Files: `game/time/TimeManager.ts`, `game/time/TimeManager.basePace.test.ts` (new), `game/GameEngine.ts`, `game/EngineContext.ts`, `game/engineSerialization.ts`, `game/types.ts`, `game/sessionLoad.ts`, `testing/harness/buildTinyBattleEngine.ts`, `game/engineTickPacer.test.ts` (new)

- [x] `TimeManager.basePace` (default 1), with `setBasePace(pace)` clamped to `[BASE_PACE_MIN, BASE_PACE_MAX]`
  - *Done:* Getter over a private field; `setBasePace` ignores non-finite values. Every pace-1 branch keeps the old expression.
  - `resolveWorldPace` = 0 in a Time Stop, else `basePace x focal pace`. `WORLD_PACE_MIN` clamps only the focal part.
  - `getStepRate`: exempt actors step at `exemptRate x tempo x basePace`. `startTimeStop`: divide `durationTicks` by `basePace`, so a stop covers the same amount of action.
  - Included in `isDefault()`, `toJSON` (only when not 1) and `restoreFromJSON`. Keep the `basePace === 1` branches free of extra multiplies.
- [x] `engine.latchBattleRules(rules)`: sets `battleRules` and the starting `basePace`. Call it where a new battle latches rules (`sessionLoad.ts`, `buildTinyBattleEngine.ts`). A restore must **not** call it: the saved `timeManager` may hold a speed an admin changed.
  - *Done:* Called in `sessionLoad.ts` and `buildTinyBattleEngine.ts`; `prepareForNewGame` latches the defaults, so a reused engine returns to speed 1.
- [x] Save rules with `serializeBattleRules` (the saved field in `game/types.ts` becomes `Partial<BattleRules>`)
  - *Done:* A lock battle saves `{ activeFrameLock: true }` again.
- [x] `engine.tickPacer: TickPacer | null = null`, used only in `loop()`
  - *Done:* Used in `loop()` and `isSimulationHalted` only; drawing gets the unscaled frame time.
  - Scale the frame time by `timeScale()`. Ask `beforeTick(gameTick + 1)` before each `fixedUpdate`; on `false`, zero the accumulator and stop draining. `isSimulationHalted` also returns true when `tickPacer?.isHalted()`.
  - `stepSimulationFixedTicks` ignores the pacer, so tests can drive ticks directly.

Verify: `game/time/TimeManager.basePace.test.ts`, `game/engineTickPacer.test.ts`, and existing `game/time/TimeManager.test.ts`, `game/time/engineTimeIntegration.test.ts`, `game/time/timeStop.test.ts`, `game/time/timeStopExempt.test.ts`, `game/engineSerialization.test.ts`, `game/battleRulesLatch.test.ts`, `game/activeFrameLock/activeFrameLockCheckpoint.test.ts`, `balance/activeFrameLockTuning.test.ts`

Notes:
- All listed tests pass (88), plus `game/GameEngine.loopStall.test.ts`, which also covers the changed loop.
- `beforeTick` is asked only when a whole tick of scaled frame time has built up. A frame is capped at 0.1 s before scaling, so 3x means at most 18 ticks per frame. It can be asked twice for the same number; the sequencer must tolerate that.
- A Time Stop already running keeps its tick length when the speed changes. The 5 s cap applies before stretching.

### Step 3: Tick-counted timers and effects follow the base pace
Depends on: Step 2
Model: sonnet
Files: `game/effects/timeDomain.ts`, `game/effects/EffectEmitterManager.ts`, `game/effects/EffectEmitter.ts`, `game/effects/timeDomain.basePace.test.ts` (new), `buffs/hitPause.ts`, `game/triggers/TriggerManager.ts`, `game/time/AGENTS.md`, `game/time/TimeManager.ts`, `game/time/tickTime.basePace.test.ts` (new), `game/GameEngine.ts`, `abilities/CastBehaviours/TowBehaviour.ts`, `abilities/CastBehaviours/DashWingsBehaviour.ts`

- [x] `resolveTimeDomainRate` returns `timeManager.basePace` for `'wall'` / undefined (was 1)
  - *Done:* `EffectEmitterManager` sends wall emitters through it too.
  - `'world'` and `'owner'` already include it through `worldPace` / `getStepRate`; do not apply it twice.
  - `EffectEmitterManager` and `EffectEmitter` short-circuit `'wall'` to 1; send them through the same value. Without this, swing effects play twice as fast as the swing.
- [x] `hitPauseTicks(seconds, tempo, basePace = 1)` divides by `basePace`; pass it from both callers. Same for the unit-swap interval in `TriggerManager.scheduleUnitSwaps`.
  - *Done:* `HitPauseBuff` stretches itself on its first upkeep (saved as `paceScaled` only when used); `applyProjectileHitStop` takes an optional `basePace`; unit swaps divide by it.
- [x] `engine.tickTime` follows the base pace (added after Step 2: burrowing, phase transitions and the board pieces' last stand time themselves with it, so at half speed they would run twice as fast as the rest)
  - *Done:* `tickTimeAt` and `tickAnchor` (saved only when set). `atTick` 0 means the start of a battle and forgets the earlier speed.
  - `TimeManager.tickTimeAt(gameTick)`: exactly `gameTick * FIXED_DT` while the pace has always been 1. Otherwise `anchor.time + (gameTick - anchor.tick) * FIXED_DT * basePace`.
  - `setBasePace(pace, atTick = 0)` moves the anchor when the pace changes, so `tickTime` never jumps or runs backwards. Save the anchor next to `basePace`, only when it is set, and include it in `isDefault()`.
  - It still advances during a Time Stop, as today.
- [x] Per-tick pushes: `TowBehaviour` and `DashWingsBehaviour` pass `FIXED_DT x basePace` as the nudge duration (was `FIXED_DT`), so a victim covers the whole push at any speed
  - *Done:* Both use `FIXED_DT x basePace`.
- [x] `GameEngine.doRenderTick`: the buff auras, projectile afterimages and projectile particle trails get `realDt x basePace`, so they are not twice as dense at half speed
  - *Done:* Done; only that method and the `tickTime` getter were touched.
- [x] Document base pace in `game/time/AGENTS.md`: what it scales, and what stays on ticks (AI cadence, `LIGHT_TICK_INTERVAL`). AI therefore thinks twice as often per world second at half speed; note it as a tuning point.
  - *Done:* "Base pace" section added.

Verify: `game/effects/timeDomain.basePace.test.ts`, `game/time/tickTime.basePace.test.ts`, existing tests for `game/units/components/` and `game/boardPieces/`, existing tests beside `buffs/hitPause.ts` and `game/effects/`

Notes:
- The orchestrator closed two gaps outside the step's files: `EffectManager.rateFor` returned 1 before reaching the new rule (so most effects kept full speed), and the three callers of `applyProjectileHitStop` now pass the pace. For that, `AbilityEngineContext` got an optional `timeManager`.
- A live speed change must call `setBasePace(pace, engine.gameTick)`, or `tickTime` jumps.
- Unit swaps already scheduled and pauses already running keep their tick counts when the speed changes.

### Step 4: Unit steering
Depends on: Step 1
Model: opus (refactors the shared walk step in the movement tick; turn-based movement must stay identical)
Files: `game/units/unitSteering.ts` (new), `game/units/unitSteering.test.ts` (new), `game/units/unitMovementTick.ts`, `game/units/Unit.ts`, `game/units/unitToJSON.ts`, `game/units/unitFromJSON.ts`, `game/managers/UnitManager.ts`

- [x] `unit.steer: SteerDirection | null` (saved only when set) with `setUnitSteer(unit, dir)`: a direction clears `movement` and `walkIntent`; null only stops
  - *Done:* A direction also clears `movementPaused`; `{x:0,y:0}` counts as `null`.
- [x] Extract the tail of `updateUnit` (wall slide, tether slide, cell occupancy, heading, position write) into a shared helper used by path walking and steering. Pure move: same order, same results.
  - *Done:* `takeWalkStep(unit, nextX, nextY, engine, isCellClosed)` in `unitMovementTick.ts`, returning `'moved' | 'wall' | 'tether' | 'cell'`. The speed formula is now one function, `getUnitWalkSpeedPx`.
- [x] `stepUnitSteering(unit, dt, engine)`: runs where path walking runs, after the same guards (knockback, hover, stun, lift, `controlled`, `abilityOwnsMovementThisTick`)
  - *Done:* Tries x alone, then y alone at a full cell, then holds. Ignores `movementPaused`.
  - Same speed formula (`getEffectiveSpeed`, ground and terrain multipliers). Diagonals are normalised.
  - `checkCellCrossingOccupancy` needs a path, so for a full cell try each axis alone with `cellOccupancyManager.canEnter`, then hold. Never insert a detour path.
  - Clear `movementPaused` when steering starts. A held key resumes by itself after a dash.
- [x] A steered unit counts as walking: the crowd escape in `UnitManager` (`escape && !unit.movement`) must not give it a path
  - *Done:* Crowd escape skips it; `getUnitTravelSpeedPx` and the "arrived" check that ends a wait early honour it too.

Verify: `game/units/unitSteering.test.ts` (straight, diagonal speed, wall slide, full cell, stun, cast slowdown, save and restore), plus existing tests beside `game/units/unitMovementTick.ts`, `game/units/unitCellSlide.ts` and in `pathfinding/`

Notes:
- Turn-based check: old and new `updateUnit` side by side in random worlds, 2 x 720,000 unit-ticks, identical JSON. The new tests and all movement and pathfinding tests pass (195).
- **For Step 6.** `steer` survives death and exile on purpose. Apply `steer` inputs through `getUnit ?? getExiledUnit ?? getCorpse`, or a key released while dead is lost and the unit walks off when revived.
- **For Step 6.** For `moveTo`, set `unit.movementPaused = false` first; a finished wait sets it and `setMovement` does not clear it.
- A path set while steering is kept and walked once the key is released.
- **For Step 13.** `getSteerVector`, `getUnitWalkSpeedPx` and `slideAlongWalls` can be reused read-only. `takeWalkStep` moves the unit; do not use it for prediction.

### Step 5: Host sequencer, client follower and message parser
Depends on: Step 1
Model: opus (ordering, stalls and epochs; easy to get subtly wrong)
Files: `game/realtimenet/RealtimeHostSequencer.ts` (new), `game/realtimenet/RealtimeHostSequencer.test.ts` (new), `game/realtimenet/RealtimeClientFollower.ts` (new), `game/realtimenet/RealtimeClientFollower.test.ts` (new), `game/realtimenet/realtimeMessages.ts` (new), `game/realtimenet/realtimeMessages.test.ts` (new)

Pure classes: no engine, session, timers or HTTP. Dependencies are passed in (`now`, `send`, `applyInputs`, `getEngineTick`, `isUnitOwner`, `isLinked`, `getExpectedPlayerIds`, `fingerprintAt`, `requestRebase`).

- [x] `parseRealtimeMessage(event)`: strict, returns null when malformed (pattern: `parseBattleOrderMeshMessage` in `useBattleOrderMessages.ts`)
  - *Done:* Rebuilds every message field by field. `toWireInput` puts the host's own inputs through the same parser; `realtimeInputSlot` says which inputs replace each other.
- [x] `RealtimeHostSequencer implements TickPacer`
  - *Done:* Rebase stages `none -> saving -> announced -> none`. Also repeats `rt-state` every second, so silence means the host is gone.
  - `beforeTick(n)`: refuse while paused, starting, rebasing, or when a present player is more than `REALTIME_MAX_LEAD_TICKS` behind. Otherwise stamp the open inputs with `n`, apply them locally and add them to the outgoing bundle.
  - Send a bundle at once when it has inputs, else every `REALTIME_BUNDLE_TICKS`. `pump()` (called from a timer) sends leftovers, so the last ticks before victory always go out.
  - Open inputs: latest wins per unit for `steer`, `moveTo`, and `cast` / `cancelCast`; arrival order is kept otherwise.
  - Reject inputs for units the sender does not own, and above the rate limit. The sender is the mesh peer id, never a payload field.
  - Pause reasons are a set (`player`, `link`, `rebase`); the battle runs only when it is empty. `continueWithout(id)` marks a player absent, clears `link` for them, and adds a `steer: null` for their unit.
- [x] `RealtimeClientFollower implements TickPacer`
  - *Done:* Repeats hello and rebase requests until answered, and sends open inputs and held keys again after a rebase.
  - Accept messages only from the host and only for the current epoch. Bundles must be contiguous; a gap asks for a rebase.
  - Run only closed ticks. Aim to stay `REALTIME_JITTER_TARGET_TICKS` behind; `timeScale()` speeds up smoothly to at most 3x when behind.
  - Number local inputs with `seq` and expose the ones not yet seen in a bundle (Step 13 uses them).
  - Compare fingerprints once the local tick is simulated; a mismatch asks for a rebase.

Verify: the three new test files

Notes:
- The worker stopped before reporting (usage limit). The orchestrator reviewed the code: all files are complete, 72 tests pass, lint and types are clean.
- **For Step 12, host.** `new RealtimeHostSequencer(deps)`, deps in `RealtimeHostSequencerDeps`. Use `start()`, `submitLocalInput(input)`, `setPaused(playerId, paused)`, `continueWithout(playerId)`, `refreshLinks()` (on every link change), `handleMessage(from, message)`, `pump()` (timer, and once before stopping), `getStatus()`, `getEpoch()`, `getClosedThrough()`, `getRebaseStage()`.
- **Host rebase.** `deps.requestRebase(reason, playerId)` fires, possibly from inside `beforeTick`: never replace the engine synchronously there. Save the snapshot, call `startEpoch(tick)`, load the server's copy, then `markHostReady(epoch)`. A second `requestRebase` makes the running attempt void.
- **For Step 12, joiner.** `new RealtimeClientFollower(deps)`, deps in `RealtimeClientFollowerDeps`. Use `start()`, `submitInput(input)`, `setPaused`, `continueWithout`, `refreshLinks()`, `handleMessage`, `pump()`, `getStatus()`, `requestRebase(reason)`.
- **Joiner rebase.** `deps.loadRebase(epoch, tick)`: load that snapshot, put the follower on the new engine, call `epochLoaded(epoch)`. If it cannot be loaded, call `requestRebase('gap')`.
- The follower already sends held keys again after a rebase, so on a joiner `RealtimeInputController.handleEngineReplaced()` only repeats them, which is harmless.
- **For Step 13.** `getUnconfirmedInputs()` and `getBufferedInputs()`.
- **For Step 14.** The host hands admin inputs to `deps.recordAdminInput(playerId, seq, payload)`; call `queueAdminInput` with the same arguments once recorded. Without that dep they are refused.

### Step 6: RealTimeController in the engine
Depends on: Step 2, Step 3, Step 4
Model: opus (deterministic input application, Combo rules, save and restore)
Files: `game/realtime/RealTimeController.ts` (new), `game/realtime/applyRealtimeCast.ts` (new), `game/realtime/RealTimeController.test.ts` (new), `game/realtime/offModeGuard.test.ts` (new), `game/GameEngine.ts`, `game/EngineContext.ts`, `game/engineSerialization.ts`, `game/types.ts`, `game/units/unitAbilityTick.ts`, `game/reactions/reactionFrame.ts`, `game/managers/OrderManager.ts`, `game/fieldObjects/pull.ts`, `game/effects/buffParticleAura.ts`

- [x] Install the controller like the Active Frame Time Lock one: created only while `battleRules.realTime`, dropped by `prepareForNewGame`, saved as an optional `realTime` key, restored **before** the waiter merge and inference in `engineSerialization.ts`
  - *Done:* Saved under an optional `realTime` key and restored right after the lock controller. `isUnitOrderPauseHeld` and `reactionsOffered` read the rule itself.
  - `isUnitOrderPauseHeld` also returns true for every unit when the rule is on (read the rule, not the controller, so it already holds on the first tick).
  - `reactionsOffered` getter on the engine: false when the rule is on. `unitCanReact` checks it. Without this a unit would keep `reactionPending` for ever.
- [x] `queueInputs(inputs)` and `beginTick()`, called at the start of the orders phase
  - *Done:* Past ticks refused with a warning, owner check, fingerprint mixing, steer / moveTo / admin, position and HP hash every 30 ticks.
  - Apply inputs due this tick in the order given; past ticks are refused with a warning. Check that `playerId` owns the unit. Mix kind, unit and tick into the fingerprint.
  - `steer` calls `setUnitSteer`. `moveTo` builds the path **inside the tick** with `buildPlayerPixelMove` (or a pursuit path for `targetUnitId`), and is ignored while the unit is steering. `admin` calls the existing `applyAdminCommand`.
  - Every `REALTIME_STATE_HASH_INTERVAL_TICKS`, mix each unit's rounded position and HP.
- [x] Buffered casts: one per unit, tried every tick until used or expired
  - *Done:* Uses, cost and every pick are checked again when the cast fires.
  - Fires when `unit.canAct()`, or inside an open combo window. Goes through `orderMgr.applyOrderLogic` with a normal order (`endTurn: true`, no `movePath`), so costs, uses and events are the existing ones. Special-channel abilities use `applySpecialActionOnly` (make it public).
  - Before firing: check uses and cost, re-clamp picks with `clampSelectTarget` and `validatePick`, because the unit may have moved since the click. Drop the cast if a pick is missing, rejected, or its unit is dead.
- [x] Held-decision hook: in the conditional-cancel block of `unitAbilityTick.ts`, a held unit is skipped today. If `engine.offerHeldDecision` is set, still resolve which decision fires, but hand it over instead of pausing. The lock leaves the hook unset, so it behaves as now.
  - *Done:* `engine.offerHeldDecision`; the lock leaves it unset. A refused Combo order clears both flags.
  - The controller opens a combo window from it. A matching buffered cast sets `conditionalCancelPaused` and the tag filter, then applies the order in the same call. If the order is refused, clear both again, or the cast would freeze.
- [x] Three more places must see a steered unit as walking (found in Step 4)
  - *Done:* All three done. `buffParticleAura.ts` works out the direction itself, because importing `unitSteering` there makes a load-order cycle.
  - `game/fieldObjects/pull.ts` `walkingHeading`: `(!unit.movement && !unit.steer) || !heading` returns null; add `'steer'` to its `Pick<Unit, …>` types. Otherwise dropped weapons are pulled to the wrong spot.
  - `game/effects/buffParticleAura.ts` `resolveAuraMotion`: after the path check, a steered unit is `moving` with `getSteerVector(unit.steer)`. Otherwise its aura flickers.
  - `GameEngine.isScenarioRunnerBattleIdle`: false while any unit has `steer`.
- [x] `offModeGuard.test.ts` (model: `game/activeFrameLock/offModeGuard.test.ts`): with the rule off there is no controller, no new JSON key (`realTime`, `steer`, `basePace`) and unchanged fingerprints
  - *Done:* Written; passes.
- [x] Controller tests: no order pause ever forms, walk while casting, buffer fires and expires, Combo replaces the cast, no Reaction pause, multi-pick cast, two engines given the same inputs match on every tick, restoring from a mid-cast snapshot matches a second engine restored from it
  - *Done:* Written; pass.

Verify: the two new test files, plus existing tests in `game/activeFrameLock/`, `game/reactions/`, `game/orderPause/`, and those for `game/units/unitAbilityTick.ts` and `game/managers/OrderManager.ts`

Notes:
- Off-mode check: all 221 ability-test scenarios give the same final fingerprint, tick and result as the old code. 93 player abilities were cast in real time; none hung.
- **For Step 12.** `engine.realTime` is the controller (null with the rule off; created on first read). `applyInputs: (inputs) => currentEngine.realTime?.queueInputs(inputs)`. Always use the current engine: every load builds a new one.
- **For Step 12.** After a restore, set `isPaused` to false or the loop will not run. Queued inputs that did not run yet are not saved.
- **For Step 12.** `onCheckpoint` fires only at order pauses, so never here; snapshots must be saved by `RealtimeBattleNet` itself.
- A click without uses or resources waits out its 0.5 s in case they come back. A target that moved out of reach becomes a ground pick at the edge of the range, if the step allows a miss.
- Steering is let go in a cutscene and when a unit changes owner.
- Different without pauses: co-op cooldowns always run in full, Reflex fills but does nothing, directional shields offer their early exit for 0.6 s.
- **Open question for the user, after the checkpoint.** Digging Claws that ends inside rock leaves only about 2 ticks to follow up before the wall throws the hero out for 5 damage. Clicking the follow-up before the dash ends works. Making the wall wait for an open combo window needs a change in `game/units/unitWallUnstick.ts`.

### Step 7: Lobby settings on the server
Depends on: none
Model: sonnet
Files: `backend/LobbySettings.php`, `backend/LobbyManager.php`, `backend/tests/RealTimeSettingsTest.php` (new)

- [x] Add `'realTime' => false` and `'realTimeSpeedPercent' => 50` to `DEFAULTS`, plus `ALLOWED_VALUES = ['realTimeSpeedPercent' => [25, 50, 75, 100]]`, enforced by `normalize` and `applyPatch`
  - *Done:* Both settings in `DEFAULTS`; `ALLOWED_VALUES` enforced by `normalize` (falls back) and `applyPatch` (refuses the patch).
- [x] `ensureBattleRules`: when real time is on, latch `['activeFrameLock' => false, 'realTime' => true, 'basePace' => percent / 100]`; when off, write exactly what is written today
  - *Done:* Real time on latches the full rule set; off writes exactly what it wrote before.
- [x] `LOCKED_DURING_BATTLE = ['realTime', 'realTimeSpeedPercent']`: `updateLobbySettings` refuses a patch with either key (409) once the game JSON has `battleRules`. Patches with other keys still work.
  - *Done:* `updateLobbySettings` returns 409 for either key once the active game has `battleRules`; other patches still work.

Verify: `php backend/tests/RealTimeSettingsTest.php`, `php backend/tests/LobbySettingsTest.php`, `php backend/tests/BattleRulesLatchTest.php`

Notes:
- `backend/tests/LobbySettingsTest.php` lists every setting, so the orchestrator added the two new keys to its expected arrays. All three PHP checks pass.

### Step 8: Lobby settings in the client
Depends on: none
Model: sonnet
Files: `app/js/lobbySettings/lobbySettings.ts`, `app/js/lobbySettings/lobbySettings.test.ts`, `app/js/lobbySettings/rememberedLobbySettings.ts`, `ui/components/lobbySettings/LobbySettingsList.tsx`, `ui/components/lobbySettings/LobbySettings.test.tsx`, `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/lobbySettingsStory.tsx`

- [x] Make `LobbySettingDef` a union: `kind: 'toggle'` (boolean, today's shape) and `kind: 'choice'` (number, with `options: { value, label }[]`). Parsing checks the def's own type and options. Only sticky toggles are remembered.
  - *Done:* `LobbySettingDef` is a `toggle` / `choice` union; `isLobbySettingValue(def, value)` checks values; only sticky toggles are remembered.
- [x] Add defs
  - *Done:* Both defs added; the speed row's description is "How fast the world runs in a real-time battle."
  - `realTime`: label **"Real time (experimental)"**, description: "The battle plays in real time instead of turns. Move with WASD, pick abilities with Q, 1-4, E and R, and press Space to pause. Players need a direct connection to the host."
  - `realTimeSpeedPercent`: label "Real time speed", options 25 / 50 / 75 / 100 %.
- [x] Generic def fields, drawn by the list: `lockedDuringBattle` (disabled in battle, with "Can't be changed during a battle."), `requires: 'realTime'` (the speed row shows only when it is on) and `conflictsWith: 'realTime'` (the Active Frame Time Lock row is disabled while it is on)
  - *Done:* `lockedDuringBattle`, `requires` and `conflictsWith` drawn by the list; a choice is a `ChoiceRow` of radio buttons.
- [x] Storybook controls for the new rows (host, guest, in battle)
  - *Done:* `realTime` and `realTimeSpeed` controls added to the lobby-settings entry.

Verify: `app/js/lobbySettings/lobbySettings.test.ts`, `ui/components/lobbySettings/LobbySettings.test.tsx`, `app/js/lobbySettings/rememberedLobbySettings.test.ts`

Notes:
- The orchestrator added a hint that says why a conflicting row is disabled, and spread the defaults in `app/js/contexts/LobbySettingsContext.test.tsx`.

### Step 9: Canvas and camera options
Depends on: none
Model: sonnet
Files: `ui/components/BattleCanvas.tsx`, `game/Camera.ts`, `game/Camera.follow.test.ts` (new), `game/GameRenderer/GameRenderer.ts`, `game/GameRenderer/renderers/UnitRenderer.ts`

- [x] `BattleCanvas` prop `controlScheme?: 'turnBased' | 'realTime'` (default `turnBased`, unchanged). In `realTime`: no key panning, no drag panning, no R zoom, no 5 s follow pause after zooming, and the locked follow below
  - *Done:* `controlScheme` added, default `turnBased` unchanged. T/F, G, Home/H and the wheel still work in `realTime`.
- [x] `Camera.followLocked(x, y, dt)`: smooth, frame-rate independent, no dead zone. `centerOn` is unchanged.
  - *Done:* Exponential smoothing (rate 12/s), still clamped to the map bounds.
- [x] `renderer.setUnitDrawOffset(unitId, { x, y } | null)`: added to the drawn position of the body and its attached visuals. Display only; Step 13 uses it.
  - *Done:* Shifts the body and everything attached to it. `renderer.getUnitDrawOffset(unitId)` added as well.

Verify: `game/Camera.follow.test.ts`

Notes:
- In `realTime`, `BattleCanvas` already adds the draw offset to the camera follow target.
- Draw offsets stay until set to `null`, also across an engine replacement.
- The `battle-camera` skill says the camera buffer is 100 px; the code uses 300 (fix in Step 16).

### Step 10: Input controller
Depends on: Step 1
Model: sonnet
Files: `game/realtimeInput/realtimeKeymap.ts` (new), `game/realtimeInput/RealtimeInputController.ts` (new), `game/realtimeInput/RealtimeInputController.test.ts` (new)

- [x] `realtimeKeymap.ts`: `event.code` to action (`steer`, `card` 0-6 for Q 1 2 3 4 E R, `pause`, `cancel`) and the label for each card slot. Ignore Ctrl / Alt / Cmd combinations.
  - *Done:* `getRealtimeKeyAction(event)` and `REALTIME_CARD_KEY_LABELS` (`['Q','1','2','3','4','E','R']`).
- [x] `RealtimeInputController`, given `{ getEngine, camera, renderer, session, playerId, net: Pick<RealtimeNet, 'sendInput' | 'togglePause'> }`
  - *Done:* `RealtimeInputController` reuses `AbilityTargetingTool` unchanged through an adapter.
  - Keys: keep the held set and send `steer` only when the direction changes. Opposite keys cancel out. Release everything on `blur` and when the tab is hidden. Ignore key repeat, and keys typed into a text field.
  - Right click sends `moveTo` (with `targetUnitId` when a unit is clicked), not while steering. Holding and dragging sends updates at most 10 times a second (while the button is held, `BattleCanvas` calls `onCanvasRightClick(..., previewOnly = true)` about every 60 ms).
  - Aiming: reuse `AbilityTargetingTool` unchanged through a small adapter that implements `IPlayerInteractionManager`. Its `submitOrder` sends a `cast` and arms the same card again, because the card stays selected. Resolve the cast mode with `resolveSlotMode`.
  - Esc: drop picks made so far, else deselect, else send `cancelCast`.
  - Expose `getTargetingState()` in the shape `BattleCanvas` / `PreviewRenderer` read, `getUiState()` and `subscribe()`. Selection survives the engine being replaced by a rebase.

Verify: `game/realtimeInput/RealtimeInputController.test.ts`

Notes:
- **For Step 12.** `new RealtimeInputController({ getEngine, camera, renderer, session, playerId, net, now? })`. Pass `camera: () => session.getCamera()`: every snapshot load builds a new Camera. `renderer` may be a getter too.
- `attach(win?, doc?)` returns a detach function and owns all keys, `blur` and `visibilitychange`; add no other key handling. `destroy()` on unmount.
- `handleEngineReplaced()` after each rebase load, once inputs can be sent: it re-sends the held direction, including `null`.
- `BattleCanvas`: `onCanvasClick`, `onCanvasRightClick`, `onCanvasMouseMove` (pass arrow functions, not bare method references) and `targetingStateRef` (pass it directly, do not copy it into a `useRef`).
- `RowSlotAbilities`: `selectCard(index)`, `setAbilityMode(slotAbilityId, mode)`, `abilityIds={[...unit.abilities]}` from `getLocalPlayerUnit()`, and `abilityModeByAbilityId` from `getUiState()`. `getUiState()` / `subscribe()` fit `useSyncExternalStore`.
- Selecting a card does not check uses or cost, because it stays selected while uses recover. Step 6 drops casts that cannot be paid for.
- Not included: the admin click-to-pick tool, left-click tile inspection, and the automatic mode upgrade polling of `useInteractionManagerBridge`.

### Step 11: HUD pieces
Depends on: Step 1
Model: sonnet
Files: `ui/components/realtime/RealtimeStatusPlaque.tsx` (new), `ui/components/realtime/realtimeStatusView.ts` (new), `ui/components/realtime/realtimeStatusView.test.ts` (new), `ui/components/battleUiSlots/RowSlotAbilities.tsx`, `ui/components/AbilitySlot.tsx`, `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/realtimeHudStory.tsx` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.ts`

- [x] Optional `hotkeyLabels` on `RowSlotAbilities`, drawn as a small key badge on `AbilitySlot`. Without the prop nothing changes.
  - *Done:* `hotkeyLabels?: readonly string[]` on `RowSlotAbilities` (by place in the row); `AbilitySlot` has `hotkeyLabel`. A card with a badge no longer treats Space as a click.
- [x] `realtimeStatusView(status, players, localPlayerId, basePace)`: pure text and buttons. Examples: "Paused by Sam. Press Space to resume.", "Waiting for Sam to reconnect" with **Continue without Sam**, "Getting back in sync…", "No direct connection to the host. Your network may be blocking it."
  - *Done:* Returns the text, tone, "Continue without X" buttons, the Pause / Resume button and the speed label.
- [x] `RealtimeStatusPlaque` draws it in the turn plaque's place, with the round number, the speed and a Pause button (for mouse and touch)
  - *Done:* One fixed-height line: round, message, speed, Pause. The Continue buttons float above it.
- [x] Storybook entry with one URL parameter per state
  - *Done:* "Real Time HUD" under Battle UI Components: `/campaign/ideas/storybook/realtime-hud?state=...`.

Verify: `ui/components/realtime/realtimeStatusView.test.ts`

Notes:
- **For Step 12.** Default export of `ui/components/realtime/RealtimeStatusPlaque.tsx`, props `{ status, players, localPlayerId, basePace, roundNumber, onTogglePause, onContinueWithout, speedControl?, notice? }`. `players` is `Record<string, { name, isHost }>`; `basePace` is the live speed.
- Pass the plaque as `RowSlotAbilities`' `turnIndicator` prop, and `REALTIME_CARD_KEY_LABELS` as `hotkeyLabels`.
- A joiner sees "No direct connection to the host" when the phase is `starting` or `waiting` and `waitingFor` includes the host, so the joiner's net must put the host id there itself.
- The Continue buttons appear only in `starting` and `waiting`. When a player stalls a rebase, report `waiting`, not `resyncing`.
- Three desyncs in a row: pass the sentence through `notice`.
- `speedControl` replaces the speed readout (Step 14).

### Step 12: RealtimeBattleNet and the page
Depends on: Step 3, Step 5, Step 6, Step 8, Step 9, Step 10, Step 11
Model: opus (joins session, engine, network and recovery; async ordering)
Files: `game/realtimenet/RealtimeBattleNet.ts` (new), `game/realtimenet/RealtimeBattleNet.test.ts` (new), `ui/pages/realtimeBattle/RealtimeBattlePhase.tsx` (new), `ui/pages/realtimeBattle/useRealtimeBattleLifecycle.ts` (new), `ui/pages/realtimeBattle/useRealtimeMessages.ts` (new), `ui/pages/battlePhase/resolveHostDarknessUpgrades.ts` (new), `ui/pages/battlePhase/useBattleSessionLifecycle.ts`, `Game.tsx`

- [x] `RealtimeBattleNet implements RealtimeNet`, on top of an ordinary `BattleSession` whose `netAdapter` stays `null` (every call to it is already optional)
  - *Done:* `RealtimeBattleNet` on a session whose `netAdapter` stays null. Differences from the plan: the host never gives up on the server (shows "Can't reach the server. Trying again…", retries every 3 s, never falls back to a fresh mission), and a rebase that waits 4 s for a player shows as `waiting`, so "Continue without" appears.
  - After each engine load, attach the pacer (`engine.tickPacer`) and the input queue. A 50 ms timer drives `pump()`, status reports and stall detection.
  - **Rebase, host:** stop, `toJSON()` plus fingerprint, `saveBattleSnapshot` (3 tries), send `rt-rebase`, then load the **server's** copy itself with `getBattleSnapshot({ atTick })`. Run when every present player has sent `rt-ready`. Merge rebase requests that arrive during one.
  - **Rebase, joiner:** load the announced tick (check that the returned `tick` matches), keep the camera, send `rt-ready`.
  - **Start:** the host loads the latest server snapshot if there is one (host reload), else a fresh mission from the seed. It waits for each expected player's `rt-hello`, then does a `start` rebase. A joiner never simulates from the seed.
  - **Links:** `PeerLinkTracker` drives the `link` pause. A joiner sends `rt-hello` whenever its host link comes up, which leads to a `join` rebase.
  - **Snapshots:** the host also saves every `REALTIME_SNAPSHOT_INTERVAL_TICKS` and when paused; skip one if the last upload is still running.
  - Three `desync` rebases within 60 s: stay paused, say so in the plaque, and write a lobby log line with both fingerprints.
- [x] `useRealtimeMessages`: event type `battle_realtime`, stable sender, parser from Step 5 (pattern: `useBattleOrderMessages.ts`)
  - *Done:* Also owns the `PeerLinkTracker`.
- [x] Move the host's Darkness Upgrade resolution out of `useBattleSessionLifecycle.ts` into `resolveHostDarknessUpgrades.ts` and use it from both lifecycles. Pure move; the only edit to the turn-based lifecycle.
  - *Done:* Pure move; the only edit to the turn-based lifecycle.
- [x] `RealtimeBattlePhase`: same props as `BattlePhase`
  - *Done:* Knowledge is granted once after the first load; victory or defeat is reported once per page.
  - Reuse `BattleUISlotLayout`, `BattleCanvas` (`controlScheme="realTime"`), `RowSlotAbilities` with key badges, `CornerSlotPlayerStats`, the party column, objectives, boss HUD, combat log and `HudEffectCanvas`, with the hooks that need only `sessionRef` (`useBattleRoundState`, `useObjectivesPresenter`, `useBossHudPolling`, `useBattleHudPanelsPolling`, `useBattleSidebarPolling`, `useHudEffectCanvasBridge`).
  - Do not mount: turn indicator, wait / end turn, sequential targeting UI, ghost plans, planning status, reaction claims, tutorials, replay overlay.
  - Keep start-of-mission knowledge grants, victory and defeat callbacks working as in `BattlePhase` / `battleBootstrap.ts`.
- [x] Keep the Options card reachable: the gear lives on the turn plaque today, so the page adds `BattleOptionsButton` and `BattleOptionsCard` (`ui/components/BattleOptionsCard.tsx`, unchanged) beside the status plaque
  - *Done:* `RealtimeStatusBar.tsx` (extra file): plaque plus gear.
- [x] `Game.tsx`: mount `RealtimeBattlePhase` when the battle's latched `battleRules.realTime` is true, else `BattlePhase` as now
  - *Done:* Branches on the latched rule.

Verify: `game/realtimenet/RealtimeBattleNet.test.ts`

Notes:
- Reviewed by the orchestrator; tests, lint and types pass. See the checkpoint result for the browser check.
- **For Step 13.** The place is marked in `useRealtimeBattleLifecycle.ts`, before `setBattle`. `net.follower` is public (null on the host). `onEngineReplaced` is where to clear the draw offset.
- **For Step 14.** `issueAdminCommand` returns null and `recordAdminInput` is not passed, so admin inputs are refused. `saveSnapshot()` is the one place that sees the server's `hostTick`. `RealtimeStatusBar` passes `speedControl` through. The "Admin: join battle" button is not on this page.
- **For Step 15.** `useBattleDebugBridge` and `usePlaytestBridge` need a `BattleNet`, so they are not mounted, and `window.__minionBattlesSyncDebug` is not filled.
- **For Step 16, to document.** The page does not call `onBattleNetResyncingChange` (the plaque reports resyncs). No terrain details corner, no combo meter, no timeline preview of the selected card. Two small layout helpers are copied from `BattlePhase.tsx`.
- **Known limits.** The host role is fixed when the page opens, so a lobby host change mid-battle breaks the old host's saves. After repeated desyncs, other players only see "Paused by <host>". An unreadable newest snapshot keeps retrying.
- **Briefing (added 2026-12-23, decided by the user).** New status phase `briefing`: before the first tick of a new battle the host waits until every player closed the objectives card. `RealtimeNet.markBriefed()` reports it; the host keeps it per player, and a joiner repeats it as `briefed` in every `rt-status`, so a lost message or a reloaded host cannot lose it. `useObjectivesPresenter` returns `introDone`, which is also true when there is no card to show (no objectives, or all of them hidden at first). A battle that has begun never asks again. `continueWithout` is only for players who are gone or too slow.
- **Links (found in the first two-player run).** `App.tsx` reads the game phase once, when a player enters the lobby, so the mesh opened no links until someone reloaded during the mission. The real-time page now asks for them itself: `requestPeerLinks` in `WebRtcMeshContext`, called by `useRealtimeMessages`. Turn-based co-op still has the gap and uses HTTP; see the checkpoint result.

> **Checkpoint for the user.** After this step the mode is playable solo and with others. Stop here and let the user try a solo battle before polishing: walking feel, half speed, buffer length and combo window are all single constants or settings.

**Checkpoint result (2026-12-23, solo host, headless Chrome, orchestrator).** Started and ran by itself at 50% and 75%; 60 ticks a second. Worked: walking (diagonal too), stop on release, camera follow, right click to a point and after an enemy, WASD over a right click, all four cards, walking while casting, card stays selected, Esc, Space and the button (also right after a click on the gear or a card), page reload to the same tick, defeat, Retry (keeps the setting), victory, Options card. Turn-based battle: turns play and stop as before.

- *Fixed there:* `sessionEngineBinding.ts` logged the whole state for debugging on every tick, which never stops in real time (291 MB in 4.5 minutes). It now logs every `REALTIME_SNAPSHOT_INTERVAL_TICKS`; test `game/sessionEngineBinding.userState.test.ts` (add it to Step 17's list).
- *Two players (same day, two browser contexts, real WebRTC):* the battle held until both had clicked Start, also when the joiner reloaded with the card open; it ran 0.14 s after the last click. Both walked, the joiner paused: same tick and fingerprint. The joiner reloaded mid-battle and came back in sync, without the card. A mission whose objectives are all hidden at first starts by itself.
- *Not checked:* a boss fight, Combo follow-ups in a real battle, two players on different networks.
- *Older gap, not from this plan:* in turn-based co-op the direct links open only after a reload during the mission (see Step 12 notes), so nudges, planning chips and mesh orders are mostly off. Left alone on purpose; ask the user before turning them on.
- *Small things for Step 16:* the key badge of a selected card is cut off a little at the top, because the card lifts. The Options card still shows turn-only options (Playahead targeting, Pause for final move, Turn prompt).
- *Older bug, not from this plan:* a unit beside a rock corner can stand still for good (planner and `isValidAdjacentPathStep` disagree). It happens in turn-based battles too; proposed as its own task.

### Step 13: Draw your own unit ahead (joiners)
Depends on: Step 12
Model: opus (prediction and correction must never touch the simulation)
Files: `game/realtimenet/LocalMotionPredictor.ts` (new), `game/realtimenet/LocalMotionPredictor.test.ts` (new), `ui/pages/realtimeBattle/useRealtimeBattleLifecycle.ts`

- [ ] Predict only your own walking: from the unit's simulated position, play forward the not-yet-confirmed `steer` inputs with the unit's current speed and the same wall check. Read-only on the engine.
- [ ] Feed the difference to `renderer.setUnitDrawOffset`; the camera already follows the drawn position. Clear the offset on a rebase. Ease corrections; snap when off by more than a tile. No prediction while casting a dash, stunned, knocked back or paused. The host needs none.

Verify: `game/realtimenet/LocalMotionPredictor.test.ts`

### Step 14: Admin commands and live speed
Depends on: Step 12
Model: sonnet
Files: `game/admin/adminCommandTypes.ts`, `game/admin/adminCommandHandlers.ts`, `game/admin/setBasePace.test.ts` (new), `game/realtimenet/RealtimeBattleNet.ts`, `ui/components/realtime/RealtimeSpeedControl.tsx` (new), `ui/pages/realtimeBattle/RealtimeBattlePhase.tsx`

- [ ] New admin command `{ kind: 'setBasePace'; pace: number }`, code 10: validates the range and calls `timeManager.setBasePace(pace, engine.gameTick)`
- [ ] Real-time path for all admin commands: the joiner sends an `admin` input. The host first records it with the existing `appendAdminCommand` endpoint, which checks that the issuer's account is an admin, and stamps it into a tick only if that succeeds. Use `atTick` = the `hostTick` returned by the last snapshot save + 1, which the server accepts; the row is only the permission check and audit record. Wait for a running snapshot upload first, or that tick is already in the past.
- [ ] `RealtimeSpeedControl`: 25 / 50 / 75 / 100 %, shown to admins only

Verify: `game/admin/setBasePace.test.ts`, existing `game/admin/*.test.ts`

### Step 15: Two-player test and scenarios
Depends on: Step 12, Step 14
Model: opus (end-to-end determinism with a hostile fake network)
Files: `game/realtimenet/realtime.twoClient.test.ts` (new), `testing/scenarios/general/realTime.ts` (new), `testing/scenarios/registry.ts`

- [ ] Host and joiner on real engines over a fake mesh (model: `game/battlenet/meshOrders.twoClient.test.ts`), fingerprints equal on every shared tick through: start, both walking and casting, delay and jitter, pause with orders given, link loss then continue without then rejoin, a forced desync that heals, a live speed change, and victory on the last tick reaching the joiner
- [ ] AbilityTest scenarios, high level: "walk, cast and combo at half speed" and "pause, queue, resume"

Verify: `game/realtimenet/realtime.twoClient.test.ts`, `testing/scenarios/registry.test.ts`, then `npm run test:sim`

### Step 16: Docs
Depends on: Step 13, Step 14
Model: sonnet
Files: `game/realtime/AGENTS.md` (new), `game/realtimenet/AGENTS.md` (new), `docs/game-sync-plan.md`, `.claude/skills/game-sync-data-flow/SKILL.md`, `.claude/skills/game-engine/SKILL.md`, `.claude/skills/battle-camera/SKILL.md`

- [ ] `AGENTS.md` for each folder: files, isolation rules, tick position, rebase flow, pause reasons, how a rollback version would plug in
- [ ] Short pointers from the sync, engine and camera docs; say plainly that the turn-based rules do not apply to real-time battles.

Verify: none (docs)

### Step 17: Final verification
Depends on: all other steps
Model: sonnet
Files: any file of the step that owns a failure

- [ ] `npm run lint:changed`, `npx tsc --noEmit`, every test file listed under **Verify** once, the PHP checks, then `npm run test:sim`
- [ ] Turn-based regression, unit: `game/battlenet/` and `game/interaction/` test folders once
- [ ] `git diff --stat` shows no change to the files named in isolation rule 1
- [ ] Browser, real time: solo battle; two browser sessions (see the **session-testing** skill) through start, pause from each side, link loss (close the joiner's tab), rejoin, host reload, victory
- [ ] Browser, turn-based: one mission played with the setting off
- [ ] Measure tick cost in the largest castle mission with the performance log (see **performance-debugging**) and write the numbers here. If p95 is above about 8 ms, report it: 60 ticks a second leaves little room for drawing.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 7, 8, 9 | Contracts, plus three independent pieces |
| 2 | Steps 2, 4, 5, 10 | Engine clock, steering, sequencer, input; disjoint files |
| 3 | Steps 3, 11 | |
| 4 | Step 6 | Edits `GameEngine.ts` after 2 and 3 |
| 5 | Step 12 | Everything meets. **User checkpoint afterwards** |
| 6 | Steps 13, 14 | Disjoint files |
| 7 | Steps 15, 16 | |
| 8 | Step 17 | Final verification |

## Agent Instructions

- Run by `/jp-implement-plan docs/plans/real-time-mode.md`. The invoking agent is the **orchestrator only**: it runs ready steps in parallel workers (Sonnet unless the step says `opus`), owns this file, checks each wave and reports to the user. See `.claude/skills/jp-implement-plan/SKILL.md`.
- A worker does exactly one step, edits only that step's files, does not edit this plan, reports one line per item, and stops without spawning agents.
- **Pause after Step 12** and hand over to the user for the solo check before starting Step 13.
- Tests: write them per step but do not run Vitest until Step 17. Per step run ESLint on your own files, plus `npx tsc --noEmit` when crossing interfaces. Vitest only (never Jest), never `npm run test:all`.
- If a step seems to need an edit to `BattleNet`, `BattlePhase.tsx`, `PlayerInteractionManager`, `InteractiveTargetingSession` or `OrderPauseController`, stop and report it as a question.
- Skills: **working-on-minion-battles**, **game-engine**, **time-dilation**, **game-sync-data-flow**, **webrtc-lobby-mesh**, **battle-camera**, **editing-and-creating-components**, **ability-tests**, **scoped-testing**. Also read "Build the engine, not the feature" in `app/js/games/minion_battles/AGENTS.md`.

## Risks

| Risk | Handling |
|---|---|
| Balance was made for turns. Without unlimited thinking time, missions may be much harder. | Speed setting and live control; expect tuning after the checkpoint. |
| Some player pairs never get a WebRTC link (STUN only, no relay). | Clear notice and "continue without". A TURN relay would fix it, but needs hosting. |
| Browsers may compute some maths slightly differently. | The existing game has the same risk; here it heals with a rebase, a pause of roughly a second. |
| Large missions may be too heavy at 60 ticks a second. | Measured in Step 17. |
| A few abilities may rely on mid-cast pausing. | All picks come first; the ones that feel wrong get fixed after the checkpoint. |

## Out of scope

Rollback, a TURN relay, controlling several units, real-time Reactions, tutorials, replays of real-time battles, gamepad and touch controls, rebinding keys, moving the host role mid-battle.
