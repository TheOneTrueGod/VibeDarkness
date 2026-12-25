# The Jailor boss fight

> **Done 2026-12-25.** All 16 steps are built and checked: the Jailor's fight is playable as the mission "The Last Name" (`royal_bedchamber`), in turn based and real time, for 1 to 4 heroes. 839 related unit tests, the 9 full-fight tests and all 224 scenarios pass. Not playtested by a person yet. The measurements, the tuning and the two old engine bugs found are in Step 16's report.

Build the Jailor (chapter 3, upper left wing) as a real boss fight in the game, from the approved Storybook design (`/campaign/ideas/storybook/chapter3-jailor`). Only the boss fight: the wing's missions come later.

## Context

**What was asked for (the user's words, condensed):**

- 400 health + 200 per player (600 alone, 800 with two).
- Doodads and visual juice for his abilities. **No sound effects and no screen shake.**
- The rat's bite must never be larger than the rat.
- Not "solveable": big attacks stay fair (red, slow, always a way out), and light attacks (arrows, darkness circles, rats, keys) are woven into them so shields and dodges have to be chosen.
- Fun alone and with two players; three or four must still work.

**Source of truth for behaviour and numbers.** The approved sketch is code:

- `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/concepts/jailorArena.ts`: how every attack, the walls, chains, rats and the bell behave.
- `.../concepts/jailorDemos.ts` (`FightDemo`): the order of the fight.
- `.../concepts/jailor.tsx`: rules, phases and per-party behaviour in words.

Numbers are already copied into `card_defs/19_enemy_jailor/jailorConstants.ts`. Use those constants, never a literal. The game must not import from the Ideas folder.

All paths below are relative to `app/js/games/minion_battles/` unless they start with `app/` or `docs/`.

**Decisions made for the open questions** (the same in turn based and real time, so there is no difference between the modes):

1. A big attack that is dodged by everybody counts as a miss for the tally. A hit or a block keeps the wall clean.
2. In the bell one third is safe, and in that third only every other ring.
3. A dash or teleport stops at the end of the chain.
4. The chain holds for 10 seconds of world time (one round) and arrows use the same timings in both modes.

## Architecture

Everything new that is not about this one boss is a reusable engine piece. Step 1 wrote the types and the wiring for all of them:

| Piece | File | What it is |
|---|---|---|
| Strike shapes | `abilities/strikeShapes.ts` (complete) | circle / ring / lane / sector as data: hit test, outline, clipping, telegraph drawing |
| Area sections | `game/arenas/areaSections.ts` (complete) | an area cut into slices round its middle |
| Chains | `game/units/components/chainBind.ts`, `game/chains/chainGeometry.ts` (complete), `game/chains/chainOps.ts`, `chainBindHooks.ts` (stubs) | a chain on any unit, anchored to any unit |
| Proximity cast | `game/units/components/proximityCast.ts` (complete), `proximityCastHooks.ts` (stub) | cast when an enemy lingers too close |
| Attack script | `game/units/unitAI/scriptedBoss/attackScript.ts`, `context.ts` (complete), `scriptedBoss_run.ts` (stub) | a boss's attack order as data on its def |
| Closing area | `game/directors/closingArea/closingAreaDirector.ts` (types, stub tick), `game/arenas/closingAreaView.ts` (complete) | bars that close in as the owner loses health |
| Arena fire | `game/directors/arenaFire/arenaFireDirector.ts` (types, stub tick) | walls that shoot, company for big attacks, the tally |
| Slow section | `game/directors/slowSection/slowSectionDirector.ts` (types, stub tick) | one slice of the floor where heroes are slow |
| Block outcome | `abilities/blockingHelpers.ts` (complete) | `DamageOutcome.blocked`: `hit || blocked` = it touched somebody |
| Def fields | `game/units/unit_defs/unitDef.ts` (complete), `game/units/enemyHealthScaling.ts` (complete) | `healthPerPlayer`, `attackScript`, `prefersPrey` |
| Renderers | `game/GameRenderer/renderers/ChainRenderer.ts`, `ArenaRenderer.ts` (stubs, wired into `GameRenderer`) | chains; bars, warnings, slow slice, tally plate |
| Effects | `game/effect_defs/jailorEffects.ts` (type names, empty visuals, registered) | the juice |
| Ability lists | `card_defs/19_enemy_jailor/{chainAttack,yard,yardFire}Abilities.ts` (empty lists, registered) | one list per step, so steps do not share a file |

If a contract turns out to be wrong or short of a field, the step that owns the file changes it and says so in its report. Contract files marked "complete" are read-only for every step except where a step lists them.

**Clocks.** All timers are world seconds (`gameTime`), except a hero's own cast time. Randomness only through `generateRandomInteger` on the engine. State holds ids and plain data and survives `toJSON` / `fromJSON`.

**Colours.** Big attacks `JAILOR_RED`. Light attacks pale steel, iron or violet and thin. Slow ground blue. Nothing light is red.

---

### Step 1: Contracts and wiring
Depends on: none
Model: orchestrator (writes the shared types itself so that later steps have disjoint files)
Files: the "complete" and "stub" files in the table above, `game/directors/directorConfig.ts`, `game/units/components/builtinComponents.ts`, `game/units/components/unitComponentHooks.ts`, `game/units/unitAI/index.ts`, `game/units/unitAI/contextTypes.ts`, `game/effect_defs/index.ts`, `game/GameRenderer/GameRenderer.ts`, `card_defs/AbilityGroupId.ts`, `abilities/AbilityRegistry.ts`, `card_defs/19_enemy_jailor/jailorConstants.ts`

- [x] Shared types, constants, stubs and registry wiring
  - Done by the orchestrator. Type-check passes.

### Step 2: Chains that hold
Depends on: Step 1
Model: opus (touches where every unit may stand, in lockstep, and the player's move previews)
Files: `game/units/components/chainBindHooks.ts`, `game/units/components/chainBind.ts`, `game/chains/chainOps.ts`, `game/chains/chainGeometry.ts`, `terrain/playerMovePath.ts`, `game/units/unitMovementTick.ts`, `game/GameRenderer/renderers/PreviewRenderer.ts`, `game/GameRenderer/renderers/ChainRenderer.ts`, `game/chains/chains.test.ts` (new), and for the preview only: the one or two UI/targeting files that call `resolvePlayerMoveSegment` or draw a dash/teleport landing point, if they need it (name them in the report)

- [x] `chainOps.ts`: `chainUnit(engine, unit, bind)` releases any chain the unit already carries, then writes the new one. `releaseChain(engine, unit)` takes the chain off; if the bind has `dropsAnchor` and the anchor is still alive and no other chain uses it, remove the anchor from play quietly (no corpse, no death triggers; look for the existing despawn helper used by `boundUnits.ts`). It adds a `CHAIN_BREAK_EFFECT_TYPE` effect (from `game/effect_defs/jailorEffects.ts`) halfway along the chain.
- [x] `chainBindHooks.ts` tick, for every chained unit in unit order: (a) release when `expiresAt` has passed, when the anchor or the source unit is dead or out of play, or when the chained unit died; (b) move `lengthPx` towards `change.toPx` by `change.pxPerSec * dt`; when the chain would get shorter while `chainCaughtOn` finds something solid, keep the length; drop `change` when it arrives; (c) bring the unit inside its length with `clampToChain`. The clamp must not put the unit into a blocked cell: use the same terrain check unit movement uses, sliding or stopping short instead. A unit that is pulled is moved, not damaged.
  - Works for everything that moves a unit: walking, dashes, knockback, teleports. They all write `x` / `y` during the tick, and this hook runs last.
  - A walking unit that makes no more headway against its chain stops walking (clear its movement path), so a hero does not run on the spot until the round ends and turn based mode does not wait for a move that cannot finish. Decide "no headway" from the unit's distance to its move target not shrinking by more than a hair this tick while its chain is at full stretch.
- [x] Moves chosen by a player are cut to the chain up front: `resolvePlayerMoveSegment` (or its caller, whichever sees the unit) clamps the target with `clampToChain`, and `PreviewRenderer` shows the clamped spot. Keep it generic: no mention of the Jailor.
- [x] `ChainRenderer`: for each `listLiveChains`: iron links from anchor to unit, sagging when slack and straight when tight (`drawChainLinks`, `IRON_CHAIN_STYLE` in `game/effect_defs/chainEffects.ts`), an iron cuff ring round the unit's feet, and for the chained hero a thin dashed circle at the chain's length, fading in as `stretch` passes 0.6. A chain with an end time shows the last 3 seconds by its links blinking paler. When tight (`stretch` >= 0.85) the links brighten to `JAILOR_IRON`, which is how a player learns that a tight chain can trip him. Copy `TetherRenderer` for visibility rules, pooling and `Graphics` reuse; redraw only what is needed.
- [x] Tests in `game/chains/chains.test.ts`: a walking, a knocked back and a teleported unit all end the tick inside the length; the chain ends on expiry, on the anchor's death and on the source's death, and a `dropsAnchor` stake goes with it; a chain being pulled in drags the unit, and does not while a solid tile is in between; `findChainAcross` finds a tight chain across a path and ignores a slack one; a chain survives `toJSON` / `fromJSON`.

Verify: `game/chains/chains.test.ts`, `terrain/playerMovePath.test.ts`

**Report:**
- Done as specified, tests written, not run. Extra files: `game/interaction/tools/DefaultTool.ts` (clamps the click), `abilities/previewHelpers.ts` (movement preview stops at the chain's end). `chainBind.ts` needed no change.
- `ChainHost` needs `getUnit`, `addEffect`, `units`, `gameTime` (an `AbilityEngineContext` satisfies it; test stubs supply all four). New in `chainGeometry.ts`: `clampWalkToChain`, `holdStepOnChain`, `isStepHeldByChain`; in `playerMovePath.ts`: `cutMoveToReach`.
- A `dropsAnchor` stake goes by the existing ephemeral despawn, only when no other chain uses it.
- A unit more than 20 px past the end that cannot be dragged back is set down on the nearest open floor along the chain.
- Real time: a steered hero slides along the chain's end while the direction is held.
- Follow-up (orchestrator): the previews of `DashBehaviour.createTargetPreview`, `windSlide.ts` and lunge lock-on can still draw past the chain; the moves themselves are held.
- Step 16 also runs: `terrain/playerMovePath`, `unitMovementTick.*`, `unitSteering`, `tether`, `PathfindingManager`, `PlayerInteractionManager`, `selectCompanionPreview`, `previewHighlightedUnits`, `previewHelpers` tests.

### Step 3: The closing yard and the slow third
Depends on: Step 1
Model: opus (moves units and changes terrain in lockstep; must never leave a unit in a wall)
Files: `game/directors/closingArea/closingAreaDirector.ts`, `game/directors/slowSection/slowSectionDirector.ts`, `game/arenas/closingAreaView.ts`, `game/directors/closingArea/closingArea.test.ts` (new), `game/directors/slowSection/slowSection.test.ts` (new)

- [x] `closingArea` tick. Owner = first living unit with `ownerCharacterId`. When its health fraction is at or below the next step's `healthBelow` and nothing is closing, start `closing` from the current inset to the step's. A big hit that crosses two steps closes them one after the other. While closing, `insetTiles` runs linearly over `closeSeconds` (world time), and every living unit that is inside the start area is pushed in so its whole body is inside the live rectangle (bosses too). No damage. When it arrives, repaint the tiles between the old and new rectangle with `sealTerrain` through `TerrainManager.replaceFloorTile` (inset values are whole tiles at rest). A unit pushed onto a blocked cell (a post) goes to the nearest open one inside the area.
  - Chests, dropped items, deployables or hazards on a sealed tile: leave them, unless an existing helper clears a changed tile.
  - The owner dead: bars stop where they are at the next whole inset (finish the running step; start no more).
- [x] Lamps: with `lamps` set, the director keeps one light source at the middle of each side plus one at each corner of the live rectangle (8 in all) and moves them with the bars. Use `engine.addLightSource` and `LightSource` (`game/lightSources/`); give them fixed ids from the director id so a restored battle finds them again, no decay, and update the light grid only when they moved a tile. The lamps are never damaged or picked up: check what a light source on the floor allows and pick the settings of a fixed light.
- [x] `slowSection` tick. Nothing until the owner's health is at or below `fromHealthBelow`; then announce a random slice. `next.at = now + warnSec`; at that time `slice = next.slice`. A rise of `cueVariable` (`game/battleVariables.ts`) announces another slice (never the current one). The warning keeps the old slice slow until the swap. Every tick, each living hero (enemy of the owner's team) whose centre is in the slow slice and inside the live rectangle gets `applyTimeSlow` (`buffs/TimeDilationBuff`) with `tempo`, a short duration that is refreshed (about 0.25 s, as `game/terrainEffects/standingTimeSlow.ts` does it) and the config's `slowSourceId`. It ends on the tick after the hero steps out or shortly after. The owner dead: no slow, no warning.
- [x] Tests: the area closes at its health steps, one at a time, and pushes a unit inside; closed tiles block walking but not projectiles; the lamps follow; the slow slice starts at its health, slows a hero inside it and not one outside or an enemy, warns before it moves, and moves on the cue; both directors survive `toJSON` / `fromJSON` mid-move.

Verify: `game/directors/closingArea/closingArea.test.ts`, `game/directors/slowSection/slowSection.test.ts`

**Report:**
- Done as specified, tests written (13 + 5), not run.
- Extra: fallen heroes are pushed in too; units landing in the closed ring later are put back inside; walks ordered behind the bars end at the bars; `create` throws on bad insets.
- `closingAreaRect` lives in the director file, re-exported by `closingAreaView.ts`, which also exports `closingAreaLampSpots(rect)` (Step 8: lamp cages) and `openSpotInside(terrain, rect, x, y)` (Step 10: moving units off a rising post).
- Step 8: read progress from `insetTiles` / `view.rect`, not `closing.startedAt` (bars stand still in a story pause).
- A cue during an announced slow-slice move is dropped. The warning runs on world time.

### Step 4: The walls shoot
Depends on: Step 1
Model: opus (cadence, aim and company rules decide how the fight feels; seeded randomness)
Files: `game/directors/arenaFire/arenaFireDirector.ts`, `game/directors/arenaFire/arenaFire.test.ts` (new), `card_defs/19_enemy_jailor/yardFireAbilities.ts`, `card_defs/19_enemy_jailor/1915_YardArrow/1915Ability.ts` (new), `card_defs/19_enemy_jailor/1916_ThrownDark/1916Ability.ts` (new), `game/projectiles/projectile_defs/` (one new def file for a pale iron arrow plus its registration line)

- [x] Two damage-owner abilities, never cast by anybody: `YARD_ARROW_ID` "Slit Arrow" (ranged, `YARD_ARROW.damage`) and `YARD_LOB_ID` "Thrown Dark" (`YARD_LOB.damage`), with tooltips, light so they never injure or stagger beyond a normal light hit. Look at how Court Crystals or Garden Heart register abilities that only own damage. Export them in `YARD_FIRE_ABILITIES`.
- [x] Director tick, following `stepFire`, `arrow`, `volley`, `lob`, `weave`, `payUp` in the sketch:
  - `heat` = the stage the owner's health has reached, plus tally marks × `tally.heatPer`, capped at 1.2.
  - Arrow cadence: every `lerp(2.6, 0.8, heat)` seconds × a random 0.75 to 1.25. Lobs only above heat 0.2: every `lerp(3.6, 1, heat)` × 0.75 to 1.25. Both are faster by `1 + extraHeroRate × (living heroes − 1)`.
  - An arrow is announced at a random spot of a random side of the **live** rectangle (`getClosingArea`), aimed at a random living hero; half of them lead a moving hero by 0.7 of the flight time. `firesAt = now + arrow.warnSec`. Then a projectile flies across at `arrow.speed` and dies at the far bars.
  - Above heat 0.55, 3 in 10 arrows are a row of four, 78 px apart, flying straight across (parallel to a side), centred on a hero.
  - A lob lands within ±55 px of a random hero's position 0.5 s from now, kept inside the live rectangle. It hits everyone inside `lob.radius` through `tryDamageOrBlock`, once, with the circle's middle as the attack's source for blocks.
  - Company (`company`): once the owner is at `healthBelow` or lower, each new cast of one of `abilityIds` (by its start time) queues one light shot `delaySec` later: a lob beside the hero on the far side from the owner (where they will run), then next time an arrow, in turn.
  - Tally: at `full` marks, set the variable to 0 and fire `volleys` rows of four over `volleySeconds`, from alternating sides, each row aimed at a hero, with the usual warning.
  - Shots announced before a side moved keep their line but start from the live bars.
  - The owner dead or away: drop every announced shot and stop. Nothing fires in the first 2 seconds.
- [x] The projectile looks like a slim iron bolt with a pale trail, violet nowhere. Lobs in flight and landing: the renderer (Step 8) draws the falling orb from the director state; on landing add a small dark splash effect (reuse an existing darkness burst effect if one fits).
- [x] Tests: with a fixed seed the same shots come in the same order (run twice, compare); more heat means more shots over a minute; an arrow announced at t fires at t + warning and hits a hero standing on its line; a lob hits inside its circle and not outside; a cast brings one company shot; a full tally resets and fires its rows; no shots after the owner's death; state survives `toJSON` / `fromJSON`.

Verify: `game/directors/arenaFire/arenaFire.test.ts`

**Report:**
- Done as specified, tests written, not run.
- State changes: `companyAt` is now `companyDue: { at, heroId }[]` (company goes to the hero the big attack is aimed at); new `quietUntil`, `tracks`. `shots`, `ArenaShot` and `config` unchanged. `arenaFireHeat(config, health, marks)` is exported.
- A company lob lands just past the hero, seen from the owner: running straight away from him is what it punishes.
- Arrows stop at solid terrain (posts are cover) and at the bars' current position. A landing lob uses the `DarknessRupture` burst; the arrow is a new `iron_bolt` projectile.
- Step 13: declare `arenaFire` after `closingArea`, so it reads this tick's bars.
- Company sees a big attack while it is in the owner's `activeAbilities`, once per `startTime`.

### Step 5: Strikes made of shapes, a charge that can be tripped
Depends on: Step 1
Model: opus (cast behaviours used by every boss from now on; land exactly once, block and dodge rules)
Files: `abilities/CastBehaviours/ShapeStrikeBehaviour.ts` (new), `abilities/CastBehaviours/ShapeStrikeBehaviour.test.ts` (new), `abilities/CastBehaviours/index.ts`, `abilities/CastBehaviours/ChargeBehaviour.ts`, `abilities/CastBehaviours/ChargeBehaviour.stopCheck.test.ts` (new), `buffs/ExposedBuff.ts`, `buffs/ExposedBuff.damageMultiplier.test.ts` (new), `game/units/unitDamage.ts`, `abilities/archetypes/BasicAttackBuilder.ts`, `abilities/archetypes/defineMeleeStrike.ts`, `abilities/archetypes/BasicAttackBuilder.look.test.ts` (new)

- [x] `CastBehaviours.ShapeStrike(config)`; attach it to a windup interval, it lands on the window's last tick. Use exactly this shape:

  ```ts
  export interface ShapeStrikeConfig {
      damage: number;
      /** Where it lands. Asked once when the window opens; every tick until the end with `tracking`. Empty = no strike. */
      shapes: (ctx: CastBehaviourBaseContext) => readonly StrikeShape[];
      tracking?: boolean;
      /** Telegraph colour. Default big-attack red. */
      color?: number;
      /** Drawn thinner and fainter. */
      light?: boolean;
      /** How much of a unit's body has to be inside (1 = touching is enough). Default 1. */
      bodyShare?: number;
      /** Trim the telegraph to the battle's closing area. Default true when there is one. */
      clipToArea?: boolean;
      /** Push everyone it hits this far from the caster (stopping at walls). */
      shovePx?: number;
      /** Where a block has to face. Default the caster; `'shape'` = the middle of the shape that hit. */
      blockFrom?: 'caster' | 'shape';
      /** Beats blocks: only a dodge (i-frames, untargetable) avoids it. */
      beatsBlocks?: boolean;
  }
  export interface ShapeStrikeResult {
      shapes: readonly StrikeShape[];
      /** Units that took it. */
      hit: Unit[];
      /** Units it touched, blocked hits included. */
      touched: Unit[];
  }
  behaviour.withOnLand((ctx, result) => void)
  ```

  - Shapes live in the cast's payload per interval (JSON-safe), so a restored battle shows and lands the same area. Several `ShapeStrike` intervals in one cast do not share state.
  - One hit per unit however many shapes overlap. Targets: hostile, alive, targetable, `filterCombatHitTargets`, in hit priority order as `CircleHitbox` and `landAreaStrike` do it. Damage goes through `tryDamageOrBlock`; `touched` uses `outcome.hit || outcome.blocked`.
  - An interrupted cast never lands.
  - The telegraph is drawn by the behaviour from the payload in `renderActivePreview` (see how other behaviours do it; if behaviours cannot draw, export `renderShapeStrikeTelegraph(gr, caster, active, gameTime, engine)` and say so in the report) with `drawStrikeShapes`, `progress` = how far through the window.
- [x] `ChargeBehaviour.withStopCheck(check, onStop)`: `check(segment, ctx)` returns a world point or null, asked each tick for the stretch covered; on a point the caster stops exactly there, the rest of the window neither moves nor hits (as `withStopOnFirstHit` ends it), and `onStop(point, ctx)` runs once. Units met before the point on the same tick are still hit. Also `withOnFinish((ctx, { hitAnyone, touchedAnyone, stopped }) => void)`, once, when the lunge is over.
- [x] `ExposedBuff` takes an optional `damageMultiplier` (constructor option, serialized, absent = `EXPOSED_DAMAGE_MULTIPLIER`), and `unitDamage.ts` uses the buff's value.
- [x] `BasicAttackConfig` gains optional look settings: the telegraph's start radius, the hit effect (`{ effectType, radius }`, default the current punch) and a hit size limit, threaded through `defineMeleeStrike`. Defaults leave every existing attack exactly as it is.
- [x] Tests: a strike lands once at the end of its window on a unit in two overlapping shapes, misses one outside, reports a blocked hit as touched and an i-frame dodge as not touched, tracks when asked, does not land when interrupted, and its area survives `toJSON` / `fromJSON`; a charge stops at the given point and tells the ability; a doubled `ExposedBuff` doubles damage and a plain one is unchanged; a basic attack without look settings is unchanged.

Verify: `abilities/CastBehaviours/ShapeStrikeBehaviour.test.ts`, `abilities/CastBehaviours/ChargeBehaviour.stopCheck.test.ts`, `abilities/CastBehaviours/ChargeBehaviour.test.ts`, `buffs/ExposedBuff.damageMultiplier.test.ts`, `abilities/archetypes/BasicAttackBuilder.look.test.ts`

**Report:**
- Done as specified, tests written, not run.
- Behaviours cannot draw: every ability with a `ShapeStrike` sets `renderActivePreview: renderShapeStrikeTelegraph` (exported from `ShapeStrikeBehaviour.ts`) or calls it from its own. Pass `color: JAILOR_RED` (the default is the shared danger red).
- **A strike can be silently lost:** `applyCoopTailSplit` removes behaviours from a Windup interval that comes after the cast's last Active interval. Matters for 1911 Reel In and 1909's second toll: make that window Active, or use `withJuggernautBeforeCooldown`. A cast with no Active interval is not affected.
- `onLand` runs when nobody was touched, not when `shapes` returned an empty list. An interrupted charge never calls `onFinish`. `onStop` then `onFinish` run on the tick the lunge ends.
- `new ExposedBuff(seconds, { damageMultiplier: 2 })`. Basic attacks: `look: { telegraphStartRadius, hitEffect: { effectType, radius }, maxDrawnWidthPx }`; set `hitEffect` too when the limit is under 17 px.
- Orchestrator: `LitClippingPreviewGraphics.fill` dropped polygon fills in dark battles; fixed there. `DashBehaviour` plans and previews a chained dash inside its chain.
- Step 16 also runs: `ChargeBehaviour.hitRule`, `DashBehaviour.extensions`, `behaviours`, `abilities/meleeStrikeTooltip`, `abilities/telegraphTracking`, `game/flatDamageReduction` tests and the `LitClippingPreviewGraphics` test.

### Step 6: A boss that follows a script
Depends on: Step 1
Model: opus (AI in lockstep; must never stall the round in turn based mode)
Files: `game/units/unitAI/scriptedBoss/scriptedBoss_run.ts`, `game/units/unitAI/scriptedBoss/attackScript.ts`, `game/units/unitAI/scriptedBoss/context.ts`, `game/units/unitAI/scriptedBoss/scriptedBoss.test.ts` (new), `game/units/components/proximityCastHooks.ts`, `game/units/components/proximityCast.test.ts` (new), `game/units/unitAI/hunt/hunt_seek.ts`, `game/units/unitAI/hunt/huntPrey.test.ts` (new), `game/units/enemyHealthScaling.test.ts` (new, or extend the existing test of that file)

- [x] `scriptedBoss_run` plays the def's `attackScript` as `attackScript.ts` describes. Follow `unitAI/displacerBoss/*`, `utils.ts` and `grantedCasts.ts` for ordering casts, moving and ending turns:
  - The phase index = number of unit phases entered (`phases` component); a change drops the queue and starts the new phase's `opener`, then `loop`.
  - `cast`: resolve the target from `at` (an enemy = living, on another team, not a stand-in or fixture), grant a use of the ability so uses never block a script, then order it with that unit as target (abilities without targets get none). Wait until the cast is over before the next step.
  - `onlyIf` false: skip the step at once. A step that cannot be cast for 2 seconds is dropped, so a script can never hang.
  - `stalk`: walk after the nearest enemy, stopping at `stalkStopPx`, until the time is up.
  - `anyOrder`: seeded shuffle when the group comes up. The RNG's low bits cycle, so draw with a wide span as `abilityRotation.ts` does. Do not start with `scriptLastShuffled`.
  - The unit keeps ending its turns as other AIs do, so rounds and the turn based pause work as usual. He stops moving while he casts.
- [x] `proximityCastHooks.ts` tick as described in `proximityCast.ts`, casting with `grantAbilityUses` + `executeUnitAbility` like `cadenceCastHooks.ts`, so it goes off beside another cast. Check that casting it does not cancel or restart the cast under way.
- [x] `hunt_seek`: with `prefersPrey: 'chained'` on the def, chained enemies (`chainOn`) come first, nearest of them; then the nearest of the rest. Default unchanged.
- [x] Tests: a script plays in order, skips a step whose condition fails, starts over at a new phase with its opener, shuffles the same way for the same seed and never starts with the last one, and survives a JSON round trip in the middle; a hero lingering close triggers the cast once per `everySec` and leaving resets it; hunting prefers a chained hero; `healthPerPlayer` gives 600 / 800 for a 400 + 200 def.

Verify: `game/units/unitAI/scriptedBoss/scriptedBoss.test.ts`, `game/units/components/proximityCast.test.ts`, `game/units/unitAI/hunt/huntPrey.test.ts`, `game/units/enemyHealthScaling.test.ts`

**Report:**
- Done as specified, tests written, not run. New exports in `attackScript.ts`: `shuffleAttackGroup`, `lastCastOf`. Context fields `scriptTurns` and `scriptStepSince` replace `scriptPicks` and `scriptStalkUntil`.
- A script ability must declare `targets` (or select definitions) to receive the aimed unit. A pick that fits nobody (`at: 'chained'`, nobody chained) widens to any enemy in turn: use `onlyIf` to skip. Pets, illusions, structures, stand-ins and fixtures are not enemies.
- A script ignores uses and the range and schedule in `aiSettings`; it honours `canUse`, tags and cost.
- A key swing or rat release during a stalk delays the next scripted step until that cast ends. While stalking he has a combat target, so the recovery step-back can apply if his def has `aiSettings` (Step 12: avoid).
- `prefersPrey` acts when a target is picked; a rat already on a hero stays on them.
- Two casts at once that shared a window id wiped each other's behaviour state (`unit.activeCastBehaviours`). Fixed by the orchestrator: records are keyed by ability as well (`castBehaviourRecordKey`), test in `game/units/overlappingCasts.test.ts`.

### Step 7: Art: the Jailor, his rats, his furniture
Depends on: Step 1
Model: sonnet
Files: `assets/characters/jailor.svg`, `assets/characters/cell_rat.svg`, `assets/characters/gaol_stake.svg` (new), `game/units/unit_defs/unitSprites.ts`, `game/doodads/gaolFurnishingsSvg.ts` (new), `game/doodads/doodadDefs.ts`, `game/doodads/AGENTS.md`

- [x] Save the approved art as assets: `jailor`, `rat` and `stake` from `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/conceptSprites.ts` (same viewBox, same black disc). Improve them where you can without changing who they are: the Jailor is a heavy man in a barred helm with two lit eyes, a key on his chest and chains at his sides; the rat is a rat at 24 px across (big ears or tail readable at that size). Register them in `UNIT_SPRITE_URLS` as `jailor`, `cell_rat`, `gaol_stake`.
- [x] Doodads, in the style of `ritualFurnishingsSvg.ts` / `ironBarsSvg.ts` (top-down, 40 px per cell, muted stone and iron, `JAILOR_IRON` `#ffb44d` for the small lit things), all exported from `gaolFurnishingsSvg.ts` and registered in `DOODAD_DEFS`:
  - `GaolCellBars` (1x1, run with caps): cell front with a lock plate, over dark straw.
  - `StrawBed` (2x1): thin mattress, a folded belt on the pillow.
  - `RatGrate` (2x1, inlay): a floor-level drain with bent bars, where rats come from.
  - `ChainRing` (1x1, inlay): an iron ring set in a flagstone with a few links.
  - `YardDrain` (2x2, inlay): the round drain in the middle of the yard, worn grooves running to it.
  - `YardPost` (1x1): an iron-bound stone post with a ring, for the tiles where posts rise. Looks solid; it goes on a blocked tile.
  - `ListeningPipe` (1x1 slice, plus an end with a horn): brass pipe along a wall.
  - `LedgerDesk` (2x1): desk with an open ledger, pen and a ring of keys.
  - `GaolGate` (4x1): the shut double gate the party came through, chained.
  - `TallyScratches` (2x1, inlay, on wall cells): old tally marks scratched in fives.
  - `YardLamp` (1x1): iron wall lamp, lit.
- [x] Doodad guide: add the file to the table in `game/doodads/AGENTS.md`.

Verify: `game/doodads/*.test.ts` that already exist (no new tests; art is not tested)

**Report:**
- Done; art looked at in a browser at true size and enlarged.
- Sprites: `UNIT_SPRITE_URLS.jailor`, `.cell_rat`, `.gaol_stake`.
- Doodads (cols × rows; "tied" = removed when the terrain under it changes): `GaolCellBars` / `GaolCellBarsPlain` / caps (1×1, tied, east-west run, straw at the north; run `DOODAD_RUNS.gaolCellBars`), `StrawBed` (2×1, tied, pillow west), `RatGrate` (2×1, inlay, east-west), `ChainRing` (1×1, inlay), `YardDrain` (2×2, inlay), `YardPost` (1×1, tied), `ListeningPipe` + caps with horns (1×1, tied, run `DOODAD_RUNS.listeningPipe`), `LedgerDesk` (2×1, tied, ledger west), `GaolGate` (4×1, tied, east-west), `TallyScratches` (2×1, inlay, for wall cells), `YardLamp` (1×1, tied, hangs south from the cell's top edge; west at 90, north at 180, east at 270).
- Side walls: `rotation` 90 or 270. A pipe that runs into the desk: `doodadRun(DOODAD_RUNS.listeningPipe, from, to, { end: false })`.
- `YardPost` is tied: place it **after** the tile under it has become the post (Step 10).

### Step 8: What you see: the yard
Depends on: Step 1
Model: opus (a large hand-drawn renderer that must stay cheap)
Files: `game/GameRenderer/renderers/ArenaRenderer.ts`, `game/GameRenderer/renderers/arenaDrawing.ts` (new, optional helpers)

- [x] Draw from the directors' live state (`getClosingArea`, `ARENA_FIRE_DIRECTOR`, `SLOW_SECTION_DIRECTOR` through `engine.directorManager`), so nothing is drawn when a mission has none of them. Follow `paintWalls` and `paintSlow` in the sketch for the look. Keep one `Graphics` per layer and redraw static parts only when their inputs change.
  - **Bars:** a frame of upright iron bars on the live rectangle's edge, with a heavier rail, corner posts and a dark gap behind; arrow slits at even spacing; the lamps of the closing area as lit iron cages. While closing: the bars judder by a pixel or two (render only; **no screen shake**), dust and sparks run along the foot of the bars, and the strip about to be lost is hatched in pale iron. The floor outside the bars is darkened.
  - **Arrows:** from the slit, a thin pale line across the yard that sharpens until it fires, and the slit glows. Under a row of four, four lines.
  - **Lobs:** a violet circle filling to its edge, and a dark orb with a violet rim that grows as it falls onto it (its height shown by its shadow).
  - **Slow slice:** a faint blue wedge trimmed to the live rectangle with a clock face and slow-turning hands in its middle; the hands and slow motes drift at half speed. The announced slice: a dashed blue outline and a sweep that fills over the warning.
  - **Section lines and rings:** while the owner casts the bell (`JAILOR_BELL_ID`, `JAILOR_DOUBLE_BELL_ID`), nothing here: the ability draws those itself.
  - **Tally plate:** on the wall above the top bars, a wooden board with `tally.full` slots; marks scratched in as the variable rises, glowing hotter near full, the whole plate flashing when it empties.
- [x] Order: warnings above floor decals, under units; bars above the floor and doodads. Everything respects the renderer's visibility rules (full darkness outside the lamps should not hide a warning inside the yard, which is lit).
- [x] Take the owner's colours from `jailorConstants.ts` only through the director configs where they have a `color`; otherwise define neutral constants at the top of the file (this renderer is engine code and must not import `card_defs/19_enemy_jailor`; check `game/contentLayering.test.ts`).

Verify: `game/contentLayering.test.ts` (existing)

**Report:**
- Done; looked at in a headless browser with made-up scenes, not yet in the live game. About 0.5 to 1 ms a frame (1.5 ms while the bars move).
- `readArenaScenes(engine)` turns the directors into plain data; `new ArenaRenderer(container).renderScenes(scenes, gameTime, wallTime)` draws made-up scenes (Step 14). The `draw…` functions are exported from `arenaDrawing.ts`.
- Step 13: the cage stands 22 px outside the live floor. The tally plate (about 83 × 40 px) hangs three quarters along the top side, its middle 49 px above the floor's edge, and moves in with the bars: keep pipes and the desk out of that spot. The bars carry lamps at the corners and side middles, so no `YardLamp` doodads there.
- Step 14: `drawStrikeShapes` does not take a plain Pixi `Graphics`; wrap it with `labelledPreviewGraphics.ts`.
- Orchestrator: the ray helper written twice (`arenaDrawing.ts`, `arenaFireDirector.ts`) is now one function.

### Step 9: What you see: iron, stone and bells
Depends on: Step 1
Model: sonnet
Files: `game/effect_defs/jailorEffects.ts`

- [x] Give every effect type in the file its visual, one def per type, following `chainEffects.ts`, `impactEffects.ts` and the ground slam effect for structure (progress from the effect's age, a single `Graphics`, seeded jitter from `effectData.seed` or the effect id, no `Math.random`). All drawn in code, no images, no sound, no screen shake:
  - `ShackleSnap`: 0.45 s. Six links fly in from the ring and slam shut on the middle, a bright iron ring closes, two sparks.
  - `ChainBreak`: 0.7 s. Eight broken links scatter, tumble and fade, small flash.
  - `IronStrike`: 0.55 s. The shapes flash white-red once and fade; cracks run through each shape from its middle (or along a lane); flagstone chips and a few sparks. Must follow the shapes exactly (`strikeShapeOutline`, `clipToRect`), whatever they are.
  - `BellToll`: 1.1 s. Three rings of pale gold roll outwards with a soft ripple between them, and a bell outline swings once over the middle.
  - `KeySwing`: 0.35 s. A fan of five keys sweeps a full turn with a pale trail at `effectRadius`.
  - `Trip`: 0.8 s. A skid along `effectData.angle`, dust to both sides, a burst of sparks at the point.
  - `PostRise`: 0.7 s. A ring of broken stone thrown up, dust, a square shadow filling in.
  - `RatBite`: 0.28 s. Two short rows of small teeth snap shut along `effectData.angle`, with a tiny red nick. **Never wider than `effectRadius` × 2** at any moment, including strokes.
- [x] Ground effects (`IronStrike`, `BellToll`, `PostRise`) set `drawUnderUnits`.

Verify: type-check and lint only (the Storybook entry of Step 14 shows them)

**Report:**
- Done; lint and types pass, not seen on screen yet. What a caller passes (`duration` in world seconds; `effectData.seed` optional):

  | Effect | `x` / `y` | `duration` | `effectRadius` | `effectData` |
  |---|---|---|---|---|
  | `ShackleSnap` | where the shackle closes | 0.45 | `JAILOR_SHACKLE.markRadius` | `{ seed? }` |
  | `ChainBreak` | halfway along the chain | 0.7 | omit | `{ seed? }` |
  | `IronStrike` | `strikeShapeCentre(shapes[0])` | 0.55 | not used | `{ shapes, color: JAILOR_RED, seed, clip? }` (`clip` = the live yard rect) |
  | `BellToll` | middle of the yard | 1.1 | about half the live yard's width | none |
  | `KeySwing` | the Jailor, on the tick the keys land | 0.35 | `JAILOR_KEYS.radius` | `{ angle? }` |
  | `Trip` | where he goes down | 0.8 | omit | `{ angle, seed? }` (the way he ran) |
  | `PostRise` | centre of the post's tile | 0.7 | omit | `{ seed? }` |
  | `RatBite` | the bite point on the victim | 0.28 | 12 or less (default 10) | `{ angle }` (rat towards victim) |

- `BellToll` is not trimmed to the yard. Effects do not follow units.

### Step 10: His big attacks
Depends on: Step 2, Step 5, Step 9
Model: opus (nine linked attacks; the heart of the fight)
Files: `card_defs/19_enemy_jailor/chainAttackAbilities.ts`, `card_defs/19_enemy_jailor/jailorStrikes.ts` (new, shared helpers), `card_defs/19_enemy_jailor/1901_IronSlam/1901Ability.ts`, `1902_Shackle/1902Ability.ts`, `1903_ChainLane/1903Ability.ts`, `1904_ChainRing/1904Ability.ts`, `1905_TwinLanes/1905Ability.ts`, `1906_DeadWeight/1906Ability.ts`, `1907_RunDown/1907Ability.ts`, `1910_LastName/1910Ability.ts`, `1911_ReelIn/1911Ability.ts` (all new, in that folder), `card_defs/19_enemy_jailor/chainAttacks.test.ts` (new)

- [x] `jailorStrikes.ts`: `landBigStrike(ctx, result)`: used by the `withOnLand` of every big attack here and in Step 11. Adds the `IronStrike` effect for the shapes, and when `result.touched` is empty raises `JAILOR_TALLY_VARIABLE` by one, with a small "tally" flash where he stands (reuse a floating text or pulse effect). Also `yardWallPoint(engine, from, to)`: where a straight line from `from` through `to` leaves the live yard (`getClosingArea`), or a fixed long reach without one.
- [x] 1901 Iron Slam: circle `JAILOR_SLAM.radius` on the target's spot, fixed when the windup starts.
- [x] 1902 Shackle: a small iron circle that follows the target (`tracking`, `beatsBlocks`, no damage, not a big attack, no tally). If it touches the target when it closes: a `gaol_stake` unit rises at the hero's feet (hp `GAOL_STAKE_HP_SOLO`, or `GAOL_STAKE_HP_PARTY` with more than one player; exact hp whatever the player count) and `chainUnit` binds the hero to it: `JAILOR_SHACKLE.lengthPx`, `holdSec`, `dropsAnchor`. `ShackleSnap` effect. A thin chain is drawn from his hand to the circle during the windup. While at least two heroes live and he is in Lockdown, one cast shackles the two farthest unchained heroes, never more than half the group rounded up.
- [x] 1903 Chain Lane: a lane from him through the target's stake to the yard wall, `JAILOR_CHAIN_LANE.width`. 1904 Chain Ring: the ring round the stake; beside the stake is safe. 1905 Twin Lanes: two lanes either side of the stake, at a seeded angle, the strip between is safe. All three lock when the windup starts and need a chained target; without one they strike around the target's own spot.
- [x] 1906 Dead Weight: a circle on every chained hero's spot (`radius`, or `radiusShared` when there are two or more); with nobody chained, on the nearest hero.
- [x] 1907 Run Down: a lane from him through the target to the yard wall, then he runs it (`createCharge`, `JAILOR_CHARGE`). The telegraph is the lane itself, exactly as long as the run. `withStopCheck`: `findChainAcross` with the trip numbers; when he meets a tight chain he goes down on the spot: `ExposedBuff` for `downSec` with `downDamageMultiplier`, `tripDamage` to himself, `releaseChain` on that hero, the `Trip` effect and a big "Tripped!" floating text if one exists. A tripped charge is not a miss for the tally. Hitting a hero does not stop him. After a charge that was not tripped he stands still for `recoverSec`.
  - The dangling chain of the target has to look like something to trip over: while he winds up, the part of the lane where a tight chain would catch him pulses in `JAILOR_IRON` when the chain is currently tight enough and across the lane.
- [x] 1910 The Last Name (opener of the last phase): he walks to the middle of the yard (`KinematicTravel` or the mover the bell uses; walls and heroes do not stop him), then the four posts rise at `JAILOR_POST_OFFSETS` from the middle: a blocking tile that stops projectiles (`TerrainType.Brick`, through `TerrainManager`) with the `YardPost` doodad on it and a `PostRise` effect; units standing there are moved to the nearest open spot, unhurt. Then `chainUnit` binds every living hero to **him**: no end time, `lengthPx` = the larger of their distance and `JAILOR_REINS.lengthPx`, `change` to `JAILOR_REINS.lengthPx`. Marks on the four post tiles are shown through the windup. Not a big attack, no tally.
- [x] 1911 Reel In: for `pullSec` every chain to him shortens to `minLengthPx` at `pullSpeed` (the `change` field; a post in between holds it), then a circle `slamRadius` round him with `slamWindupSec`, during which the chains pay out again at `payOutSpeed`. The circle is a big attack. Any hero not on a chain (a late joiner, revived) is chained again first, as in 1910.
- [x] Every ability: name, short tooltip in the house style with `{12}` damage marks, `aiSettings` that work with the script AI, interrupt policy like the Execution Slam (`card_defs/12_enemy_warden/1202_ExecutionSlam/1202Ability.ts`), the movement preset that keeps him still while he winds up, and `gaol_stake`, `JAILOR_*` constants instead of literals.
- [x] Tests (real engine, `testing/harness`): the shackle binds a hero who stands still or blocks and not one who dodges; each chain attack leaves its safe spot safe and hits the marked one for a hero on a stake; a tight chain across the run trips him and he takes double damage; a slack one does not; a miss raises the tally, a block does not; after The Last Name every hero is chained to him and a post in between stops the pull.

Verify: `card_defs/19_enemy_jailor/chainAttacks.test.ts`

**Report:**
- Done. The orchestrator ran the whole `19_enemy_jailor` folder plus `unitDefRegistry` and `contentLayering`: 170 tests, all pass.
- Shared code in `jailorStrikes.ts`: `defineBigAttack`, `bigStrike`, `landBigStrike`, `raiseTally`, `yardWallPoint`, `yardMiddle`, `walkToYardMiddle`, `livingHeroes`, `stakeSpot`, `takeReins`, `changeReins`.
- Shackle in Lockdown and later: both of two heroes, half (rounded up) from three on, as the approved design says; `mostOnChains` in `1902Ability.ts`.
- All big attacks count half a hero's body (`JAILOR_BELL.bodyShare`), so the strip between the twin lanes is wide enough to stand in.
- Run Down: a shield takes the run once and he goes on; recovery starts when the run ends. The trip breaks the chain, deals 20 and leaves him Exposed (double damage) for 4 s.
- The Last Name cannot be interrupted. Reel In lets the chains out again if he is stopped while pulling.
- In the last phase the chains are in his hand, so attacks aimed at a stake go for the hero's own spot.

### Step 11: The bell, the keys and the rats
Depends on: Step 2, Step 3, Step 5, Step 7, Step 9
Model: opus (the bell's geometry must always leave a reachable safe spot)
Files: `card_defs/19_enemy_jailor/yardAbilities.ts`, `card_defs/19_enemy_jailor/bell.ts` (new), `1908_TheBell/1908Ability.ts`, `1909_BellTwice/1909Ability.ts`, `1912_KeyRing/1912Ability.ts`, `1913_OpenTheCells/1913Ability.ts`, `1914_RatBite/1914Ability.ts` (all new, in that folder), `card_defs/19_enemy_jailor/yardAbilities.test.ts` (new)

- [x] `bell.ts`: `defineBell({ id, name, tolls })` for 1908 (one toll) and 1909 (two). In order: he walks to the middle of the yard (`walkSec`), the lines between the thirds (`YARD_SECTIONS`) and the ring edges glow with nothing marked (`showSec`), then everything that will be hit is marked at once (`windupSec`) and hit.
  - The hit: both unsafe thirds whole, and in the safe third every other ring (`ringEdgesPx`), starting from the ring at his feet, exactly as `toll()` in the sketch. Which rings are safe alternates from toll to toll; the safe third is seeded and never the same twice in a row. In 1909 the second toll moves to the next third and the other rings (`secondWindupSec`), marked the moment the first one lands.
  - Remember the last safe third and ring in the ability note or a battle variable, so it alternates over the whole fight.
  - Only `bodyShare` of a hero's body counts, so a hero standing in the middle of a safe ring is safe. With the smallest yard (10 tiles) there must be a safe spot with room for two; choose the ring set accordingly and prove it in the test for every yard size, safe third and ring set.
  - `BellToll` effect on each landing; `landBigStrike` for the strike; `JAILOR_BELL_VARIABLE` goes up by one when a cast ends.
  - Wedges and rings are strike shapes trimmed to the live yard. A thin line shows the safe spot's outline in pale iron so it reads as "stand here" without words.
- [x] 1912 Key Ring: a light circle round him that follows him (`tracking`, `light`, `JAILOR_IRON`), `JAILOR_KEYS` numbers, shove, `KeySwing` effect. Never counts for the tally. It does not stop his walking or his other cast.
- [x] 1913 Open the Cells: spawns rats at the grates: the middles of the live yard's sides, just inside the bars, the side farthest from the heroes first, spread over two sides when there are more than four. How many: the pack for his current health (`JAILOR_RAT_PACKS`) plus one per living hero. A quick cast (0.4 s) that runs beside whatever else he does; the rats squeeze out of the grate (use an existing `spawnDef` rise animation).
- [x] 1914 Rat Bite: `defineBasicAttack` with the look settings of Step 5: `CELL_RAT_BITE` numbers, telegraph no larger than the rat (start radius ≤ 12 px), `RatBite` effect with `effectRadius` ≤ 12. **Nothing drawn for the bite may be wider than 24 px**, the rat's own width.
- [x] Tests: for every yard size, safe third and ring set there is a spot with room for two bodies that no shape touches, and the walk to it from anywhere in the yard fits in `showSec + windupSec` at a hero's walking speed (use the real base speed; state it in the test); a hero there is unhurt and one in a marked third is hit once; the second toll of 1909 marks a different third; the cells release the right number of rats inside the yard.

Verify: `card_defs/19_enemy_jailor/yardAbilities.test.ts`

**Report:**
- Done; `yardAbilities.test.ts` run by the orchestrator: 20 of 20 pass.
- The bell: the first toll picks among the thirds that were not last and that every hero can walk to in time (slowed heroes count as slower); if none, the nearest. The rings alternate over the whole fight (`jailor_bell_third`, `jailor_bell_rings`). Twice Round marks the next third clockwise the moment the first toll lands.
- Orchestrator: `JAILOR_BELL.windupSec` 2.6 -> 3.1 and `secondWindupSec` 2.4 -> 3, because a walk across the 16 tile yard did not fit. Two heroes who stand far apart may still need one dash in the largest yard. Step 16's soak should report how often the bell hits.
- `JAILOR_BELL_VARIABLE` goes up when the last toll lands (behaviours on a cooldown window are stripped).
- The key ring and the rats have `canUse: () => false`: only `proximityCast` and `hpStep` cast them.
- The rat's bite never draws wider than 24 px (`CELL_RAT_BITE_MAX_WIDTH_PX`), the width of the rat.
- For Step 14: `bellShapes`, `bellSafeShapes`, `bellSafeSpots`, `lastBellToll` are exported from `bell.ts`.

### Step 12: The Jailor, his stakes and his rats as units
Depends on: Step 6, Step 7
Model: sonnet
Files: `game/units/unit_defs/unitDef.ts`, `constants/enemyConstants.ts`, `card_defs/19_enemy_jailor/jailorScript.ts` (new), `card_defs/19_enemy_jailor/jailorUnits.test.ts` (new)

- [x] `jailorScript.ts`: `JAILOR_ATTACK_SCRIPT: AttackScriptDef`, three phases, `stalkStopPx` 130 (just outside his keys, so he does not walk onto a hero):
  - Intake loop: slam → stalk 1.6 → shackle (`farthestUnchained`) → `anyOrder` [lane, ring, twin lanes] at `chained` → Run Down at `chained` → stalk 1.6.
  - Lockdown loop: slam (`inTurn`) → bell → shackle → Dead Weight → `anyOrder` [lane, ring, twin lanes] at `chained`, → Dead Weight → stalk 1.4 → Run Down (`someoneChained`) → stalk 2.
  - The Last Name: opener 1910; loop: Reel In → slam (`inTurn`) → double bell → stalk 1.6.
- [x] Unit defs: `jailor` (Giant, `JAILOR_BASE_HP`, `healthPerPlayer`, `JAILOR_SPEED`, `attackScript`, combat CC and stamina like the Iron Warden; `phases` at 0.65 "Lockdown" and 0.3 "The Last Name", with clamped hits and a short invulnerable banner transition as other bosses have; `hpStep` with `castPerStep` for 1913 at `JAILOR_RAT_PACKS`, held while he casts a bell or The Last Name; `proximityCast` for 1912 with `JAILOR_KEYS`, not during a charge, a bell or The Last Name; bestiary; a death sequence that fits: he kneels, the keys fall), `gaol_stake` (Small, no moves, `boundFixture` AI, `fixedHealth`, does not count as a kill of note, cannot be pushed), `cell_rat` (Tiny, `CELL_RAT_HP`, `CELL_RAT_SPEED`, `hunt` AI, `prefersPrey: 'chained'`, `fixedHealth`, small stack-free crowd).
  - None of them is a dark creature that flees or weakens in light unless the design says so; check `creatureType` options and pick the neutral one.
- [x] `ENEMY_JAILOR`, `ENEMY_GAOL_STAKE`, `ENEMY_CELL_RAT` spawn defs (`ENEMY_IRON_WARDEN` shows the format; `unitAITreeId: 'scriptedBoss'` for the Jailor).
- [x] Tests: 600 hp alone and 800 with two; every ability id the script, `hpStep` and `proximityCast` name is a registered ability id constant; the stake never moves or acts.

Verify: `card_defs/19_enemy_jailor/jailorUnits.test.ts`

**Report:**
- Done; tests written. `ENEMY_JAILOR` (`scriptedBoss`), `ENEMY_GAOL_STAKE` (`boundFixture`), `ENEMY_CELL_RAT` (`hunt`). Phases Lockdown and The Last Name with a 1.5 s untouchable banner.
- Orchestrator: the Lockdown loop follows the approved design again: slam, stalk 2, bell, shackle, two Dead Weights and one Chain Lane in any order, stalk 1.6. No Run Down in Lockdown (the plan's step text had one; the approved timeline does not).
- The stake lets heroes pass through it. The rat's `aiSettings.maxRange` repeats the sum behind `CELL_RAT_BITE_AI_RANGE_PX` in `1914Ability.ts`.
- Step 16 also runs `unitDefRegistry.test.ts`.

### Step 13: The mission
Depends on: Step 3, Step 4, Step 7, Step 8, Step 10, Step 11, Step 12
Model: opus (lays out the arena, light and furniture; the player's first impression)
Files: `storylines/WorldOfDarkness/missions/028_royal_bedchamber.ts`, `storylines/WorldOfDarkness/missions/castle/castleBosses.ts`, `storylines/WorldOfDarkness/missions/castle/gaolYardLayout.ts` (new), `storylines/WorldOfDarkness/missions/castle/gaolYardDoodads.ts` (new), `storylines/WorldOfDarkness/missions/castle/gaolYard.test.ts` (new), `storylines/WorldOfDarkness/missions/castle/AGENTS.md`, `storylines/WorldOfDarkness/missions/castlePath.test.ts` or wherever `PLACEHOLDER_BOSSES` lives, `app/js/storylines/worldOfDarkness/chapter3.script.ts`

- [x] Keep the mission id `royal_bedchamber`, its rooms and its place on the map. `disabled: MISSION_MAP_DISABLED` stays (admins can still start it).
- [x] `gaolYardLayout.ts`: the yard is 20 × 20 tiles, columns and rows 12 to 31 of the 44 × 44 map, its middle on the corner where the four rooms meet. `terrainOverrides`: a flagstone floor (pick the terrain that looks like worn stone; a cross of older slabs and patches of dirt for life), a ring of Brick two tiles thick around it, and everything beyond sealed the way the Court Magician's circle does it (`sealedCircleTerrain`). No solid tiles inside at the start.
- [x] Directors: `closingArea` (`JAILOR_YARD_AREA_ID`, `YARD_STEPS` turned into insets, `SealedFloor`, lamps bright enough to light the whole yard at every size), `arenaFire` and `slowSection`, all from `jailorConstants.ts`.
- [x] `jailorBossSetup` in `castleBosses.ts`: the Jailor at the top of the yard (about column 22, row 16), one kill objective on him, party entering at the bottom (about column 22, row 29). Spawn preset without waves (`castle_boss_alone` or `castle_scripted`; check the opening enemies). No wall crystals.
- [x] Furniture (`gaolYardDoodads.ts`): the drain in the middle, chain rings in the floor (one on each spot where a post will rise), four rat grates at the middles of the sides, cell fronts and straw beds in the wall band, listening pipes running along the top wall to the ledger desk, old tally scratches, the shut gate at the bottom behind the party, lamps. The yard should read as a prison built inside royal rooms: one worn royal rug running under the bars. Check it at `/campaign/ideas/storybook/mission-furnishings?mission=royal_bedchamber&zoom=1&col=10&row=10&span=24` with the built-in browser tools if you have them.
- [x] Copy in `chapter3.script.ts` for `royal_bedchamber`: name "The Last Name", one plain sentence of description, the objective, and a short pre-mission story adapted from the approved scene "One line left" in `concepts/jailor.tsx`. Plain second person, short sentences, and never name an enemy type (`.cursor/skills/writing-style-enemies` and the script's own style).
- [x] Tests: the mission builds; the yard is 20 × 20 open tiles, sealed outside; the party, the Jailor and the grates stand on open floor inside; the whole yard is lit at the start and after the last closing step.

Verify: `storylines/WorldOfDarkness/missions/castle/gaolYard.test.ts`, `storylines/WorldOfDarkness/missions/castle/castleMission.test.ts`, the test holding `PLACEHOLDER_BOSSES`

**Report:**
- Done; the orchestrator looked at it and ran `missions/castle` and `castlePath.test.ts`: 104 tests pass.
- The yard: 20 x 20 tiles in the middle of the four royal rooms, brick wall, cells and desk behind `SealedFloor`. Directors `closingArea`, `arenaFire`, `slowSection`. Entry at the bottom, the Jailor alone at the top.
- The middle is earth, because `Gravel` (the only stone floor) slows heroes to 85% and made the bell's walk too long.
- 12 rat grates (three yard sizes on four sides) instead of 4.
- Orchestrator: he now stalks 2.5 s before his first attack (Iron Slam used to land 1.3 s in); the bell counts slow ground when it picks a third.

### Step 14: Storybook: the fight's effects
Depends on: Step 8, Step 9, Step 10, Step 11
Model: sonnet
Files: `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/jailorEffectsStory.tsx` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`

- [x] An entry `jailor-effects` built like `effectsStory.tsx` (it already renders effect defs on the effect stage): every effect of `jailorEffects.ts` on a loop, the four chain attack shapes and the bell as telegraph → strike, and the rat's bite beside a rat drawn at true size with a 24 px ruler. Controls as URL parameters (`effect`, `zoom`).
- [x] Mention it in the Storybook guide.

Verify: `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.test.tsx`

**Report:**
- Done and looked at by the orchestrator: `/campaign/ideas/storybook/jailor-effects`, controls `effect`, `zoom`, `paused`, `at`.
- The rat's bite: warning circle at most 22 px across, teeth at most 20 px, the rat is 24 px. The faint line from attacker to victim is the standard one of every melee enemy and stays.

### Step 15: Guides
Depends on: Step 13
Model: sonnet
Files: `card_defs/19_enemy_jailor/AGENTS.md` (new), `game/directors/AGENTS.md`, `abilities/AGENTS.md`, `game/units/unitAI/AGENTS.md` if it exists, `docs/ideas/plans/0009_2026-11-15_royal-quarters-boss.md`, `docs/ideas/plans/0006*`

- [x] A guide for the fight: files, the script, how the tally, the bell and the slow third talk to each other through battle variables, how to tune it (constants file first), the four decisions above.
- [x] One or two lines per new engine piece in the existing guides: strike shapes and `ShapeStrike`, chains, the three directors, attack scripts, proximity casts, `healthPerPlayer`.
- [x] Status lines in the two roadmap plans: the Jailor is the upper left wing's boss, the fight is built, the missions are next.

Verify: none (docs)

**Report:**
- Done (docs only): `card_defs/19_enemy_jailor/AGENTS.md`, "Boss building blocks" in `abilities/AGENTS.md`, three rows in `game/directors/AGENTS.md`, status lines in roadmap plans 0006 and 0009.
- Open: a one-line pointer to the fight guide from `app/js/games/minion_battles/AGENTS.md`, which holds other uncommitted work.

### Step 16: Final verification: play it end to end
Depends on: every other step
Model: opus (finds what the parts do to each other, and fixes it in the step that owns it)
Files: `card_defs/19_enemy_jailor/jailorFight.test.ts` (new), `testing/scenarios/general/jailor_*.ts` (new) with their lines in `testing/scenarios/registry.ts`, and any file of an earlier step that a failing test points to

- [x] `npm run lint:changed`, then every test file named in a `Verify:` line in one Vitest run (`npx vitest run --project unit <files>`), plus `game/contentLayering.test.ts`, `game/engineSerialization.test.ts`, `game/lockstepDeterminism.test.ts` and `game/directors/`. Fix what fails, rerunning only the files concerned.
- [x] A headless soak of the real mission in `jailorFight.test.ts`, with simple hero bots (walk out of announced shapes, attack when free) and 1, 2 and 4 heroes: the fight runs through all three phases without a stuck round, the script never stalls for more than a few seconds, no unit ends up outside the live yard or in a blocked cell, and the boss can be killed. The same seed twice gives the same fingerprint, also when one run is saved and restored in the middle. Keep the file under about a minute of run time: fast hero damage is fine.
- [x] AbilityTest scenarios, high level: "a hero on a chain stays in its circle, and breaking the stake frees them"; "a tight chain trips the charge"; "the bell spares the safe spot". Then `npm run test:sim` once.
- [x] Report what the bots found: average time per phase, damage taken by source, how often a charge was tripped. No tuning here; the orchestrator decides.

**Report:**
- Done. The fight runs end to end with 1, 2 and 4 heroes, turn based and real time; same seed, same result. All 224 scenarios passed in the full `test:sim` run; after the tuning the three Jailor scenarios were run again.
- Fixed on the way: a chained dash could end inside a post; `proximityCastHooks` read the engine too early.
- Tuned by the orchestrator after the first measurements (hits with no way out on foot: 56 -> 1; careful solo bot: 346 -> 153 damage; these bots never block or heal): slow third 0.5 -> 0.75, Iron Slam windup 1.25 -> 1.45, Dead Weight 1.4 -> 1.45, wall fire about a third cooler, circles 3 -> 2 damage, tally full at 10 instead of 5, light hits no longer freeze a hero, stake health 9/16 -> 26/42, both bell tolls pick a third every hero can walk to with 0.5 s to spare.
- The stake comes up beside the hero instead of under them (`besideHero` in `1902Ability.ts`).
- Turn based, bots: solo about 111-128 s, two heroes 72-85 s, four 54-58 s.
- Found, not fixed (shared engine, every mission): restoring a saved battle gave one damage-over-time tick too many (`game/engineSerialization.ts`; fixed right after, and the restore test now uses both kits); a dash can be shoved into a wall (rare).

## Parallel layout

| Wave | Steps | Notes |
|---|---|---|
| 1 | 1 | Contracts, by the orchestrator |
| 2a | 2, 3, 4, 5 | Independent; disjoint files |
| 2b | 6, 7, 8, 9 | Independent; start as slots come free |
| 3 | 10, 11, 12 | Abilities and units; disjoint files |
| 4 | 13, 14 | The mission, the Storybook entry |
| 5 | 15 | Guides |
| 6 | 16 | Final verification: named tests, soak of the whole fight, scenarios |

## Agent Instructions

This plan is run by `/jp-implement-plan` (`.claude/skills/jp-implement-plan/SKILL.md`). The invoking agent is the **orchestrator only**: it runs ready steps in parallel workers (at most four at once), owns this file, checks each wave and reports. Each worker does one step, edits only that step's files, does not edit this plan, spawns no agents, reports one line per item, and stops.

- **Read first:** `app/js/games/minion_battles/AGENTS.md` ("Build the engine, not the feature", "Two modes", determinism) and the `AGENTS.md` of the folder you work in. Skills in `.cursor/skills/`: `working-on-minion-battles`, `creating-an-ability`, `working-with-hitboxes`, `working-on-ai-controllers`, `game-engine`, `game-object-def-pattern`, `time-dilation`, `missions`, `map-doodads`, `modifying-spawn-definitions`, `ability-tests`, `scoped-testing`, `minion-battles-assets`, `writing-style-enemies`. Read the ones your step needs, not all.
- **Tests:** write your step's test file, but **do not run Vitest**: Step 16 runs all of them once at the end. So read the code you call instead of assuming it, and walk through your own test by hand. Test behaviour, not authored content (no story text, no exact counts of doodads). Never `npx jest`.
- **Checks:** `npx eslint <your files>`. Type-check with a private cache so workers do not slow each other: copy `tsc.buildinfo` from the scratchpad path in your prompt to `tsc.stepN.buildinfo` and run `npx tsc --noEmit --incremental --tsBuildInfoFile <that copy>`, once or twice near the end. Judge only errors in your files.
- **Other people's work:** this checkout holds uncommitted changes that are not part of this plan (`castStateRing*`, `UnitRenderer.ts`, `AGENTS.md` and `CLAUDE.md` at the top level and in `minion_battles/`, `accounts_index.json`, `realtimeCooldownRingStory.tsx`). Do not touch, revert or commit them. No `git stash`, `git checkout`, `git restore`, `git add` or commits.
- **Two modes:** turn based first; real time must behave the same. If your step would behave differently in real time, stop and report the question.
- **Style:** match the comments and naming around you. Comments say what a reader needs, in plain sentences. No sound effects. No screen shake.
- **Dev server:** the user's own runs on port 5173; do not start or stop one.
