# Minion Battles — agent guide

## General note

- This is a legacy project, so not everything will follow the conventions listed here. These are not instructions on where to find files. They are instructions on where to put them.

## Build the engine, not the feature

Minion Battles is a game engine with content on top. Every gameplay request is a chance to add or extend a reusable system; never ship a one-off.

- **Properties over code.** Express behaviour as data on a definition or instance (e.g. `hitPolicy`, projectile travel modifiers, terrain clear specs), not as special cases inside an ability or manager.
- **Generalize the request.** Before implementing "X does Y", ask what family Y belongs to and who else will want it (e.g. "Rock Spike clears ground effects" implies wind clearing air, explosions clearing both, and non-grid-aligned projectiles). Design the system for the family; ship the requested case as its first user.
- **Reuse before adding.** Extend existing building blocks (CastBehaviours, hitbox specs, `abilityEvents` effects and presets, tile helpers) before writing new ones. A new building block must be usable by a second ability without changes.
- **Definitions and presets.** Static rules live in `*_defs` / registries (with flags rather than special cases); common configurations get named presets.
- **One entry point per system,** with an EventBus event for side effects (VFX, AI, reactions) instead of every caller doing its own follow-up.
- **Deterministic and serializable.** New state round-trips `toJSON`/`fromJSON` and behaves identically in preview (ITS) and committed runs.
- **Name the clock.** Time-dependent gameplay uses world, local, tick or wall time deliberately (cast elapsed via `getCastElapsed`; haste/slow via `TimeDilationBuff` / `Buff.timeModifier`, never in ability code). See `game/time/AGENTS.md`.
- **Cost-aware, not premature.** Prefer indexed lookups on hot paths, and instrument new systems with `tickPerformanceTracker` rather than guessing.
- **When a request reads as a one-off,** propose the general version (and its extension points) before implementing; ask if the generalization is unclear.

## Two modes: turn based (primary) and real time (experimental)

Battles are turn based by default: they pause whenever a player has to give an order. A lobby setting, off by default, plays the same missions, abilities and units in **real time** instead (`battleRules.realTime`): no order pauses, solo or multiplayer.

- **Turn based is the primary mode of the game.** Put your focus into making sure it works: design, balance and test for it first, and never make it worse to suit real time. With the rule off, nothing of real time may exist in a battle (`game/realtime/offModeGuard.test.ts`).
- **Keep real time in parity.** A new or changed ability, unit, mission, objective or UI feature should also work in real time. Get this from shared engine code, not from a second implementation of the feature.
- **Ask when the modes would behave differently.** If something you are implementing would behave differently in real time, do not pick the behaviour yourself. Ask the user what should happen in each mode, saying what turn based does and what the options for real time are. Differences the user has already decided are in `docs/plans/real-time-mode.md`.

Signs that a change will differ between the modes:

- It pauses for the player or needs an answer mid-battle: order pauses, Reactions (not offered in real time), Combo and conditional cancels (a short window in real time), picking targets during a cast.
- It relies on planning while time stands still: move and cast previews, or anything measured in turns or rounds.
- It adds a player input, order type or admin command. Real time has its own input handling, network layer and battle page, so a change to `BattleNet`, `PlayerInteractionManager` or `BattlePhase` does not reach it.

Real time code: `game/realtime/` (simulation), `game/realtimenet/` (network), `game/realtimeInput/` (keys and clicks), `ui/pages/realtimeBattle/` and `ui/components/realtime/` (page and HUD).

## Folder structure

- Frontend for this game: `app/js/games/minion_battles/*`
- Backend (PHP API, checkpoints, etc.): `backend/*`
- HTTP helpers for this game live in `app/js/games/minion_battles/api/`, wrapping the project-wide `app/js/LobbyClient.ts`.

Paths below are relative to `app/js/games/minion_battles/`. **Do not treat this guide as a complete file index**—open the folder or use search; filenames drift in a legacy codebase. Step-by-step workflows for agents live under **`.cursor/skills/`** (e.g. **working-on-minion-battles**, **minion-battles-assets**, **creating-an-ability**, **editing-card-behaviour**, **working-with-hitboxes**, **game-engine**, **game-sync-data-flow**, **missions**, **modifying-spawn-definitions**, **narrative/narrative-hub**, **writing-style-***).

**Multiplayer ticks:** **`serverTick`** = heartbeat **`hostTick`** = authoritative last completed. **`clientTick`** = local **`gameTick`**. Parallel batch = **`orderBatchAtTick`** / **`pausedAtTick`** on heartbeat ( **`waitingForOrders.atTick`** ). See **`.cursor/skills/game-sync-data-flow/SKILL.md`**.

### Directory layout

| Directory | Purpose |
|-----------|---------|
| `game/` | Simulation and presentation: engine, state, renderer, camera, events, light grid, shared wire/runtime types, `GameObject`, and subfolders. |
| `game/admin/` | Sync-safe admin commands (join character, summon, take over, heal/kill/move, world modifiers): order rows the host records at a pause plane, applied before unit orders. See `game/admin/AGENTS.md`. |
| `game/managers/` | Slices of battle state (units, cards, projectiles, level events, special tiles). (`EffectManager` and `EffectEmitterManager` moved to `game/effects/`.) |
| `game/deathEffects/` | Death VFX; standard purple Darkness dissolution is centralized in `darkCreatureDissolutionDef.ts` (see **writing-style-enemies** / **working-on-minion-battles** skills). |
| `game/deathSequences/` | Cinematic (boss) deaths: pause → animation → resume, attached via `UnitDefEntry.deathSequence`. See its `AGENTS.md`. |
| `game/units/` | Unit model, factories, `GenericEnemy`, AI under `unitAI/`, optional enemy archetype helpers under `dark_animals/`. |
| `game/units/unit_defs/` | Per-`characterId` baselines (`unitDef.ts`, `unitConstants.ts`), including optional **`creatureType`**. |
| `game/units/dark_animals/` | Darkness-flavoured enemy factories or spawn templates co-located with that theme. |
| `game/units/unitAI/` | AI runner, trees, and behaviour modules (grouped subfolders by tree/archetype). |
| `game/effects/` | In-battle effect runtime objects: `Effect.ts`, `EffectManager.ts`, `EffectEmitter.ts`, `EffectEmitterManager.ts`. See `game/effects/AGENTS.md` for the Effect/EffectEmitter system. |
| `game/effect_defs/` | Visual effect definitions (replaced the old `game/effectDef.ts`). |
| `game/spellCircles/` | Spell circles: the tree-styled windup visual around a charging caster (style registry, `spawnSpellCircle`). Painters in `game/effect_defs/spellCircleEffects.ts`; usage rules in the **creating-an-ability** skill. |
| `game/visibility/` | Unit senses (vision, hearing, tremorsense) and presentation-only team perception that decides how enemies are drawn. See `game/visibility/AGENTS.md`. |
| `game/boardPieces/` | Units that move square to square like chess pieces: movesets as data, move generation and choice, the `boardPiece` component's activate-then-play cycle. See `game/boardPieces/AGENTS.md`. |
| `game/directors/` | Mission-declared, serialized per-tick controllers that coordinate a set of units (the Great Hall's Chess Board director). See `game/directors/AGENTS.md`. |
| `game/time/` | Time dilation: tempo, local clocks, world pace, step pieces, Time Stop. Read `game/time/AGENTS.md` (and the **time-dilation** skill) before touching any clock, `gameTime`, or cast elapsed. |
| `game/conjuredWeapons/` | Conjured weapon definitions (with their art) and the equip / release runtime. Content registers weapons. See `game/conjuredWeapons/AGENTS.md`. |
| `game/fieldObjects/` | Dropped weapon tokens and placed deployables (`DeployableDef`: turret, Repair Post), landing, concealed arrival. See `game/fieldObjects/AGENTS.md`. Engine code must not import content folders (`game/contentLayering.test.ts`). |
| `game/lightSources/` | Light source runtime objects. |
| `game/projectiles/` | Projectile runtime objects. |
| `game/specialTiles/` | Special tile runtime objects. |
| `ui/components/` | Reusable React battle UI. |
| `ui/pages/` | Full-screen or phase-level React surfaces (lobby-adjacent flow, battle shell, editors). |
| `api/` | Minion Battles HTTP facade and DTO-style types for lobby payloads. |
| `assets/` | Shared game media (sprites, story art, music/sfx). See `assets/SKILL.md`. |
| `music/` | Playlist catalog, persisted volume/mute, and the dual-channel music controller. See `music/AGENTS.md`. |
| `pathfinding/` | NavGrid, A*, GoalField, smoothing, and PathfindingManager (turns walk goals into sparse waypoint paths). See `pathfinding/AGENTS.md`. |
| `terrain/` | Bedrock grid, terrain manager. See `terrain/AGENTS.md` (mutable floor/ground/air overlays live on `game/TerrainLayerManager`; pathfinding guide at `pathfinding/AGENTS.md`). |
| `abilities/` | Ability classes, timings, targeting, CastBehaviours, previews. See `abilities/AGENTS.md`. |
| `crowdControl/` | Hard CC apply paths, knockback keywords, boss CC armour. See `crowdControl/AGENTS.md`. |
| `card_defs/` | One folder per card/ability definition asset. Tree voice for card text lives in each core's `AGENTS.md`: Blood Mage `03_blood_mage/`, Command `07_command_core/`, Light `08_light_core/`, Gravity `09_gravity_core/`, Armory `10_armory_core/`, Storm `13_storm_core/`, Water `15_water/`, Winddancer `17_winddancer_core/`, Earth `05_earth_core/`.Boss fight guide: the Jailor `19_enemy_jailor/AGENTS.md`. |
| `character_defs/` | Playable character definitions, portraits, items, loadout resolver. See `character_defs/AGENTS.md`. |
| `constants/` | Shared numeric/template constants (enemy templates re-export from `game/` where appropriate). |
| `buffs/` | Buff defs and runtime buff logic. |
| `storylines/` | Campaign storyline modules and per-line `missions/`. |
| `resources/` | In-battle resource types (mana, rage, etc.). |
| `themes/` | Ability themes: each group's colours by role (primary, secondary, shade, font), colour utilities, and the SVG palette guard. Pick colours by role, not hex. See `themes/AGENTS.md`. |
| `hitboxes/` | Hitbox shapes for ability collision. |
| `utils/` | Shared helpers. |
| `worldModifiers/` | Battle-wide declarative rule system: defs, runtime manager, built-in handlers, serialization. See `worldModifiers/AGENTS.md`. |
| `tutorials/` | Per-player battle tutorials carried by account knowledge: types and pure rules (content lives in `storylines/*/tutorials.ts`). See `tutorials/AGENTS.md`. |

## Architecture for the game state

The following uses a **model / view / controller** lens as a **mental model only** (not a specific React or framework pattern).

| Role | Responsibility |
|------|----------------|
| **Model** | **Persisted:** JSON on the server (checkpoints, orders, lobby game payload). **Runtime:** in-memory **GameObjects** deserialized from or derived from that data. |
| **Controller** | No single owner; combine **command** application, action-style APIs on the domain, and **API calls**. Only approved **mutation entry points** may change state (see below). |
| **View** | Mostly React; UI actions should delegate to the domain. The battle canvas mounts in React but should re-render rarely. |

### Persisted vs runtime model

- **Persisted model** — What crosses the network or disk: checkpoint snapshots, queued orders, and lobby-level game JSON. It is authoritative for **recovery, catch-up, and desync repair**, not for every frame of local UI.
- **Runtime model** — The live object graph on the client (**GameState**, managers, **GameEngine** tick). This is what gameplay and rendering read during a session.

### Multiplayer authority (target)

- **Host runtime** — The host's simulation (tick loop + application of **commands**) is **canonical** for battle progression.
- **Server** — Stores **checkpoints** and **orders** so clients can reconnect, non-hosts can submit orders, and state can be verified.
- **Non-host clients** — Run a local copy of the simulation for responsiveness; they **verify** against server-delivered snapshots / hashes and **resync** when they diverge. They do not treat minimal polling as "correcting" the host's sim.

### Data flow lifecycle

The following traces every hop data makes between layers. Code that adds a new sync feature, API call, or rendering path should follow these pipelines; do not skip layers (e.g. do not deserialize checkpoints inside `GameSyncContext`, and do not call `LobbyClient` from inside `GameEngine`).

#### Server → client → runtime objects → canvas (read path)

```
Server (PHP)
 │  stores lobby state, checkpoint JSON, queued orders
 │
 ▼
LobbyClient  (app/js/LobbyClient.ts)
 │  HTTP — lobby state, snapshots, orders (pending + applied), heartbeat
 │
 ▼
GameSyncContext  (app/js/contexts/GameSyncContext.tsx)
 │  Polls lobby JSON + lobby messages only (non-battle phases / resync hooks).
 │  Does NOT own battle heartbeat or checkpoint I/O.
 │
 ▼
App.tsx → Game.tsx  (phase routing, lobby-level React state)
 │  Syncs phase, selected mission id, selections, equipment into React state.
 │  Passes initialGameState blob to the active phase component.
 │
 ▼
BattlePhase  (ui/pages/BattlePhase.tsx)
 │  Creates BattleSession + createBattleNet(HostBattleNet | ClientBattleNet).
 │  Bridges React UI ↔ engine: targeting state, order submission.
 │
 ▼
GameEngine.fromJSON()  (game/GameEngine.ts)
 │  Deserializes SerializedGameState into the live object graph.
 │  Delegates to manager restoreFromJSON() and per-object fromJSON().
 │  This is the ONLY place where raw JSON becomes GameObjects.
 │
 ▼
GameEngine tick loop  (fixedUpdate @ 60 Hz, pauses when game pauses)
 │  Advances simulation: orders, abilities, movement, AI, projectiles,
 │  effects (EffectManager.gameUpdate), effect emitters (EffectEmitterManager.update),
 │  round boundaries, victory/defeat.
 │  Managers own slices; engine orchestrates step order.
 │
 │  renderUpdate (every rAF frame, regardless of pause)
 │  Purely visual Effects advance via EffectManager.renderUpdate(realDt).
 │  EffectEmitterManager.renderUpdate runs ContinuousEmitters each frame;
 │  emitters with emitWhilePaused:true continue firing during pause.
 │
 ▼
BattleCanvas  (ui/components/BattleCanvas.tsx)
   requestAnimationFrame loop calls GameRenderer.render(engine, camera, targetingState).
   Reads live engine state (units, effects, terrain, tiles).
   Mutates only Camera (pan, zoom, follow) — never domain objects.
```

#### Client → server (write path)

```
Player input (click, ability, right-click move)
 │
 ▼
BattlePhase.submitOrder()
 │  Builds a BattleOrder, calls engine.applyOrder().
 │
 ▼
GameEngine applies order at current or next tick
 │  On pause-for-orders, fires onCheckpoint(tick, toJSON(), pendingOrders).
 │
 ▼
BattleSession / BattleNet (host)
 │  On engine pause: saveBattleSnapshot POST; on parallel batch complete: merge-applied POST
 │  (pending_orders → applied_orders) then peers poll GET /orders / heartbeat.
 │
 ▼
LobbyClient POST /api — checkpoints, merge-applied, append pending orders.
```

#### Non-host order submission

```
Non-host player submits order
 │
 ▼
BattlePhase → BattleNet.submitOrder → LobbyClient.appendBattleOrder (pending queue).
 │
 ▼
Peers poll heartbeat + GET /orders (merged pending+applied) → BattleNet applies remote orders.
 │
 ▼
BattlePhase calls engine.queueOrder() + engine.resumeAfterOrders()
   Engine applies the order at the correct tick.
```

### Mutation and controller boundaries

Domain state may change only through a **defined set of entry points**:

- The **tick / fixed update** path (simulation step).
- **Command handlers** that apply player or AI **commands** at the appropriate tick (see **Commands**).
- **Load / apply snapshot** (full state replace or controlled merge from checkpoint JSON).

Arbitrary React handlers, canvas code, or API success callbacks must **not** mutate nested GameObject fields directly; they should go through those entry points (or thin facades that delegate to them).

#### Accepted exceptions

The following direct mutations exist outside the three entry points above and are **intentional**:

- **Bootstrap / resync writes.** `BattlePhase.loadGameState` (or the future `BattleSession`) directly sets `engine.synchash` and `engine.isPaused` when constructing or rebuilding the engine from a snapshot. This is effectively part of the "load snapshot" path — treat it as such, not as a violation to fix.
- **Movement preview.** On right-click, `BattlePhase` calls `unit.setMovement(gridPath)` for immediate visual feedback **before** the order is submitted via `engine.applyOrder()`. The canonical state comes from the next order+tick cycle; the preview is a UX shortcut. Do not remove this pattern.
- **Camera.** `BattleCanvas` freely mutates the `Camera` (pan, zoom, follow). Camera is **ephemeral view state**, not domain state — it is never serialized or checkpointed.

### Commands (BattleOrder / OrderAtTick)

Player and AI inputs are represented as **`BattleOrder`** records (`unitId`, `abilityId`, `targets: ResolvedTarget[]`, optional `movePath`), defined in `game/types.ts`. Orders are scheduled for a specific game tick via **`OrderAtTick`** (`{ gameTick: number; order: BattleOrder }`).

- `GameEngine.applyOrder(order)` — queues at the current or next tick depending on pause state.
- `GameEngine.queueOrder(atTick, order)` — queues for a specific future tick; applies immediately if `atTick === gameTick`.
- `pendingOrders: OrderAtTick[]` is serialized into checkpoints so replay from a snapshot stays **deterministic**.

### React

- Use React for UI elements.
- React components live in `ui/components/` (reusable UI) and `ui/pages/` (full-screen / phase-level surfaces).
- Do not put game logic in React. React should call into the domain (commands, facades, or engine APIs) to change state.
- Recovery pulse particles (round marker -> cards that regained charges) are implemented in `ui/components/CardHand.tsx` via the `pulseParticles` state and render loop; this is the place to adjust count, trajectory, and timing.

### Battle canvas (Pixi / WebGL)

- React **mounts** the canvas, wires **input** (clicks, drag, keys), and passes stable references (e.g. engine, renderer).
- **Per-frame drawing** reads **runtime model** state on a **stable cadence** (e.g. `requestAnimationFrame`) or an explicit subscription; React itself does **not** drive the simulation tick.
- The canvas layer does **not** own authoritative rules (damage, legality, turn order); it sends **intents** that become **commands** through the same mutation boundaries as the rest of the UI.

### Component responsibilities and the BattleSession target

Today `BattlePhase` is a monolithic React component (~800 lines) that mixes engine lifecycle, sync bridging, order submission, targeting UI, and rendering. The target is to extract a **`BattleSession`** class that owns the non-React concerns, leaving `BattlePhase` as a thin React shell.

#### Target split

| Component | Owns | Reads | May mutate |
|-----------|------|-------|------------|
| **`BattleSession`** (class, `game/BattleSession.ts`) | `GameEngine`, `Camera`, `GameRenderer`; engine lifecycle (`loadFromSnapshot`, `loadFreshMission`, `destroy`); order submission (`submitOrder`, `skipTurn`); sync bridge API (`getSnapshot`, `applyRemoteOrders`, `fullResync`). | Mission defs for initialization. | Engine state (via defined entry points only). |
| **`BattlePhase`** (React, `ui/pages/BattlePhase.tsx`) | Targeting / interaction state (`selectedCard`, `currentTargets`, `mouseWorld`, `pendingMovePath`). Creates `BattleSession` on mount, destroys on unmount. Subscribes to session events for React state. Registers session with `GameSyncContext` via `BattleCallbacks`. | Session (for engine/camera/renderer refs to pass to children). | React state only. Calls `session.submitOrder()` — never mutates engine directly. |
| **`GameSyncContext`** (React context, `app/js/contexts/GameSyncContext.tsx`) | Unified poll loop, network I/O timing, checkpoint saves, order submission to server. | Engine state via `BattleCallbacks` (delegates to session methods). | Network requests only; never touches engine or GameObjects. |
| **`BattleCanvas`** (React, `ui/components/BattleCanvas.tsx`) | `requestAnimationFrame` render loop. | Engine, `Camera`, `GameRenderer`, targeting state — all read-only except `Camera`. | `Camera` (pan, zoom, follow) — view state only, never domain objects. |
| **`GameRenderer`** (class, `game/GameRenderer.ts`) | Drawing logic, sprite management. | Engine state (units, effects, terrain, tiles, light grid). | Canvas pixels only. |
| **`Game.tsx`** (React, root component) | Phase routing, lobby-level state (phase, selected mission id, selections, equipment). | `gameData` from `GameSyncContext`. | Lobby-level React state. Passes `initialGameState` blob to phase components. |

#### Data flow with BattleSession

```
GameSyncContext
  │  BattleCallbacks delegate to session methods:
  │    getEngineSnapshot → session.getSnapshot()
  │    onFullResync      → session.loadFromSnapshot(state)
  │    onOrdersReceived  → session.applyRemoteOrders(orders)
  │
  ▼
BattleSession                          BattlePhase (React)
  │                                      │
  │  loadFromSnapshot() / loadFresh()    │ creates session on mount
  │  engine.start()                      │ subscribes to session events:
  │  engine tick loop runs               │
  │  ── event: waitingForOrders ──────▶  setWaitingForOrders(), setIsPaused()
  │  ── event: roundChanged ──────────▶  setRoundNumber()
  │  ── event: cardsChanged ──────────▶  setMyCards()
  │  ── event: victory / defeat ──────▶  onVictory() / onDefeat()
  │                                      │
  │  submitOrder(order) ◀────────────── targeting resolves → calls session
  │    engine.applyOrder()               │
  │    saveCheckpoint() via sync         │
  │                                      │
  │  getEngine() ──────────────────────▶ BattleCanvas reads engine + camera
  │  getCamera()                         rAF render loop (read-only)
```

#### Why this split

- **No ref gymnastics.** Today `loadGameState` takes a params bag with 6 refs and 5 `setState` functions because a standalone function needs to reach back into React. `BattleSession` owns its own state — no refs needed.
- **Stable sync bridge.** Today `BattleCallbacks` are closures registered in a `useEffect` that reference `engineRef.current`. With `BattleSession`, callbacks are methods on a stable object instance — no stale closures.
- **Testable without React.** Engine lifecycle, order submission, and checkpoint flow can be unit-tested by constructing a `BattleSession` directly.
- **Clear event boundary.** Instead of `loadGameState` calling `ctx.setRoundNumber(engine.roundNumber)` through a params bag, the session emits typed events. React subscribes.
- **Targeting stays in React.** Card selection, target resolution, and movement preview are inherently UI interactions. They stay in `BattlePhase` but become easier to follow because session management noise is gone.

#### State domains

There are three distinct state domains with different lifecycles:

- **Lobby state** (`MinionBattlesState` in `state.ts`): phase, selected mission id, character selections, equipment. **Server-authoritative.** Lives in React state, synced via polling. Mutations go through `LobbyClient` API calls → server → next poll.
- **Battle state** (`SerializedGameState` in `game/types.ts`; runtime data on `GameEngine.state` / `GameState`): units, terrain, cards, tick, orders. **Host-authoritative.** Owned by `BattleSession` via `GameEngine`. Persisted as checkpoints. Mutations go through tick loop and order application only.
- **Interaction state** (targeting): `selectedAbility`, `selectedCardIndex`, `currentTargets`, `mouseWorld`, `pendingMovePath`, `waitingForOrders`. Lives in `BattlePhase` as React state and refs. This is neither domain state nor purely view state — it bridges UI intent and command submission. `BattlePhase` maintains a `targetingStateRef` that the rAF render loop reads without triggering React re-renders. Targeting resolution logic lives in `abilities/targeting.ts` (`resolveClick`, `validateAndResolveTarget`). Preview rendering is driven by `AbilityStatic.renderTargetingPreview` functions called from `GameRenderer`. It is acceptable for this state to be ephemeral — it is never checkpointed or synced.

Do not conflate these — they have different sources of truth, different persistence mechanisms, and different mutation paths.

### GameEngine + GameState (runtime battle state)

**`GameEngine`** orchestrates the simulation: tick loop, scheduling, order application, and callbacks. **`GameState`** (`game/GameState.ts`) owns the mutable battle data: `EventBus`, timing scalars, terrain handle, `pendingOrders`, and all **managers** (units, projectiles, effects, cards, special tiles, level events). `GameEngine` exposes the same public API as before via getters/setters that delegate to `engine.state`.

- **Runtime state** — Lives on `GameState`; `GameEngine` forwards `EngineContext` (timing, terrain, collections) to managers.
- **Serialized form** — `SerializedGameState` (`game/types.ts`) is the checkpoint/wire format. `GameEngine.toJSON()` / `fromJSON()` coordinate deserialization and call each manager's `toJSON` / `restoreFromJSON` on `engine.state`. `GameEngine.fromJSON()` remains the only place that deserializes a snapshot into the live object graph.
- **`EngineContext`** — The interface managers use to reference the engine without depending on the full class. It defines the contract (timing fields, `EventBus`, terrain, collection accessors, add/get helpers). New manager code should depend on `EngineContext`, not `GameEngine` directly.

### EventBus

`GameEngine` owns a typed **`EventBus`** instance (`game/EventBus.ts`). The bus provides `on`, `off`, `emit`, and `clear` methods, all typed via `GameEventType` and `GameEventDataMap`.

**Current events:**

| Event | Payload type | Emitted by |
|-------|-------------|------------|
| `damage_taken` | `DamageTakenEvent` | `Unit.takeDamage` |
| `unit_died` | `UnitDiedEvent` | Unit death logic (`killUnit` in `game/units/pendingDeath.ts`: a unit killed in a `carriesDead` hover flight stays at 0 HP and dies when the carry ends) |
| `round_end` | `RoundEndEvent` | `GameEngine` fixed update |
| `turn_end` | `TurnEndEvent` | `GameEngine` (resume after orders) |
| `turn_start` | `TurnStartEvent` | *(declared but not yet emitted)* |
| `ability_used` | `AbilityUsedEvent` | `GameEngine` (after executing ability) |
| `projectile_hit` | `ProjectileHitEvent` | `Projectile` collision |

**Subscribers:** `GameEngine.registerCoreEventListeners()` wires engine-level reactions (e.g. `unit_died`, `round_end`). `Resource` subclasses (`Mana`, `Rage`) subscribe/unsubscribe for gain-on-event behavior. `GameRenderer` subscribes to `damage_taken` for hit-flash visuals.

**Damage source (`DamageSource`):** `DamageApplyOptions.source` (`{ kind: 'ability' | 'buff' | 'terrain' | 'hazard' | 'other'; abilityId?; buffType?; terrainEffectType? }`) says what dealt a hit, and `damage_taken.source` carries it for observers such as the combat log. Gameplay never reads it. Attacks get it for free: `dealAttackDamage` tags the hit with `AttackBlockedInfo.abilityId` (set by `tryDamageOrBlock` and by projectiles from `sourceAbilityId`) unless the caller passes its own `source`. Direct `takeDamage` calls pass one themselves (bleed → `buff`, Lifted / Gravity Locus / hover-flight impacts → the originating `ability`, standing-damage and thorns → `terrain` with the effect type, drowning and darkness corruption → `hazard`). It survives the frozen-hit queue (`PendingFrozenHit.source`, serialized with the hit) and damage-link redirects (`DamageRedirectedEvent.source`).

The bus is passed into managers and `Unit.fromJSON` during deserialization. Listeners are cleared and re-registered on `fromJSON` / teardown.

### Camera and view state

`Camera` (`game/Camera.ts`) is **ephemeral view state** — it is not part of `SerializedGameState` and is never checkpointed. `BattlePhase` creates `new Camera(...)` in `loadGameState` and stores it on a ref. The canvas layer (`BattleCanvas`) mutates it freely (pan, zoom, follow via `centerOn` / `setFocusTarget` / `panBy`), and `GameRenderer.render` reads it to position the Pixi `gameContainer`. `BattlePhase` uses `camera.screenToWorld` for input resolution.

It is acceptable for the canvas layer to mutate `Camera` on every frame — this is not domain state and does not need to go through engine mutation boundaries.

### Managers

See [game/effects/AGENTS.md](game/effects/AGENTS.md) for the Effect/EffectEmitter system.

- Each **manager** owns a **slice** of **GameObjects**: storage, **invariants** for that slice (valid add/remove, lookups), and behavior that is **local** to that slice.
- **Cross-manager** rules default to the **GameEngine** (facade) or to **domain events** on the **EventBus** — pick one primary style per feature and avoid ad hoc cross-calls from UI.

### Snapshot-shaped vs derived state

- **Snapshot-shaped** types appear in (or nest under) persisted JSON. They implement **`toJSON`** and **`fromJSON`** (or factories) and round-trip with the snapshot.
- **Nested snapshot** pieces exist only **inside** a parent's JSON blob; they implement **`fromJSON`** as needed and are serialized **only** as part of the parent's `toJSON`, not as standalone checkpoint roots.
- **Derived / ephemeral** state can be recomputed from the snapshot + tick (e.g. cached pathfinding, purely visual interpolations). It is **not** written to checkpoints; rebuild it after load or on demand.

Rules for what belongs in snapshots:

- If a value can be **derived entirely** from another GameObject's context and the tick, prefer **derived / ephemeral** over a standalone snapshot type.
- **Snapshot-shaped** parents should **recursively** include nested snapshot types in their serialized shape (especially under managers).

**Root assembly for network transfer:** only the **root snapshot builder** (typically coordinated by **GameEngine**) assembles the wire payload; it may call `toJSON` on children as part of that assembly.

**TerrainManager is derived, not snapshot-shaped.** `TerrainManager` (`terrain/TerrainManager.ts`) wraps `TerrainGrid` and `Pathfinder` but is **not** serialized with `GameEngine.toJSON()`. Terrain is rebuilt from the mission definition on load: `mission.createTerrain()` → `new TerrainManager(terrainGrid)`, then passed into `GameEngine.fromJSON(snapshot, playerId, terrainManager)` or `prepareForNewGame({ terrainManager, ... })`. The same mission must always produce the same terrain, so terrain is deterministically derived from mission data and does not need to appear in checkpoints.

#### Layout on disk

Matches **Directory layout**: `game/` holds engine, managers, and GameObjects; `game/units/` holds runtime units and `unit_defs/` for static per-`characterId` data (including optional **`creatureType`**). Use the tree as navigation, not a closed file manifest.

### Missions and level flow

- **Mission / story** concerns (objectives, spawn waves, terrain assembly, narrative gating) stay **data-driven** under the existing **`storylines/` / `missions/`** style trees where possible.
- Orchestration that is not the battle tick itself (e.g. picking a mission, phase transitions) is **not** the same as **GameEngine**; keep it in **phase / UI** modules or a thin **mission coordinator** that does not absorb per-tick simulation.

### Object definitions

- A GameObject holds **instance** state (position, AI state, current health/resources, etc.). Many **kinds** of the same object type can exist.
- Example: a **GameUnit** has runtime fields and a **unit type** that references a **unit_def** (image, max health, move speed, abilities, etc.). A GameUnit may override some def values; the def is the static baseline.
- **Definitions (`*_defs`)** are **immutable at runtime** after load: no mutating def objects during ticks. Overrides and dynamic values live on the **instance**.
- Unit definitions live in `game/units/unit_defs/`; runtime unit construction and `Unit` live in `game/units/`.

### `abilityEvents` authoring policy

- Prefer reusable presets over defining a new inline event rule.
- Prefer an inline event rule over a custom handler.
- If no inline primitive exists, prompt the user whether the behavior is one-off or should be generalized into a reusable condition/effect/preset.
- Custom handlers require a short explanatory comment.
- Within one event rule, conditions use AND semantics; across multiple event rules, matching uses OR semantics.
