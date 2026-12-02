# abilities/

Declarative cast timing, targeting, hitboxes, and reusable cast behaviours for Minion Battles. Card-specific definitions live under `card_defs/`; this folder owns the shared runtime contracts those defs call into.

## Folder map

| Path | Owns |
|------|------|
| `CastBehaviours/` | Reusable timed behaviours (`CastBehaviours.MeleeAttack()`, Dash, ProjectileLaunch, Instant, CasterSlide, CasterShake, Charge, SpawnUnits, Leap, GroundPatch, TerrainStrike, Pulse, ArcSweep, …). Every ability is built from these (there is no per-tick ability hook). Blocks: MeleeAttack, Dash, ProjectileLaunch, Instant, InitAbilityNote, CasterSlide, CasterShake, Charge, SpawnUnits, Leap, GroundPatch, TerrainStrike, Pulse, ArcSweep (a whirlwind of arc segments, each a fading `ArcSegmentFade` effect and an `ArcSegmentHitbox`; Whirl), SpinProjectileBlock (a blade turning round the caster on a given angle curve that blocks enemy projectiles via `projectileBlock.ts`'s `blockProjectile`: blocked-attack hooks, `Projectile.erase()`, a `CollisionClash` block spark; `coverage: 'head'` is the head point, `coverage: 'sector'` is the cone from the caster's centre to the outside of the slash across the smear's angles; Gale Spin uses sector), Arrange (glide a group of other units onto formation slots; `leaveCastingUnits` leaves units that are casting alone; `flight` carries them over rock via `Unit.claimFlight`, landing on rock shatters it for structures; Rearrange), Teleport (blink the caster to a point, snapped to open ground; Blink), Pinwheel (rotating arms firing projectiles on a schedule; presets in `pinwheelPresets.ts`; the Garden Heart Bared attack), Beam (sustained parallel rays that stop at the first wall or unit and hit it in blockable pulses with a non-interrupting push; `rockHitsToBreak` chips the rock rays stop on; Crystal Laser), SwapPlaces (caster and a chosen partner unit trade positions; Mirror Swap). To cast an ability "every time the unit loses N% HP", declare the `hpStep` unit component (`game/units/components/hpStepComponent.ts`) on the def instead of writing AI. |
| `archetypes/defineDirectionalShield.ts` | Facing shields (Raise Shield, the Iron Warden's Bulwark). Enemies tune AI use with `aiSettings` (priority, per-round cap, `candidateScope`); `blockImpact` adds a spark burst and floating text on each block. |
| `archetypes/defineLobbedBlast.ts` | Lobbed shots that burst where they land (Thorn Burst): windup, arcing `ProjectileLaunch`, cooldown, the arc and footprint previews (projectile-driven after launch), and the landing blast via `landAreaStrike` (knockback/stun only when `resolveStrike` sets them). Lands even if the caster died mid-flight. `footprint` is a union (circle today; tiles next, for Bramble); `onLanded` adds extra work at the landing point. |
| `projectileRing.ts`, `commandUnits.ts` | Rings of projectiles from a point (Light Eater, Shard Nova), and queuing an ability on a list of other units one after another (Crystal Volley). Formations (`game/formations/`: named shapes such as `ringAroundCaster`, `boxAroundTarget`, `wallFacingTarget`, plus slot assignment and terrain fitting) and bound units (`game/units/boundUnits.ts`, `UnitDefEntry.boundToCharacterId`, `boundFixture` AI tree) are the engine pieces these build on. |
| `clawCombo.ts` | `buildClawCombo`: the three-beat claw melee (left, right, X) as data: claw shape, damage, timings, step lunges, first-swipe behaviours (HP payment) and the slash look (`ClawSlashStyle`: colours, mote trail along the claw, mote burst on hit). Bloody Claws (0306) and Ice Claws (1501). |
| `areaStrike.ts` | `landAreaStrike`: damage, then knockback and stun from a point that is not the caster. Echo bursts and ArcSweep share it. |
| `tileAreaHelpers.ts`, `telegraphStyles.ts`, `easing.ts`, `previewHelpers.ts` | Tile-area geometry and occupancy (`getUnitsInTiles`), named telegraph palettes, easing curves, and preview drawing. Tile hitboxes themselves are in `hitboxes/TileAreaHitboxSpec.ts`; its `tileShapes` (incl. `disc(r)`) and `cellsAroundPoint` also serve non-select AoEs (e.g. Thornbinder's landing footprint), with `damageEnemiesInTiles` / `placeJitteredGroundThorns({ cells })` in `targetHelpers.ts` so effect and `drawTileAreaTelegraph` preview share one cell list. |
| `Ability.ts` / `AbilityRegistry.ts` | Ability static contract and id → ability lookup. New abilities must `register(...)` here or they are silently missing at runtime. |
| `abilityTimings.ts` | Timing intervals, `emitterDef`, and `getEffectiveCastBehaviours` (normalises `castBehaviours` vs `behaviour` shorthand). Interval enter detection must treat `start: 0` correctly (`enteredTimingIds` special-cases the first tick — needed for emitters and Instant behaviours). That first-tick rule allows 1e-9 of float drift (`FIRST_TICK_EPSILON`): a cast opened mid-fight has startTime = a long `+= dt` sum, so its first `prevElapsed` lands ~3e-18 off 0. Do not snap elapsed values to other boundaries there: progress and deferred starts read the raw times, so entry/exit would drift a tick from them (it broke Whirl's one-segment-a-tick sweep). |
| `timingTargetDef.ts` / `targeting.ts` | `SelectTargetDef` lock-on / filters (`allowMiss`, `filter`, `filterSelectTargetCandidates`). Legacy `TargetDef` is label-only — do not look for `lockOn` there. |
| `hitboxDef.ts` | Pure hitbox data + `resolveHitbox`. When a `priorityUnitId` is set and that unit is out of the shape, the result is empty (miss), not a redirect to another unit. |
| `castBehaviourTypes.ts` / `resolveCastBehaviourTarget.ts` | Behaviour context, `targetIndex`, interrupt typing. |
| `targetDowngrade.ts` | Freezes unit targets to pixels when they die (pair with evade/tether handling in the ability tick). |
| `echo/` | Echo N: an ability also happens at the N closest dropped weapons of the caster (any kind), then destroys them. Burst echoes via `MeleeAttack.withEcho`, sweeps via `ArcSweep`'s `echo`; `defineThrownWeapon` and `defineConeStrike` take an `echo` config. Tooltip line `{Echo 2}` has a glossary card. |
| `keywords/` | Reusable ability keywords (`bright`, `knockback`, `devourLight`), registry, and cast-time runner. See `keywords/AGENTS.md`. |

## Windup movement

How fast the caster may walk during the windup is a def field, `windupMovement` (`windupMovement.ts`), read in one place, `getUnitEffectiveSpeed`. Do not hand-roll a `MOVEMENT_PENALTY` state in `getAbilityStates` for a plain "slower until T" windup.

| Preset | Speed | Shown to players |
|--------|-------|------------------|
| `stopped` | 0% | hidden |
| `heavy` | 25% | hidden |
| `medium` (default) | 50% | hidden |
| `light` | 75% | hidden |
| `swift` | 100% | `{Swift}` keyword, added by `getDerivedAbilityTooltipLines` |

- The window is `[0, windupMovementUntil ?? prefireTime)` of cast elapsed time. No window (`prefireTime` 0 and no `windupMovementUntil`) means no effect and no Swift line.
- Custom `MOVEMENT_PENALTY` states still work (block-hold penalties, combo cooldowns); the lowest multiplier wins.
- `defineAbility`'s deprecated `movementLock: { until }` maps to `stopped` + `windupMovementUntil`; `AbilityBase` subclasses default to `stopped`.
- Archetype configs pass `windupMovement` / `windupMovementUntil` straight through.
- **Swift look:** any unit moving inside the windup-movement window of a `swift` ability sheds breeze lines at low density (`BUFF_PARTICLE_AURA_PRESETS.swiftBreeze()`), in every tree's Swift abilities. `resolveCastParticleAura(unit, engine)` (`game/effects/castParticleAura.ts`, chained in `GameEngine` after the unit-def aura; a buff's aura still wins) returns it. Colours come from the Winddancer theme and `WIND_GRAY`.

## Per-cast ability modes

- `abilityModes` (`AbilityModesConfig` in `Ability.ts`) declares per-cast modes. Cards with modes show an always-visible `AbilityModeStrip` under the card (card shrinks so card + gap + strip = `ABILITY_SLOT_HEIGHT_PX`); `toggleStyle: 'segmentedAbove'` (Wait) is separate.
- New abilities with modes must supply `modeLabels` (short, fits 3 segments in a 108px card) **and** `modeDescriptions` (one terse sentence per mode, used as the segment tooltip). Shared label sets live next to the family constants (e.g. `GRAVITY_ABILITY_MODE_LABELS`).

- **Fallback and owned-card modes:** `fallbackMode` is the mode a slot drops to when the chosen mode's ability can't be cast now (no resource, no uses, HP gate); `ownedCardModes` lists modes that exist only if the unit owns that mode's card. `Unit.lockedAbilityModes` (slot id to locked mode ids, set at spawn, serialized) removes modes. `resolveAbilityMode.ts` has the pure helpers the UI, order submission and the engine share: `getAvailableModes`, `getModeUnavailableReason` (e.g. "Needs 3 Water"), `resolveEffectiveMode` and `resolveSlotMode`. A hand slot uses `resolveSlotMode`: a mode the player picked on the strip is shown and submitted even when it can't be cast (the card shows disabled); with no pick it follows the default mode or its fallback. `executeUnitAbility` re-resolves the mode at cast time, so host and clients fall back identically.

## Swap network (`swapConfig`)

An ability with `swapConfig` starts hidden (`runtime.active === false`) and, when its `activateTrigger` fires, takes the bar slot of `replacesAbilityId` (`abilitySwap.ts`, `evaluateSwapTriggers`). Its `deactivateTrigger` gives the slot back. `runtime.active`, `runtime.replacedAbilityId` and the `unit.abilities` order are serialized, so a checkpoint keeps the slot as it was.

| Trigger | Fires | Example |
|---|---|---|
| `buffApplied` (activate) | `Unit.addBuff` with that buff type | Imbued Mace (0803) on Light Imbue |
| `selfExhausted` (deactivate) | the swap ability's uses reach 0 | Imbued Mace |

## CastBehaviours — load-bearing rules

- **Only path:** `castBehaviours` (on `abilityTimings` intervals) is the only way an ability acts over time; the old per-tick `doCardEffect` hook was removed. Ability-level `getCasterRenderOffset` and behaviour offsets are summed. `beginActiveCast` is still for cast-start setup; behaviour `onSetup` runs when that behaviour’s timing window opens.
- **Registered blocks** (`CastBehaviours.X`): `Charge(config)` lunge plus a damage sweep along the path (wraps `LungeMovement`); `SpawnUnits(config)` batch spawn through the spawner core, with a position picker (`offsetsFromCaster`) and an optional "replace previous batch"; `Leap(config)` airborne caster flight with landing hooks; `GroundPatch(config)` ground-effect patch with ownership replace rules (circle by default; `cells` for an exact footprint such as a hitbox's `resolveCells`, Frozen Field); `TerrainStrike()` fluent terrain damage/break/consume at a point or tile area (`breakRock()` breaks every rock tile outright; every rock tile a cast breaks fires `ON_ROCK_BROKEN` on the ability, so rewards for breaking rock are `abilityEvents` rules, with `everyNthEvent` for "per N tiles"; use `strikeTerrainForCast` from non-behaviour cast hooks such as `Dash.withOnPathTile`); `Dash().withBoreThroughTerrain(canBore)` collides with terrain except the tiles `canBore` accepts (Digging Claws: rock the caster may break, so it stops at Brick without access); `Pulse(config)` repeated pulses through a window, damage function receives the pulse number.
- **Lock-on is independent of behaviours:** use `SelectTargetDef` + hitbox specs for pick/lock; pair with whatever `castBehaviours` fit the strike (e.g. teleport then melee).
- **Multi-target entries:** one behaviour instance can be reused with different `targetIndex` values; `onSetup`/`onTick` run per entry when its window opens.
- **Interrupt:** active sustained behaviours get `onInterrupt` when the cast is forcibly removed; already-finished windows do not.
- **Aim source of truth:** `active.targets` / `targetsByLabel` must be downgraded to pixel when a locked unit evades, breaks tether, or dies — otherwise later ticks chase the live unit. See `targetDowngrade.ts` and the evade/tether blocks in the unit ability tick.
- **Render offsets:** any code that walks timing intervals for caster slide/offset must use `getEffectiveCastBehaviours`, or the `behaviour:` shorthand is skipped.
- **Melee line preview/hits:** `MeleeLineHitboxSpec` projects aim to full `maxRange` (not click distance). Team filtering for select-target is caller-side via `filterSelectTargetCandidates`.
- **Self-displacement owns walking:** While an ability is sliding the caster, the engine claims exclusive movement for that tick. A walk ordered before the cast ends on the first displaced tick (`endWalkQueuedBeforeCast`, via `claimAbilityMovement`), so the unit does not head back to an old destination afterwards, even when the order UI re-sent that walk. A walk ordered with the cast (same order) or re-input during it (`movementByLabel`) is kept but not advanced, and resumes when the slide stops, even if the cast is still in cooldown. A cast that never displaces (melee already in reach) leaves the walk alone. When another unit's ability moves this one (Arrange, pet commands), call `claimAbilityMovement({ external: true })`: like knockback, that keeps the walk. Dash and lunge do this automatically. Custom slides must use the same unit displacement helpers so they inherit it. Do not add a timing tag or movement-lock for this — windup plant-feet remains a separate movement-lock on the ability. See `Unit` and the dash/lunge behaviours.

## Curves, dash wings, tow, nudge, innate Combo, active aura (Winddancer building blocks)

All reusable by any tree; none import `card_defs/17_winddancer_core/`.

- **`ProjectileLaunch.withCurveToAim({ launchAngleDeg, travel?, overshootPx?, arcLengthPx?, maxLaunchAngleDeg? })`** launches along a constant-turn-rate arc that passes through the (range-clamped) aim point. The projectile carries a serialized `turnRate`; `Projectile.move` follows the exact arc, so one big step and ten small ones agree. **Sign:** positive angle / `turnRate` is counter-clockwise on screen (leaves to the caster's left, bends back clockwise), the opposite of `withAimOffset`. `travel: 'toAim'` (default) ends `overshootPx` past the aim; `'loop'` runs one full circle back to the launch point. Pure maths: `game/projectiles/projectileCurve.ts` (`solveCurveToPoint`, `sampleCurve`). Previews: `abilities/curvedShotPreview.ts` `drawCurvedShotPreview(gr, from, to, angleDeg | angles[], opts)` draws the same path. Bounces reset `turnRate` to 0. For a pass-through disc that hits each enemy once up to N times use `withHitPolicy({ damagingHits: N, overflow: 'stop' })`, not `withPassThroughEnemies()` (that skips all hits). With `arcLengthPx` the flight length is fixed instead of the angle: the angle is solved per throw (`launchAngleForArcLength` / `curveLaunchAngleDeg` in `game/projectiles/projectileCurve.ts`), so a closer aim opens a wider, fatter arc and every throw takes about the same time; `launchAngleDeg` is the narrowest angle (and the side), `maxLaunchAngleDeg` (default 135) the widest. `launchAngleByChord: [{ chordPx, deg }, ...]` (wins over `arcLengthPx`) sets the angle by aim distance instead, linear between stops and flat past the ends, so a card can say exactly where its curve opens past 90 degrees and starts out backwards (Wind Blade: only inside 70 px). Previews call `curveLaunchAngleDeg` with the same options.
- **`CastBehaviours.Tow({ reachBodyLengths, followFraction, filter: 'enemy' })`** (`TowBehaviour.ts`): put it on the same interval as a `Dash`, listed **after** it. Each tick enemies inside the reach (a `CircleHitbox`, edge-to-edge, in caster body lengths) join a towed set kept as sorted unit ids in the payload; each is nudged toward a slot behind the caster by up to `followFraction` of the caster's movement that tick. Nudges never interrupt, and everyone is released on the last tick or an interrupt.
- **`CastBehaviours.DashWings({ lengthBodyLengths, widthBodyLengths, slideFraction, filter: 'enemy' })`** (`DashWingsBehaviour.ts`): put it on the same interval as a `Dash`, listed **after** it. Each tick it reads the caster's movement from its last position, places two wings beside the caster lined up with it (`dashWingRects`: oriented rects `lengthBodyLengths` long, centred on the caster, `widthBodyLengths` wide, touching its edge) and nudges every enemy overlapping a wing along the heading by `slideFraction` of that movement (id order, clamped to terrain, no interrupt). Direct: an enemy slides only while a wing is on it, so below 1 it drifts off the back. Swift Dash uses it.
- **`nudgePrimaryTarget` ability effect** (`events/AbilityEffect.ts`): `{ type, distance, duration?, direction: 'awayFromCaster' | 'towardCaster' | 'alongProjectile' }`. A gentle slide through `applyNudgeToUnit` (clamped to terrain): no CC armour, no interrupt. `alongProjectile` uses the hitting projectile's current velocity and falls back to away-from-caster. Use it instead of knockback when the push should not interrupt or stun. **`applyKnockbackToPrimaryTarget`** takes the same kind of direction: `'awayFromCaster'` (default) or `'clockwiseAroundCaster'` (perpendicular to the line from the caster to the target, clockwise on screen, via `clockwiseAroundCasterDirection`).
- **`innateCombo: N`** (`AbilityStatic`): a Combo built into the card (tooltip `{Combo N}`): the ability may appear N times in one chain and still open a combo window; its N+1th appearance ends the chain. Limits count **per ability** (`comboAppearances`, from the cast's serialized `comboChainIds`), so weaving different cards keeps a chain going. `abilityComboGrant(ability, mod?)` merges it with research Combo (unlimited wins, otherwise the larger max). A card that builds its own Combo window should not also set it.
- **Combo classes** (`comboCancel/comboClasses.ts`): `comboClass: 'A'` ("Combo A") and `combosInto: ['B', 'C']` ("Combos into B or C") narrow which abilities may follow at the card's combo window; an empty `combosInto` ends the chain (no follow-up even with research Combo). The filter rides on the conditional-cancel tag filter as a derived `ComboClass:B|C` entry matched by `unitAbilityHasTag`, so the pause check, order validation, ITS preview and ability bar all honour it. The tooltip shows one derived line, "Combo A into B or C. Limit 1" (`comboClassTooltipLine`; the limit is the Combo grant), in place of the plain `{Combo N}` line.
- **`activeParticleAura`** (`AbilityStatic`, a `BuffParticleAuraDef`): render-only aura the caster wears while the ability is active (Swift Dash's breeze lines). `resolveCastParticleAura` picks the first active ability that has one.

## Interrupts: one pipeline

- Every early end of a cast goes through `interruptUnitAbilities` (`game/units/unitAbilityLifecycle.ts`): knockback, stun, wall-unstick removal and a same-id recast. Per cast it fires `ON_CAST_END`, runs behaviour cleanup (`onInterrupt` on the live behaviours), then applies the ability's policy. Do not add a new ad-hoc end path or interrupt hook.
- `interruptPolicy` on `AbilityStatic` decides the outcome. `beforeCooldown` is `cancel` (refund) or `skipToCooldown`. `duringCooldown` is `ignore` (keep the cast) or `end`. The defaults are cancel and ignore. Rock Slide ends during cooldown, and ChargeAttack and MultiChargeAttack skip to cooldown.
- A rejected select pick ends the cast through `fizzleUnitActiveAbility`, which applies the same policy. It does not use `cancelUnitActiveAbility`, because that path does not refund.
- The pipeline and the fizzle both emit `cast_ended_early` on the engine EventBus (`CastEndedEarlyEvent` in `game/EventBus.ts`), with the cause derived from unit state. It is the single hook for UI, logs and ITS; do not add per-call-site notifications.

## Select gate and `validatePick`

- A sustained behaviour window that enters and exits on the same tick gets one call with both `isFirstTick` and `isLastTick` set, so `Instant` still fires. The tick after a select gate also covers the rest of the gate tick, so a short window right after a gate (Collapse's 0.02s release) can enter and exit together.
- A select with `start > 0` that begins inside a tick splits that tick. The cast is processed up to the start, and `processedElapsed` and `pendingSelectGate` are saved. The select enters on the next tick, and the ITS lookahead pauses before that tick. That tick force-enters the select even if it has already ended (`selectGateDeferredIds`), so a one-tick select is fine. The decision depends only on timing structure, so preview and committed runs match. Start-0 selects are not gated (`findSelectGateSplit` in `game/interaction/selectTargetLookahead.ts`), so a start-0 select still needs two ticks.
- Snapping to cooldown clears the gate fields. Any new path that rewrites `active.startTime` must clear them too.
- `validatePick` is checked in three places. The preview draws `renderInvalidPreview` (grey, with a cross) instead of the normal telegraph. AI `buildAiSelectTargets` returns `valid: false`, so the plan is dropped. When a select enters, a rejected pick fizzles the cast.
- Missing select labels: a committed order lists the labels it lacks in `missingSelectLabels`, saved on the cast. At the select gate the owner is paused in the real timeline (`awaitingPickLabel`) and answers with an `updateTargets` order. Inside other players' previews the pause is dropped (automatic pass-and-fizzle). Pass, no pick, or a non-player-controlled caster fizzles the select on entry. The ITS lookahead never pauses for a missing label. These checks read only saved cast data, never `targetsByLabel`.

## Frozen projectiles show their heading

A projectile frozen in place (at a pause plane, or in hitstop) must still show which way it is going. The standard pattern: it keeps shedding the **same particles** as in flight, laid along the stretch one frame of its velocity would cover **behind** it, so they stream backwards against its motion. `ProjectileParticleTrailSystem` (`game/effects/projectileParticleTrails.ts`) does this for every `withParticleTrail` projectile from its `velocityX/velocityY`, so a projectile gets it for free by having a trail. When creating a projectile for an ability:

- give it a particle trail (`ProjectileLaunch().withParticleTrail(PROJECTILE_PARTICLE_TRAIL_PRESETS.…)`), or it has nothing to show while frozen;
- keep its velocity pointing the way it travels (curved shots turn it each tick), since a frozen projectile reads its heading from it;
- a new trail kind or render-side emitter follows the same rule: no flown stretch this frame means one frame of velocity behind it, not "emit nothing".

## Held projectiles

- `ProjectileLaunch().withHold()` spawns the projectile held at its origin. A held projectile does not move, count distance or collide. It is released on the window's last tick. If the cast is interrupted first, `onInterrupt` cancels it and calls `onCancelled`, which is where a cast settles the rock or effect it was carrying.
- Orphan safeguard: a held projectile older than `MAX_HELD_PROJECTILE_SECONDS` (`game/gameConstants.ts`) is deleted with a `[Projectile] held projectile orphaned` warning. The warning means a cast leaked. It is not a gameplay timer.

## Projectiles used by abilities

- `hitPolicy` on the projectile: `damagingHits`, `overflow` (`stop`, `passThrough` or `knockbackOnly`), and an optional `knockback` with a direction strategy (`travel`, `sideOfTravel`, or `reelToSource` — hooks and harpoons: an aimed knockback that drags the victim back to `standoffPx` from the thrower). Pair a reel with the `tethered_hook` projectile type (`TETHERED_HOOK_PROJECTILE_TYPE`), which draws a chain back to the thrower, and a `ChainLink` effect (`game/effect_defs/chainEffects.ts`) for the chain during the reel. Gaoler's Hook (1201) is the reference. The old options (`pierce`, `continueAfterMaxHits`, `knockbackBeyondMaxHits`, `knockbackTier`, `knockbackMode`) are deprecated aliases. The mapping is in `hitPolicyFromLegacyOptions` (`game/projectiles/Projectile.ts`).
- `stopsAtWalls` (`game/projectiles/ProjectileTravelModifiers.ts`) stops the projectile at the first sample that is projectile-obstructed. Obstruction uses effective terrain, including the floor layer, and out-of-bounds counts as obstructed. The swept segment is sampled per pixel, so there is no tunnelling and no tile snapping. The ability's `onProjectileExpired` decides what the resting tile becomes.
- `withCollidesWithTerrain([TerrainType.Rock])` (`Projectile.collidesWithTerrain`, serialized) stops the projectile at any listed terrain type, using the same per-pixel sampling and expiry path as `stopsAtWalls`, but independent of `blocksProjectiles`. Use it to opt an ability into colliding with specific terrain (Slime Shot collides with Rock). Stonephase still traverses Rock.
- Stonephase has priority. It traverses Rock, so the projectile keeps flying through rock, and `stopsAtWalls` stops it at the first obstruction that no modifier traverses. Stonephase is granted only to Knock (0531) today.
- Structures (`UnitTag.Structure`, e.g. nests) cannot be pushed out of rock raised on their tile. `tickWallUnstick` calls `resolveStructureInTerrain` (`game/units/unitWallUnstick.ts`): the rock is destroyed (`TerrainManager.destroyRock`, leaving rubble) and the structure takes its def-level `terrainCrushDamage` once (default `DEFAULT_STRUCTURE_TERRAIN_CRUSH_DAMAGE` = 10 in `unitDef.ts`). Non-rock walls are left alone and deal no damage.
- Knockback that starts inside a wall escapes it (`updateUnitKnockback` in `game/units/unitKnockback.ts`). While a tick's segment starts inside a wall, the unit moves the full segment without terrain collision and the knockback stays alive. Collision resumes once the unit is on passable ground. A knockback that ends inside the wall leaves the unit there for `tickWallUnstick`. The push must be long enough to clear the tile: from a tile centre that is half a tile. Dashes, lunges, nudges and Lifted still cannot start moving from inside a wall (`computeForcedDisplacement` returns zero).

## Visuals at a pause plane (`pauseBehaviour`)

At a pause plane (waiting for orders or target input, or an explicit pause), game ticks stop but the render loop keeps running. Every effect and emitter an ability creates says what it does then through `pauseBehaviour`. The engine side is in `game/effects/pauseBehaviour.ts` and `game/effects/AGENTS.md`. The goal is a paused battlefield that still shows what is happening.

| Setting | While paused | Use it for | Examples |
|---|---|---|---|
| `'continue'` | Keeps animating, and emitters keep emitting, on real time. | State that is still true while paused: windups, channels, fields, auras, charge-ups, anything telling the player "this is in progress". | Ability-timing emitters (the default), the Gravity Locus field, the Ease Burdens tempo particles. |
| `'hold'` | Freezes in its current pose; emitters stop with their timers frozen. | A snapshot of motion. It would mislead if it kept animating on a stopped unit, or vanish if it kept fading. | Dash and Digging Claws afterimages. |
| `'stop'` | Removed as soon as the game pauses. | Visuals that mean nothing out of motion and would only clutter a paused frame. | Nothing yet. Prefer `'hold'` unless the frozen frame is actually confusing. |

Rules of thumb:

- Ask what the player should read from a frozen frame. If the visual describes current state, use `'continue'`. If it records movement that has stopped, use `'hold'`.
- Defaults:
    - Ability-timing emitters (`emitterDef` via `createEmitterFromDef`) are `'continue'`. Set `pauseBehaviour` on the def to opt out.
    - Hand-built `Effect`s are `'continue'`, except `timeDomain` `'world'` / `'owner'` ones, which are `'hold'`.
    - Hand-built emitters are `'hold'`. The legacy `emitWhilePaused: true` means `'continue'`.
- Set the effect and its emitter separately. A dash trail's emitter must not keep stamping afterimages on a stationary caster, while the afterimages already on screen should stay (`'hold'`).
- A visual for a buff's state belongs in `Buff.renderEmit` or `Buff.particleAura`, not in `onGameTick`. `onGameTick` does not run at a pause plane, so the visual goes blank. Both hooks run on the render loop and are rebuilt from serialized buff state, so they survive reconnects.
- Anything that emits while paused runs a frame-rate-dependent number of times on each client. Emitter factories and `renderEmit` must stay purely visual: no engine RNG, no game-state changes. Spawn jitter should use precomputed values or a local hash RNG, as `buffParticleAura.ts` does.

## Terrain clearing

Erases ground and air layer effects (bramble, thorns, ...) from tiles. It is an engine system so wind (air), explosions (both) and projectiles that are not grid-aligned can reuse it. The floor layer (rock, rubble) is never touched. Code is in `game/terrainEffects/terrainClearing.ts` and `game/TerrainLayerManager.ts`.

- **Specs:** a `TerrainClearSpec` names the layers and can filter by effect type and team. `TERRAIN_CLEARS` has the presets: `scour` (ground), `gust` (air) and `blast` (both). Rock Slide and Stone Tomb use `scour` with no team filter.
- **Entry point:** `clearTerrainEffects` clears a list of tiles or an area. It clears every matching record on a cell, not just the visible one, so an older overlapping effect cannot show through. Multi-cell records are carved: the record keeps its id and loses only the cleared cells. The call is timed in the performance tracker.
- **Projectiles:** `ProjectileLaunchBehaviour.withTerrainClear(spec)` sweeps the tiles along each tick's path. The sweep width defaults to the projectile radius, so projectiles do not have to be grid-aligned. A held projectile clears nothing until it is released.
- **Declarative effect:** the `clearTerrainEffects` ability-event effect clears a circle, for explosion and wind abilities.
- **Rock rule:** `TerrainManager.createOrMarkRock` scours the ground effects on any tile where rock is raised.
- **`clearResistant`:** a flag on the effect type's gameplay def (`game/terrainEffects/terrainEffectDefs.ts`). A resistant effect survives every clear, including `blast`. Nothing sets it yet.
- **Event:** `terrain_effects_cleared` on the EventBus carries what was cleared and the source, as the hook for visuals.
- **Verbose perf flag:** clear timings are verbose-level measurements. They record only while JS performance tracking is on and `PERFORMANCE_LOG_LEVEL` in `game/performance/tickPerformanceTracker.ts` is `'verbose'`.

Authoring workflow and registration checklist: `card_defs/SKILL.md` and the **creating-an-ability** skill.
