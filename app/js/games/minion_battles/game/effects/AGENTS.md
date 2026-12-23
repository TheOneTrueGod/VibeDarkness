# Effects System Architecture

This directory contains two distinct classes of objects that both produce visual output:

---

## 1. Effect — purely visual, render-tick animated

`Effect` objects are short-lived visual overlays (impact flashes, particles, floating numbers, etc.) with no game-state side effects. They animate every render frame via `renderUpdate(realDt)`.

### Effect.renderUpdate(realDt)

- Runs **every render frame** (called by `EffectManager.renderUpdate`).
- Advances `this.elapsed`, updates position/velocity, fires expiry check.
- Does **not** access engine context.
- All effects are purely visual — there is no `isGameDriven()` method or `update()` game-logic method.

### TorchProjectile landing

`TorchProjectile` effects set a `landingPending` flag on their `effectData` when travel completes (via `renderUpdate`). `EffectManager.gameUpdate` checks this flag each fixed tick and converts it into a `ctx.addLightSource(...)` call — this is the only remaining coupling between the effects system and engine context.

### Cast-bound effects and spell circles

An effect that belongs to one cast sets `effectData.castBound = { abilityId, castAt? }` and `ownerActorId` (`castBound.ts`). Each render frame `EffectManager` checks the owner still has that cast active; if it is gone before `castAt` (share of the effect's life where the cast lands), the effect freezes, `effectData.fizzle` ramps 0 to 1 over `CAST_BOUND_FIZZLE_SECONDS` of wall time, and it is removed. Painters fade with `castBoundAlpha(effect)`.

Spell circles (`game/spellCircles/spellCircles.ts`) are the main user: one style per core tree (`SpellCircleStyleDef`: effect type, radius, linger, colours), painted in `effect_defs/spellCircleEffects.ts` (storm, earth, light), `weaponEffects.ts` (the armory conjure orbit), `commandEffects.ts` (command) the data-driven `moteRingSpellCircle.ts` (`SpellCircleMoteRing`: a ring and rune band whose rim motes are a `rimMotes: { spec: MoteSpec, count }[]` list in the style data; used by `water`) and `gravitySpellCircle.ts` (`SpellCircleGravity`, the `gravity` vortex: a pure model in `spellCircles/gravityVortex.ts` that the Ideas previews draw too). A spec's `intensity` (0..1) is passed to every painter as `effectData.intensity`; the vortex blends from its light to its heavy look with it. A new circle that is "a ring shedding particles" should be a `SpellCircleMoteRing` style, not a new painter. They are owner-clocked, `'hold'` at a pause plane, and follow the caster. Spawn with `CastBehaviours.SpellCircle({ style })` or `spawnSpellCircle`. A spec's `opacity` (0..1) fades the whole circle through `castBoundAlpha`. Outside a cast, `spawnSpellCircleFlash` plays a circle that belongs to no cast (no `castBound`, so nothing fizzles it); a `grantResource` ability effect takes one as `spellCircle` to flash on the unit that gains (Gravity Shield's refund: `GRAVITY_GAIN_SPELL_CIRCLE`).

### Breeze lines, wind cut, wind scatter

Render-only, hash-seeded (never engine RNG), coloured through a theme plus `WIND_GRAY` so another tree can recolour them.

- **Breeze lines** (`breezeLines.ts`, painter `effect_defs/breezeLineEffects.ts`, effect type `BreezeLine`): thin streaks along the heading that slide back and fade, alternating primary and gray. `createBreezeLine(x, y, heading, style, rand)` takes the spawn point as the line's head. Presets `BREEZE_LINE_PRESETS`. Attach them with `PROJECTILE_PARTICLE_TRAIL_PRESETS.breeze()` (a `kind: 'breeze'` trail def; a def without `kind` stays a mote trail) or `BuffParticleAuraDef.breeze` (`BUFF_PARTICLE_AURA_PRESETS.breeze()` ~24/s, `.swiftBreeze()` ~8/s; emits only while moving, along the motion).
- **Wind cut** (`windCut.ts`, painter `effect_defs/windCutEffects.ts`, type `WindCut`): a large tapered blade that sweeps once, then fades. The sweep is data (`arc`, `line` with a fading scar, `spin`); presets `WIND_CUT_PRESETS.galeArc / crossCut / cycloneSpin`. `radiusPx` is measured from the caster's centre (add `caster.radius`); angles are positive clockwise on screen; `followUnitId` makes it ride a unit. `windCutColors(themeId)` builds the colours; `createWindCutBreeze` makes the timed edge breeze lines. `windCutHeadAngle` / `windCutTailAngle` are the smear's leading and trailing world angles; `windCutOuterRadius` is the outside of the smear.
- **Wind scatter** (`createWindScatter`, type `WindScatter`): the range-end break-up of a blade. Projectile defs spawn it from the def-level `IProjectileDef.onExpire?(proj, engine)` hook, called from `Projectile.triggerExpireEffect` (after the ability expiry trigger).
- **`resolveCastParticleAura(unit, engine)`** (`castParticleAura.ts`): the aura a unit wears because of its casting: the first active ability's `activeParticleAura`, else `swiftBreeze()` inside a Swift windup window. `GameEngine` chains it after the unit-def aura in the `BuffRenderEmitterSystem` resolver.
- The Winddancer spell circle (`style: 'winddancer'`, layers `windWall`, `windMotes`, `windPulse` in `spellCircles/windCircleLayers.ts`, stack `eyeOfTheStorm`) is a `layeredCircle` style.

### Adding a new Effect

1. Pick an `effectType` string (e.g. `'MySparkle'`).
2. Add rendering logic in `effect_defs/` keyed on `effectType`.
3. Optionally add position/motion logic to `renderUpdate()` in `Effect.ts`.
4. Construct it with `new Effect({ x, y, duration, effectType, effectData })` and call `engine.addEffect(effect)`.
5. Keep it purely visual — no `engine` access inside the effect.

### Fade cascades

`fadeCascade.ts`: a staggered run of fading polygons, each fading as the next appears, spawned all at once with `delay`s (the painters draw nothing until a section's delay elapses), so a short hit window can play a whole sweep. Visual only. `spawnArcCascade` lays `ArcSegmentFade` slices of a ring (`effect_defs/arcSegmentEffects.ts`); `createArcSegmentEffect` is the one segment, shared with `CastBehaviours.ArcSweep` (Whirl). `spawnBandCascade` lays `PolygonFade` sections (`effect_defs/polygonFadeEffects.ts`) along a straight bar; `bandAcrossSwing` makes that bar from a perpendicular swing's hitbox, so the effect stays inside it. The Armory's swing style uses the band (`ARMORY_SWING_CASCADE`).

### Motes (spirit particles)

`motes.ts` is the shared "spirit" particle: a flickering spark with a soft halo that rises and drifts. Describe one with a `MoteSpec` (`themedMoteSpec(themeId)` / `MOTE_PRESETS`); spawn with `createMote` (a render-only `Mote` effect), or draw one inside a larger painter with `drawMote` so every mote matches. Users:

- **Off a unit:** a `motes` entry on a particle aura (`BUFF_PARTICLE_AURA_PRESETS.spiritMotes()`), declared on a buff (`Buff.particleAura`) or on a unit def (`UnitDefEntry.particleAura`; the engine passes `getUnitParticleAura` to `BuffRenderEmitterSystem.update`). A buff's aura wins.
- **Behind a projectile:** `ProjectileLaunch().withParticleTrail(PROJECTILE_PARTICLE_TRAIL_PRESETS.spiritMotes())`; the def is serialized on the projectile, and `projectileParticleTrails.ts` sheds motes along each frame's flight. A projectile frozen in place (pause plane, hitstop) sheds the same particles along one frame of its velocity behind it, so the trail still streams backwards and shows its heading (see "Frozen projectiles show their heading" in `abilities/AGENTS.md`).
- **Round a spell circle:** the `command` style (`SpellCircleCommand` in `effect_defs/commandEffects.ts`), and any `SpellCircleMoteRing` style (the `water` circle's ice shards and gravity droplets). Inline painters that loop a mote at a fixed anchor use `loopingMotePose(spec, seed, seconds)`, which moves it exactly as `createMote` would.
- **A command:** `createCommandCue` (`commandCue.ts`), played for every pet command by `playCommandCues` in `abilities/petCommands.ts`.

Concept art and the palette decision: `docs/ideas/plans/0004_2026-11-08_command-core-spirit-animal.md`.

**Shapes and gravity are data.** `MoteSpec.shape` picks `'spark'` (default), `'frost'` (six-armed crystal that turns), `'shard'` (faceted sliver that tumbles), `'droplet'` (bead with a highlight) or `'puff'` (little cloud that swells as it fades; `MOTE_PRESETS.gasPuff()`, shed by the Husk's glob via `PROJECTILE_PARTICLE_TRAIL_PRESETS.gasPuffs()`, whose `followArc` keeps the trail on a lobbed shot's drawn arc); `MoteSpec.gravityPx` makes a mote climb `risePx`, arc over and land that far below its start. `createMote` copies both onto `MoteEffectData` (with a random start `angle` / `spin` for frost and shards, and the derived `arcPx`), so the `Mote` painter needs nothing else. Painters that draw motes inline pass `{ shape, angle }` as `drawMote`'s last argument and add `moteDrawOffsetY(data, p)` for gravity motes. Presets: `MOTE_PRESETS.frost(themeId)` / `frostTrail(themeId)` / `iceShards(themeId)` / `droplets(themeId)` and `PROJECTILE_PARTICLE_TRAIL_PRESETS.frost(themeId)`. A spec without `shape` makes exactly the same sparks (and RNG draws) as before. One-shot spawners: `motesAlongSegment` (a trail laid along a slash; claw combos' `ClawSlashStyle.trail`) and `moteBurst` (chips on a hit; `ClawSlashStyle.hitBurst`). Studio reference: the `frost` / `shards` / `droplets` styles in `components/minionBattlesHomePage/Ideas/ParticleFxPreview.tsx` and plan `docs/ideas/plans/0005_2026-11-11_water-tree.md`.

Glow effects (motes, the spirit silhouette, cues, slashes, fields) pick colours with `themeGlowPair(theme)` (lighter = spark/core, darker = halo), not by role, so they stay bright-on-dark whichever role holds the light colour.

**Spikes rise** (`spikesRise.ts`, painter `SpikesRise` in `effect_defs/spikesRiseEffects.ts`): upright spikes that spring out of the ground across an oriented rectangle (`OrientedRect` from `hitboxes/OrientedRectHitbox.ts`), hold, then fade. Render-only telegraph of a ground strike about to land (Frozen Field's rising ice); colours and sizes are `SpikesRiseStyle` data, placement and timing a pure function of the data and `seed` (`spikesRiseLayout`). World time, so it holds at a pause plane. Spawn with `createSpikesRise({ rect, seconds, style, seed })`.

**Particle wave** (`particleWave.ts`, painter `ParticleWave` in `effect_defs/particleWaveEffects.ts`): a ring that rolls outward from a point and drops particles behind it, which drift on and fade; a cast going off from the caster. Colours are a primary/secondary pair expanded through `vortexPalette`, so the Gravity pair (`GRAVITY_SPELL_CIRCLE_COLORS`) matches the vortex. Placement is a pure function of the data and `seed`; world time. Spawn with `createParticleWave`, or `spawnGravityCastWave` (Lift) for the Gravity look. Storybook: Effects, "Cast waves".

**Specks** (`specks.ts`, painter `Speck` in `effect_defs/speckEffects.ts`): single palette dots (primary/secondary pair through `vortexPalette`, so the same violet and starlight as the Gravity vortex) that fade in, drift a little and fade out. Spawn with `createSpeck(x, y, style, rand)`. Used by a particle aura's `specks` entry (random points over the unit's circle; Gravity Shield's `GRAVITY_SHIELD_PARTICLE_AURA`) and by forced-move trails.

**Absorb burst** (`absorbBurst.ts`, painter `AbsorbParticle` in `effect_defs/absorbBurstEffects.ts`): a few faceted chips burst out of a source, slow to a stop about a tile away, hang a moment, then fly into a unit (read live through `getUnitPosition`), meaning "the unit soaked up what came out of it". Look and timing are `AbsorbBurstStyle` data (`ABSORB_BURST_PRESETS.rockChips`); motion is the pure `absorbParticlePose`; seeded, never engine RNG. Fire it from an ability event rule with `{ type: 'absorbBurst', burst: 'rockChips' }` (source: the event tile, else the primary target or projectile); Digging Claws and Gather Stone do on ON_ROCK_BROKEN. Storybook: Effects, "Absorb burst".

**Homing icons** (`homingIcons.ts`, painter `HomingIcon` in `effect_defs/homingIconEffects.ts`): a few small icons leave a source one after another, arc to a unit (followed live), then grow and fade out on it. No game pause, and they keep going through a pause plane. Looks are `HOMING_ICON_PRESETS` (`food`: the boar's meat); from a unit def use the `{ type: 'homingIcons', icons: 'food' }` visual effect, which flies to the nearest living player. The alpha wolf's larger story version is `StoryHomingParticleEmitter`.

**Forced-move trails** (`forcedMoveTrails.ts`, `ForcedMoveTrailSystem` driven from `GameEngine.doRenderTick`): specks laid along the path of a unit being carried by a hover flight (in flight) or a knockback, keyed by the moving ability's id. Opt in with `registerForcedMoveTrail(abilityId, spec)` at module load (Force Push and Collapse use `GRAVITY_FORCED_MOVE_TRAIL`); other knockbacks stay bare. Derived from serialized `hoverFlight` / `knockback` every frame, so it survives a reconnect.

**Spirit slash** (`slashTrail.ts`, painter `SpiritSlash`): a cut that grows along a fast straight dash, then fades; left by `DashStrikeBehaviour` and `PetRelocateBehaviour`. Not the Armory's `SlashTrail`.

**Converging copies** (`convergingCopies.ts`, painter `ConvergingCopies` in `effect_defs/convergingCopiesEffects.ts`): flickering copies of a unit circle the spot where it is about to appear and close in (count, start radius, turns and flicker are `ConvergingCopiesStyle` data). An arrival telegraph: add it, then spawn the unit `seconds` of world time later. It closes in on wall time (`settleSeconds`) but lasts world time, so at a pause plane the copies finish and rest on the spot. Used by the Crystal Ambush director. Storybook: Wizard's Tower.

**Linked area field** (`linkedAreaField.ts`, painter `LinkedAreaField`): the visual for `LinkedAreaPulseBehaviour` — a circle round the caster, one round a linked unit, the band between; slow field motes, and a burst on each pulse share (the same shares the damage uses).

**Board pieces** (`game/boardPieces/boardPieceVfx.ts` spawners, painters in `effect_defs/boardPieceEffects.ts`): `BoardSquareGlow` (a lit square: `wake`, `path`, `destination`, `strike` with a red crosshair, `lift`; draws nothing until its `delay`), `BoardMoveLine` (marching dots to the destination, an arc for a leap), `BoardLeapArc` (a leaper's shadow, arc trail and spin, read from the unit's live position), `BoardImpact` (square shockwave and black and white marble chips; `heavy` adds cracks and a flash), `BoardSpark`, `BoardDust`. Move notation is a text `Shout` (see `../shouts/AGENTS.md`). The activation telegraph is `timeDomain: 'world'` so it holds through another piece's Time Stop; the leap arc is `'owner'` (the piece's clock); bursts are wall time with `'hold'`. Seeds hash the unit id and tick (no RNG).

**Particle batching:** `ParticleImage` / `StoryHomingParticle` draw through a Pixi `ParticleContainer` in `game/GameRenderer/renderers/EffectRenderer.ts` (shared `darkBlob` texture). Other effect types that need nested Containers stay on the normal sprite path.

---

## 2. EffectEmitter — game-tick factory, produces Effects

`EffectEmitter` subclasses live in `EffectEmitterManager` and are ticked by the game loop. Their job is to **produce new Effect instances** each tick rather than advancing visual state themselves.

### Emitter types

| Class | Behaviour |
|---|---|
| `OneShotEmitter` | Fires once on the first game tick, then deactivates. |
| `IntervalEmitter` | Fires every `intervalSeconds` over a fixed `lifetime`. |
| `ContinuousEmitter` | Fires every render frame (or every N frames) via `renderUpdate`. Supports `emitWhilePaused`. |
| `AlphaWolfStoryEmitter` | Custom emitter: drives the alpha wolf death particle sequence (radial burst + homing particles). |
| `SpriteFountainEmitter` | Data-driven emitter streaming named `SpriteEffect`s from a point with angle bias, horizontal-only launch, per-axis damping and upward accel (flame-like plumes). Config: `SpriteFountainConfig`. |
| `StoryHomingParticleEmitter` | Custom emitter: tracks one homing particle along a bezier path to a target unit. |

### pauseBehaviour (readability at a pause plane)

`GameEngine.isSimulationHalted` is true while game ticks are not running: explicit pause, a parallel order batch (pause plane), waiting for target input, host catch-up, or a finished level. Story pauses are not halts. While halted, every effect and emitter follows its `pauseBehaviour` (`pauseBehaviour.ts`):

| Value | Effect | Emitter |
|---|---|---|
| `'continue'` | keeps ageing on wall time | keeps emitting from the render loop (`renderUpdateWhileHalted`) |
| `'hold'` | freezes in its current pose | stops emitting; timers frozen |
| `'stop'` | removed | deactivated |

Defaults keep older behaviour: effects `'continue'` (but `timeDomain` `'world'`/`'owner'` effects `'hold'`), emitters `'hold'`. Ability-timing emitters from `createEmitterFromDef` default to `'continue'` so windups and channels stay readable; a def can set `pauseBehaviour` to opt out. The legacy `emitWhilePaused` flag maps to `'continue'`.

**Intros settle while held.** A held effect freezes mid-animation. For an intro that should reach its resting pose anyway (a fade-in, brackets closing onto a target, a line drawing out, delayed parts lighting in turn), paint from `effect.settleSeconds` instead of `elapsed`: it counts wall time every frame even while the effect's own clock holds, so a telegraph finishes locking on at a pause plane or in another actor's Time Stop. Keep countdowns toward a game moment (fade-out, pulse speed-up) on `elapsed` / `progress`. The chess telegraph (`effect_defs/boardPieceEffects.ts`) uses it.

Pick the value by what the visual means:
- State that is still true while paused (fields, auras, windups, channels): `'continue'`.
- A snapshot of motion (dash / dig afterimages): `'hold'`, so the trail stays visible instead of fading to nothing or stacking on a stopped unit.
- Nothing useful to show while paused: `'stop'`.

`IntervalEmitter.renderUpdateWhileHalted` keeps its cadence on a transient accumulator and never touches the serialized `elapsed` / `accumulator`, so checkpoints stay identical across clients. Factories that run while halted run a frame-rate-dependent number of times, so they must never use engine RNG or change game state.

### Buff render emission

Buff-driven visuals go through `BuffRenderEmitterSystem` (`buffParticleAura.ts`), called from `GameEngine.doRenderTick` on wall time, including while halted:
- `Buff.particleAura` (def property): idle orbs / moving speed lines (preset `BUFF_PARTICLE_AURA_PRESETS.tempo`, used by `TimeDilationBuff`). "Moving" also counts a unit that still has a movement path, so a paused unit with a queued move keeps its speed lines.
- `Buff.renderEmit(unit, ctx)`: free-form visual emission for the state a buff represents (Gravity Locus's field uses it). Derived from serialized buff state every frame, so it is reconnect-safe. Prefer this over emitting visuals from `onGameTick`, which goes blank at a pause plane.

### Projectile afterimages

`SpriteProjectileConfig.afterimage` (def data, presets in `SPRITE_AFTERIMAGE_PRESETS`) makes a sprite projectile shed fading copies of its sprite that drift backward. `ProjectileAfterimageSystem` (`projectileAfterimages.ts`) emits them from `GameEngine.doRenderTick` on wall time, so they keep spawning while halted; the `SpriteAfterimage` effect draws just under projectiles. Unit dash afterimages are different: `DashBehaviour.withAfterimages` spawns them on game ticks with `'hold'`.

### posSnapshot pattern

`renderUpdate(realDt, posSnapshot)` receives a `Map<string, { x, y }>` of unit world positions snapshotted at render time. `ContinuousEmitter` factories use this to place particles at current unit positions without reading game state directly.

### Serialization note

Factory functions (closures) passed to `OneShotEmitter`, `IntervalEmitter`, and `ContinuousEmitter` constructors are **runtime-only** — they are not serialized. Only scalar state (elapsed, accumulator, etc.) is included in `toJSON()`. This is intentional: emitters are short-lived and re-created by the ability/event that originally spawned them when a reconnect occurs.

Custom subclasses (`AlphaWolfStoryEmitter`, `StoryHomingParticleEmitter`) do serialize their full state (position fields, accumulators, elapsed). Note: `EffectEmitterManager.restoreFromJSON` currently drops all emitters on reconnect — restoring mid-sequence emission is not yet implemented (acceptable since these are cosmetic story effects).

### Adding a new EffectEmitter

1. Create an emitter instance (e.g. `new IntervalEmitter({ x, y, lifetime: 2, intervalSeconds: 0.1, factory: (em, engine) => [...] })`).
2. Register it: `engine.addEffectEmitter(emitter)` (available on `EngineContext`).
3. The `EffectEmitterManager` will tick it during game ticks and collect produced Effects.
4. Choose a `pauseBehaviour` (see below). For a visual tied to a buff, use `Buff.renderEmit` / `Buff.particleAura` instead of an emitter.
5. To tie the emitter's lifetime to an ability timing window, set `lifetime: Infinity` and call `emitter.active = false` from the ability's completion callback.

---

## Data flow

```
GameEngine.loop() (render tick, ~60 fps)
  ├── EffectManager.renderUpdate(realDt)         ← advances purely visual Effects
  └── EffectEmitterManager.renderUpdate(realDt, posSnapshot, isPaused)
        └── ContinuousEmitter.renderUpdate() → new Effects → EffectManager.addEffect()

GameEngine.fixedUpdate() (game tick, FIXED_DT = 1/60 s; pauses on regular pause and waitingForOrders,
  but continues during storyPause — EffectEmitterManager.update runs unconditionally either way)
  └── EffectEmitterManager.update(dt, engine)
        ├── OneShotEmitter.update()   → new Effects
        ├── IntervalEmitter.update()  → new Effects
        ├── AlphaWolfStoryEmitter.update() → new Effects (radial particles + homing emitters)
        ├── StoryHomingParticleEmitter.update() → StoryHomingParticle visual Effects + Pulse at arrival
        └── ContinuousEmitter.update() → tracks elapsed/expiry only, returns []
              → collected Effects → EffectManager.addEffect()
```

---

## 3. HudEffect — screen-space HUD effects

`HudEffect` objects (`HudEffect.ts`) are purely visual, like `Effect`, but live in **screen space** (no world x/y) and render in `hudContainer` on `app.stage`. `hudContainer` is a second child of `app.stage` that never receives the camera transform, so effects remain viewport-fixed regardless of pan/zoom.

**Rules:**
- **Never serialized** — client-side visual polish only. Not restored on reconnect. If a player reconnects mid-effect, it simply doesn't replay.
- **Continue during game pause** — `HudEffectLayer.render()` is called from the render tick (rAF), not the fixed game tick. Effects keep animating through pause screens, story pauses, and order phases.
- Managed by `HudEffectLayer` (`GameRenderer/renderers/HudEffectLayer.ts`).
- Triggered via `GameRenderer.addHudEffect(effect)` or by `HudEffectLayer`'s engine event subscriptions (e.g. `round_start`).

**Concrete types** (in `game/effect_defs/hudEffects.ts`):
| Type | Trigger | Duration |
|---|---|---|
| `RoundStartBannerEffect` | `round_start` (round > 1) | 2.0s |
| `ScreenFlashEffect` | manual | 0.5s |
| `TeamworkTextEffect` | teamwork bonus detected in BattlePhase — currently hidden (`SHOW_TEAMWORK_BANNER = false`) | 1.1s |
| `RewindingTextEffect` | ITS rollback; label per reason (`REWIND_BANNER_LABELS`: "Rewinding" / "Turn Committed") | 1.0s |
| `ResourceFlightEffect` | manual | 0.8s |
| `ResourceArrivalPulseEffect` | auto-spawned by layer when ResourceFlight completes | 0.4s |

**Future:** When stamina meters and resource meters are added to the HUD, `ResourceFlightEffect` and `ResourceArrivalPulseEffect` should be the standard visual for resource transfers. Destination positions for meters will need a position registry so HUD effects can target them accurately. Currently effects are clipped to canvas bounds — a full-viewport overlay canvas would be needed for effects that must reach the AbilityBar or TurnIndicator areas.

### Adding a new HudEffect
1. Subclass `HudEffect` in `game/effect_defs/hudEffects.ts`. Set `hudEffectType`, `duration`, and any `effectData` fields in the constructor.
2. Add a `case` to `createHudVisual` and `updateHudVisual` in `HudEffectLayer.ts`.
3. Trigger via `renderer.addHudEffect(new MyEffect())` from BattlePhase, or add a new engine event subscription in `HudEffectLayer` following the `onRoundStart` pattern.

---

## timeDomain (time dilation override)

See also `game/time/AGENTS.md` (vocabulary, which-clock list) and the **time-dilation** skill.

Effects and emitters ignore tempo and world pace by default (`timeDomain` undefined or `'wall'`, identical to pre-dilation behaviour). Opt in with `timeDomain: 'world' | 'owner'` on `Effect`, `EffectEmitter`, `DirectEffectVFXDef` or `AbilityTimingEmitterDef` (`createEmitterFromDef` passes it through and sets the owner to the caster).

- `'world'`: elapsed time, `TorchProjectile` `ticksAlive`, emitter `dt` and `ContinuousEmitter.emitIntervalFrames` cadence scale by `engine.worldPace`.
- `'owner'`: scale by `timeManager.getStepRate(owner, tempo)`. Owner = `ownerActorId` (emitters fall back to `attachedToUnitId`, torch effects to `effectData.ownerUnitId`); no owner resolves to world pace. Per-unit tempo comes from `EffectManager.ownerTempoResolver` / `EffectEmitterManager.ownerTempoResolver`, which `GameState` wires to `getActorTempo(owner)`.
- Rate math lives in `timeDomain.ts` (`resolveTimeDomainRate`); the managers scale `dt` before calling `renderUpdate` / `update`, so effects themselves stay engine-free. Time Stop (pace 0) pauses non-wall effects.
- Serialized on emitters only when non-default. Effects are not serialized.

---

## Phase notes

- **Phase 2**: Added `renderUpdate` / `isGameDriven` separation and `EffectEmitter` infrastructure.
- **Phase 3 (complete)**: Migrated `AlphaWolfStoryController` and `StoryHomingParticle` to custom `EffectEmitter` subclasses. `Effect.isGameDriven()` and `Effect.update()` have been removed. Effects are no longer serialized — `Effect.toJSON()` / `fromJSON()` and `EffectManager.toJSON()` / `restoreFromJSON()` have been removed. `EffectManager.gameUpdate()` is retained (handles TorchProjectile landing only).
