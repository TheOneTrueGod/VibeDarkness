# Prison missions 2 and 3: "The Long Walk" and "Lights Out"

Build the second and third mission of the chapter 3 prison wing from the approved design: a lane full of arrow slits and floor plates with rats that keep coming, and a cell block where the Jailor rings a bell that puts out every lamp but two. Both end up ready for the user's playtest, on their own branch, which the orchestrator merges into `master` when everything is checked.

The approved design is the Storybook page `/campaign/ideas/storybook/chapter3-jailor-missions` (code: `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/concepts/prisonWing.tsx`, `prisonDemos.ts`, `prisonMaps.ts`). The game must not import from the Ideas folder. How mission 1 was built: `docs/plans/prison-mission-1.md`.

**This work happens in the worktree `.claude/worktrees/prison-missions-2-3` (branch `claude/prison-missions-2-3`). The user is playing in the main checkout at the same time: never read from, write to or run anything in `C:/Users/TheOn/Documents/Programming/VibeDarkness/app` or its other folders outside this worktree.**

All paths are relative to `app/js/games/minion_battles/` unless they start with `app/` or `docs/`. `W/` is `storylines/WorldOfDarkness/`, `C/` is `W/missions/castle/`.

## Context

**Standing design rules for this wing (the user's):**

- Big attacks are fair: red, telegraphed, always a way out. Light ones (1 to 3 damage) are woven in, so shields and dodges have to be chosen and no fight is "solved".
- Tuned for 1 and 2 players. Solo has to be fun. More players must still work.
- One new thing per mission. Mission 2: the floor and the walls. Mission 3: the bell.
- "The game generally has constant waves of enemies": rats every 8 s in mission 2 until the last winch is turned; in mission 3 every bell brings husks down from the northern half.
- The Jailor's charge and his trip are **not** shown in either mission. They stay a surprise for the boss fight.
- Nothing a mission does is remembered in another. Tutorials sparingly: **none** in these two.
- No sound effects, no screen shake.
- Build the engine, not the feature (`AGENTS.md`). Turn based is the primary mode. Real time runs the same clocks and numbers, except that a hazard of the map warns half as long again (`warningSeconds`, approved by the user).

## State (2026-12-26)

- **Both missions can be played from start to end** alone and in a party, in both modes, and are open on the mission map (the "coming soon" lock of the placeholders is gone).
- **Tuned with bots, once.** The user tunes the rest by hand. The final tables are under Steps 12 and 13; bot runs only when the user asks for them (skill `mission-playthroughs`, `*.playthrough.test.ts`).

## How mission 2 plays (22 x 44 cells, 58_46 below 58_45)

As built. The first design had one winch and a drain that opened every twelve seconds; the numbers are in `C/longWalkLayout.ts`.

1. In through the portcullis in the south-east, round by the south. Three slits in the east wall shoot one after another on a slow beat, in an empty lane.
2. Round the bend and north. A cell rat comes running down the lane, straight over a pale stone. A second later the arrows cross the lane and the rat is dead. Now the party knows what the stones do, and that they do it to rats as well. A crowd of rats follows over the same stone, and a husk behind them.
3. The drain room, and the first winch (8 s of standing at it): rats come out of the grates in both side walls by turns, every eight seconds until the last winch is turned, never more than eight alive for a lone hero. A plate on each side, between grate and winch.
4. The first bars go up. The second winch (9 s) is in the lowest open cell, where husks get up out of the straw. The plate at its corner shoots through the cell on both sides of the winch.
5. The next bars go up: the long lane north with two plates, two iron rings that chain the first foot that touches them (hero's or rat's), a husk, and the Iron Warden at the top. His call brings rats out of the open cells as well.
6. The winch room and the last winch (12 s), with one door that has a plate in it. Turning it opens the way out and stops the rats. The Warden can be slipped past.

## How mission 3 plays (44 x 22 cells, 59_45 beside 60_45)

As built; the numbers are in `C/lightsOutLayout.ts` and `card_defs/20_castle_traps/bellConstants.ts`.

1. The door shuts behind the party. Through the first barred window they see the Jailor walk his round in the lamplit yard, go to the bell and ring it. All lamps go out except in two cells; five seconds later the dark comes up out of the floor everywhere else (12 damage, heroes only), and the lit cells' bars shut for two seconds. Nobody else is there: a first time to understand it.
2. The south corridor: two cells with husks asleep in them (never both lit), an Iron Warden, and a bell every quarter of a minute or so. A chain never holds anybody away from every lit cell, and no chain is thrown once the bell has rung. After every bell a husk comes down from the dark northern half.
3. The Listening Room, off the corner: no bell while everybody is in there, a chair, and two echoes.
4. The winch in the keeper's office. When it turns, the Head Warden comes: a stronger Warden with a longer chain, while the bell goes on and now strikes the office too, with six seconds of warning.
5. When he is down the bell stops and the lamps flare up. The party walks back to the yard gate. The Jailor walks over and opens it himself.

## Architecture

Step 1 wrote the types, the wiring and the layouts for everything below; each header comment is the contract. If a contract is wrong or short of a field, the step that owns the file changes it and says so in its report.

| Piece | File | What it is |
|---|---|---|
| Warning time | `game/warningTime.ts` (complete) | `warningSeconds(engine, sec)`: half as long again in real time |
| Wall traps | `game/directors/wallTraps/wallTrapsDirector.ts` (types, stub tick) | arrow slits in volleys, on a beat or on a cue |
| Floor triggers | `game/directors/floorTriggers/floorTriggersDirector.ts` (types, stub tick) | plates that raise a battle variable, rings that chain |
| Packs | `game/directors/packs/packsDirector.ts` (types, stub tick) | creatures that keep coming out of the same holes |
| Shelter strike | `game/directors/shelterStrike/shelterStrikeDirector.ts` (types, stub tick) | the bell: a strike on a whole area that spares two shelters |
| Rounds | `game/directors/rounds/roundsDirector.ts` (types, stub tick) | somebody who walks a round and runs errands |
| Names and numbers of the traps | `card_defs/20_castle_traps/{trapConstants,bellConstants,trapAbilities}.ts` (complete; numbers tuned in Steps 12 and 13) | abilities 2001 Slit Arrow, 2002 Iron Ring, 2003 Lights Out; nobody casts them |
| Drawing | `game/GameRenderer/renderers/{TrapRenderer,ShelterRenderer}.ts` (stubs, wired into `GameRenderer`) | drawn from the directors' state alone |
| Tiles | `GaolLamp`, `Winch` in `storylines/specialTileDefs.ts` (placeholder looks) | lamps a mission puts out and on again; a winch turned by standing at it |
| Ambient light | `CastleMissionConfig.globalLightLevel` (complete) | mission 3 is never full dark |
| Warden constants | `card_defs/12_enemy_warden/wardenConstants.ts` | `WARDEN_NO_CHAINS_VARIABLE`, `HEAD_WARDEN_CHARACTER_ID = 'head_warden'`, ids 1206 to 1208 |
| The Jailor on his round | `JAILOR_ON_ROUNDS_CHARACTER_ID = 'jailor_on_rounds'` in `jailorConstants.ts` | not the boss: part of the map |
| Layouts | `C/longWalkLayout.ts`, `C/lightsOutLayout.ts`, `C/gaolLamps.ts` | cells, lamps, gates, traps, bell, packs; Steps 12 and 13 own them |
| Missions | `W/missions/026_west_wall_walk.ts`, `027_royal_chambers.ts` | who is there, what sets things off, objectives, the ending |
| Copy | `app/js/storylines/worldOfDarkness/chapter3.script.ts` (complete) | names, objectives, stories, `LISTENING_ROOM_ECHOES` |
| Storybook | `castle-traps`, `shelter-strike` entries (stubs, registered) | Steps 8 and 9 |

**Clocks.** World seconds (`gameTime`) for everything. Randomness only through the engine's `generateRandomInteger`. State is plain JSON with unit ids and survives `toJSON` / `fromJSON` in every phase. A battle variable's **rise** is a cue: remember the value last read (`cueSeen`), as `slowSection` does.

**Director order.** Directors tick in the order a mission lists them: floor triggers before wall traps, rounds before the bell, the bell before the packs. A cue is acted on in the same tick when the one who raises it comes first, and one tick later otherwise; both are fine, but it must be the same after a restore.

**Colours.** `JAILOR_RED` for the big thing (the bell's floor). Arrows and their lines are light attacks: steel and amber as in the Jailor's yard (`arenaDrawing.ts`), never red. Safe is amber lamplight. Chains `JAILOR_IRON`, links `JAILOR_STEEL`.

---

### Step 1: Contracts, layouts and wiring
Depends on: none
Model: opus (done by the orchestrator)
Files: the files marked "complete", "types" or "stub" above, `abilities/AbilityRegistry.ts`, `card_defs/AbilityGroupId.ts`, `game/directors/directorConfig.ts`, `game/GameRenderer/GameRenderer.ts`, `C/castleMission.ts`, `W/missions/castlePath.test.ts`, Storybook `storybookEntries.ts`

- [x] Five director contracts, registered; trap abilities; warning time; ambient light; two special tiles; renderer stubs wired; Storybook stubs
- [x] Both layouts, checked against the rooms: lamps and slits in walls, plates, holes and enemies on open floor, gates in doorways; mission copy; `castlePath.test.ts` describes the finished missions

### Step 2: Arrow slits, plates and rings
Depends on: Step 1
Model: opus (hits, chains and serialization in the simulation)
Files: `game/directors/wallTraps/{wallTrapsDirector.ts,wallTrapsDirector.test.ts (new)}`, `game/directors/floorTriggers/{floorTriggersDirector.ts,floorTriggersDirector.test.ts (new)}`, `game/hitRule.ts`, `game/projectiles/Projectile.ts`, the projectile manager if a hit is resolved there, a new test beside `hitRule.ts`

- [x] **Who an arrow hits.** New `HitRule` `{ kind: 'anyone' }` (see `game/hitRule.ts`: `canHit`, `cloneHitRule`, `parseHitRuleFromJSON`) for things nobody aimed: every unit that can be hit at all, whichever team, friend or foe. Everything that switches on the rule must know it, and the rest of the game must behave as before. New option on `Projectile`: `creatureDamage`, dealt instead of `damage` to units no player controls; serialized. Such an arrow has no owner in the battle: no caster gets credit, resources, hitstop or a retaliation (see how the Jailor's yard arrows do it in `game/directors/arenaFire/arenaFireDirector.ts` `fireArrow`; here there is no source unit at all, so check every place that reads it, the battle log and the AI's "who hurt me" included). A sleeping or guarding enemy that is hit by one is hurt, as by anything.
- [x] **Wall traps** as the header says. The mouth of a slit is the middle of the edge of its wall cell on the side it faces; the announced `length` is to the first terrain that blocks projectiles or `reachTiles`, whichever is nearer. Use `IRON_BOLT_PROJECTILE_TYPE` and the `stopsAtWalls` modifier like the yard's arrows. Shots leave `shots` in the tick they fire. A beat never drifts and never bunches up after a Time Stop.
- [x] **Floor triggers** as the header says. A ring raises its stake with `engine.spawnUnit` exactly as the shared shackle does (`card_defs/gaolerAttacks/`), on an open cell beside the ring, on the enemy team, and chains the unit with `chainUnit`. A rat on a ring is chained too (the stake then holds it; heroes may hit the stake or the rat). When the chain is gone, whatever the reason, the stake goes as it does after a shackle, and `readyAt` is set. A unit that is already on a chain is not chained again and does not spend the ring.
- [x] Tests: beat timing and offsets, cue, stagger, an arrow stops at a wall and flies through a sealed gate, hits hero and creature with their own damage, is blocked by a shield; longer warning in real time; plate pressed by hero and by enemy, not by somebody dodging through, resets; ring chains hero and rat, one at a time, ready again after; start and stop variables; checkpoints with announced shots, a pressed plate and a live chain play on the same.

Verify: both new director tests, the new hit rule test, existing `game/projectiles/*.test.ts` and `game/directors/arenaFire/*.test.ts`

**Report.** Built; tests written, not run yet. `HitRule` `anyone`; `Projectile.creatureDamage`; a projectile nobody shot carries `NOBODY_UNIT_ID` and its hits name no source unit. State fields added: `WallTrapShot.volleyId`, `WallTrapsState.waiting` (staggered slits), `FloorTriggersState.started`, `SpentTrigger.stakeUnitId`. A cue is dropped while its volley is under way. Announced arrows still fly after the stop, and a live chain holds its full time.

For Steps 12 and 13: units tagged `CcImmune` are not chained by a ring; the Wardens are not tagged, so a ring chains them too. Arrows are spent on stakes and other structures as well. An arrow does not end a hero's far wait early (that rule asks for an enemy unit). By the orchestrator: the stake both the shackle and the ring raise is one helper, `game/chains/chainStake.ts`.

### Step 3: Packs
Depends on: Step 1
Model: sonnet
Files: `game/directors/packs/{packsDirector.ts,packsDirector.test.ts (new)}`

- [x] **The director** as the header says, with `spawnScaledEnemy`, `countForParty` and `isStillInPlay` (`game/units/spawning/spawnScaledEnemy.ts`), modelled on `respawner` and `cellRelease`. Spread a pack over open cells around its hole with the existing spawn placement; tiny units may share a cell. Rats come out with their usual rise if they have one (`burstRise`); do not add another.
- [x] A clock keeps its beat when a pack is skipped or cut. Several cues in the time of one warning each bring a pack. `alive` only holds living units, and a unit that is dead, gone or no longer an enemy leaves it.
- [x] Tests: sizes and limits by party size; clock with first delay; cue; warning, with the holes fixed when it begins; `all`, `inTurn`, `farthest` (none of the heroes alive: any hole); stop while a pack stirs; a checkpoint in every state.

Verify: `packsDirector.test.ts`

**Report.** Built as described; tests written, not run yet. `PacksState.due` holds cued packs whose holes are not stirring yet. A delay shorter than `warnSeconds` is stretched to it. Packs warn equally long in both modes (they are enemies on their way, not a hazard). They come out on open tiles within two of their hole, so a hole must not lie beside a wall one tile thick (checked: none of the two missions' does).

### Step 4: The bell
Depends on: Step 1
Model: opus (fairness rules over paths, chains and gates; serialization)
Files: `game/directors/shelterStrike/{shelterStrikeDirector.ts,shelterStrikeDirector.test.ts (new)}`, and one new helper file beside it if the choice of shelters is worth its own

- [x] **The phases** as the header says. The Jailor's own bell already answers the hard questions, read it first: `card_defs/19_enemy_jailor/bell.ts` (`longestWalkSec`, which third all heroes can reach on their chains) and `bigAttack.ts` (what a big attack does on a hit: dodge and block rules, injuries). Share code with it by moving a helper to a neutral place only if the Jailor's behaviour stays exactly the same; otherwise call what is exported.
- [x] **Which shelters.** Walk time by path from where each hero stands (sealed cells and shut gates block it; their real speed; slows count), at most the warning minus a second of margin. A hero on a chain can only go where the chain reaches, along the path. `firstSafe` wins over the rule, except that a hand-picked pair no hero can reach is replaced by the rule. If nothing fits everybody, take the pair that keeps the longest walk shortest, and never stall longer than `maxWaitSec`. The same battle gives the same choice on every client.
- [x] **Lamps and gates.** Lamps are special tiles: put out with `extinguishTile`, lit again with `wakeSpecialTile` (`game/specialTiles/wakeSpecialTile.ts`), found by `groupId`. Lamps that were out before stay out. The safe shelters' gate variables go to 0 on the strike and back to 1 `lockSec` later; the gate director itself waits for bodies in the doorway, so somebody standing in it is not shut in, but is not safe either.
- [x] **The strike** hits heroes (and their companions) only: it is an enemy's attack with the ordinary hostile rule, so husks, asleep or not, are never touched. No source unit is needed; it may name the unit of `clockOverCharacterId` as its source if that is simpler for the log.
- [x] `runningVariable` and `landedVariable` as in the config; `stopWhenVariable` in any phase cleans everything up, once.
- [x] Tests: hits outside, spares inside, doorway not safe, outside the area nobody hit; always a shelter within reach from many random places, also on a chain; waiting while everybody is in a quiet area, during a listed cast, not longer than `maxWaitSec`; lamps and gates before, during, after; a husk in a safe cell untouched; stop in every phase; longer warning in real time; a checkpoint in every phase plays on the same.

Verify: `shelterStrikeDirector.test.ts`, `card_defs/19_enemy_jailor/yardAbilities.test.ts`

**Report.** Built; tests written, not run yet. The choice is in `shelterChoice.ts`: a search by cells from every hero (shut gates, slows, slow ground, the chain's reach along the path), no randomness. The state remembers which lamps it put out (`lampsOut`). A hit goes through `tryDamageOrBlock`; its source is the living unit of `clockOverCharacterId`, so a block has to face him. A hand-picked pair is also replaced when a hero's chain keeps them from it. Heroes outside the struck area do not count for the choice. Exports for later steps: `safeShelters(state)`, `isStruckAt(state, point)`; the strike's moment is `since` of the `locked` phase; `waiting` has no clock to draw.

For Step 13: a cell counts as in reach of a chain only if the chain gets to the middle of one of its floor cells, so from the middle of the south corridor the bell waits until the chain is off. The Head Warden's cast and his 8 s hold can outlast `maxWaitSec` (8). `runningVariable` is 0 while the bell waits, so the Jailor may walk away from his bell before the warning starts.

### Step 5: Somebody on his round
Depends on: Step 1
Model: sonnet
Files: `game/directors/rounds/{roundsDirector.ts,roundsDirector.test.ts (new)}`

- [x] **The director** as the header says. It walks the unit itself at the unit's own speed on world time, straight from cell to cell where the way is open (his yard is one open room) and by path otherwise, and turns him the way he goes. Use the engine's own way of moving a unit so that his legs, his facing and his position on the grid are right in turn based and real time (see how `sentryPatrol`, `moveToPoint` and `unit.walkIntent` work, and what `boundFixture` does to a turn); do not write positions behind the engine's back if a mover for scripted walks already exists.
- [x] A turn never waits for him, a pause or Time Stop holds him, and he is never aimed at (his unit def is `intangible`, Step 6). In tests use any unit def with the `boundFixture` tree.
- [x] Two errands due at once: the first in the list goes first, the other is not lost. An errand with `stopWhenVariable` set while he is on his way to it is dropped and he turns back.
- [x] Tests: the round closes; clock and variable errands; raise once per errand; `prepareSec`, `staySec`, `stayWhileVariable`; start and stop variables; no unit, dead unit; a checkpoint in every phase.

Verify: `roundsDirector.test.ts`

**Report.** Built as described; tests written, not run yet. He walks with `Unit.setWalkGoal`, so legs, facing and grid position are the engine's. A clock errand counts its `everySeconds` from the end of the last time (after `staySec` and `stayWhileVariable`): from bell to bell it is that plus the walk, `prepareSec` and the stay. A rise from before `startVariable` does not count. `stopWhenVariable` holds for good once seen; an errand that has already raised is finished. For Step 13: `at` and `path` have to be open floor he can reach, else he never arrives, so the ending needs a way out of its own.

### Step 6: The Head Warden, and the Jailor behind bars
Depends on: Step 1
Model: opus (a change to the shared boss script and a new enemy with its art)
Files: `card_defs/12_enemy_warden/**`, `card_defs/19_enemy_jailor/jailorConstants.ts` (only if needed), `game/units/unitAI/scriptedBoss/{attackScript,context,scriptedBoss_run}.ts`, `game/units/unitAI/scriptedBoss/scriptedBoss.unless.test.ts` (new), `constants/enemyConstants.ts`, `game/units/unit_defs/unitDef.ts`, `assets/characters/head_warden.svg` (new), the file that lists unit art (`unitSprites.ts`), `ui/components/timelineUnitName.test.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/jailorEffectsStory.tsx`

- [x] **Attack script:** cast steps take `unlessVariable?: string`: the step is passed over while that battle variable is 1 or more (like `onlyIf` when it does not hold; look at what a script does when no step of its loop can be played, it must not spin). `WARDEN_ATTACK_SCRIPT`'s shackle gets `unlessVariable: WARDEN_NO_CHAINS_VARIABLE`. Nothing changes for him or for the Jailor while the variable is not set.
- [x] **Head Warden** (`head_warden`, ids `HEAD_WARDEN_*_ID`), made from the same factories in `card_defs/gaolerAttacks/` with his own table of numbers in `wardenConstants.ts` (start: 20 health + 190 per hero, speed 50, big attacks 7 damage, chain of 4 tiles that holds 8 s, stake 20 health alone and 32 with friends, slam radius 64, warnings no shorter than the Iron Warden's). His script: shackle, strip, slam, walk, **strip**, slam, walk, never more than one chain. He wakes at once wherever he stands (`guard` left out). He shares the Iron Warden's flick and call. **Not** his: the charge, the trip, or anything else of the Jailor's that mission 3 would give away. If the abilities need a second copy of a small file per attack, share what the Iron Warden's have rather than copying it.
- [x] **His def and art:** like `iron_warden` in `unitDef.ts` (call at half health, close swing), bestiary text, `ENEMY_HEAD_WARDEN` in `enemyConstants.ts`, a health bar like the Iron Warden's, no boss HUD. Token `head_warden.svg`: the same man in the same 512 px style, unmistakably the one above him: a big ring of keys, a crest or a second slit row on the helmet, a longer loop of chain. Nothing violet. Look at `iron_warden.svg` and `jailor.svg` first.
- [x] **`jailor_on_rounds`:** the Jailor's own art and name, `intangible: true` (nothing aims at him, hits him, bumps him or counts him as an enemy to beat), `boundFixture` tree, no abilities, a calm walking speed (about 60), no health bar, not in the bestiary as another enemy. Check what lists "all enemies left" (victory, music, end of battle, timeline) and that he appears in none of them; that a turn never waits for him; and `ENEMY_JAILOR_ON_ROUNDS` for `placedEnemies`.
- [x] Extend the Jailor effects Storybook entry with the Head Warden's slam, strip and shackle beside the Iron Warden's, if its structure makes that a few lines.
- [x] Tests: `card_defs/12_enemy_warden/headWarden.test.ts` (new): one hero chained for 8 s, never two chains, the order of his attacks with one and two heroes, no charge; `scriptedBoss.unless.test.ts`: step passed over while the variable is set, played again after, no spinning, unchanged without it. `jailor_on_rounds` cannot be targeted, hit or bumped.

Verify: the two new tests, `card_defs/12_enemy_warden/ironWarden.test.ts`, `game/units/unitAI/scriptedBoss/*.test.ts`, `ui/components/timelineUnitName.test.ts`, `card_defs/windupMigration.enemies.test.ts`

**Report.** Built; tests written, not run yet. Cast steps take `unlessVariable` (checked until the cast has started; a loop passed over as a whole ends the turn walking), `stalk` steps take `untilSeenPx`, which the Head Warden's opener uses so that he does not strike through the office wall on his way. Both Wardens come from `wardenDef()` in `unitDef.ts` and `card_defs/12_enemy_warden/wardenAttacks.ts`; the head man's numbers are at the end of `wardenConstants.ts`. His second strip lands about 0.3 s before the chain lets go: `headWarden.test.ts` checks it, so mind it when tuning. His slam goes through walls, like the Iron Warden's. The Storybook's Jailor effects entry shows both Wardens' attacks.

By the orchestrator: `AIContext.battleVariables` (`game/units/unitAI/types.ts`, `game/GameEngine.ts`); `isEliminationTarget` no longer counts intangible characters; hover hints for the lamp and the winch (`storylines/specialTileHints.ts`).

### Step 7: Lamps and winches
Depends on: Step 1
Model: sonnet
Files: `storylines/specialTileDefs.ts`, `game/specialTiles/specialTileLook.ts`, any drawing helper of special tiles that needs it, new art files beside the existing special tile art, `game/specialTiles/gaolLampAndWinch.test.ts` (new)

- [x] **`GaolLamp`:** its own look instead of the crystal's: an iron wall lamp with a warm flame, seen from above on a wall cell, in the style of `YardLamp` (`game/doodads/gaolFurnishingsSvg.ts`). Lit and out look clearly different (out: cold iron, a thread of smoke at most; not hidden). No violet, no crystal. Its light goes out and comes back with the existing helpers `extinguishTile` / `wakeSpecialTile`; make sure that a lamp placed without `dormant` starts lit, that putting it out removes its light at once, that waking it gives it back, and that this survives a checkpoint. If a lamp needs a short fade the lighting already has, use it; do not build one.
- [x] **`Winch`:** draws the whole winch, 3 x 3 cells around its own (`PortcullisWinch` art, so no doodad goes there). Standing at it turns it (`WINCH_ACTIVATION`: 3 s within a tile, draining slowly), shown by the usual progress ring in iron and amber; once turned it stays turned and looks it (spokes at another angle, chain wound). No light, no crystal colours, no "awakened crystal" text or effect that would read wrong. Heroes can stand on and walk over it. Its def may need a drawn size: extend the look, not a special case by id.
- [x] Tests: lamp out and on again with its light; the winch turns with a hero beside it, slips back when alone, turns once, `specialTilesActiveAtLeast` sees it; a checkpoint halfway.

Verify: `gaolLampAndWinch.test.ts`, existing `game/specialTiles/*.test.ts` and `storylines/*specialTile*.test.ts`

**Report.** Built; tests written, not run yet. New `SPECIAL_TILE_SPRITES` registry in `specialTileLook.ts` (drawn size, layers, spin, ring), art in `game/specialTiles/gaolTileArt.ts`, drawn by `SpecialTileRenderer.ts` with textures loaded by `AssetRegistry.ts` (both files not on the step's list; no clash). The winch is a 3 x 3 capstan whose spokes turn with the progress and slip back with it; its chain leaves on the **east** side. It is drawn under units, so it is not `visibleInDarkness`, but it is not hidden in fog either.

### Step 8: What the traps look like
Depends on: Step 2, Step 3
Model: sonnet
Files: `game/GameRenderer/renderers/TrapRenderer.ts`, `game/GameRenderer/renderers/trapDrawing.ts` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/castleTrapsStory.tsx`

- [x] `trapDrawing.ts`: pure drawing from plain values, used by the renderer and the Storybook. Reuse `drawArrowLine` and `drawHotSlit` of `arenaDrawing.ts`, so an arrow of the lane reads like an arrow of the yard.
  - **Slit:** a dark slot in its wall cell, always there, so a wall full of them can be read before anything happens. Announced: it glows and its line runs over the floor to where the arrow ends, with a clock (the line fills or closes towards `firesAt`).
  - **Plate:** a pale scrubbed stone, one cell, a little raised, quiet but clearly unlike the floor around it. Pressed: sunk and dark until it is ready again, rising in the last moments.
  - **Ring:** an iron ring lying flat with a few links. Spent: the ring stands up; nothing while its chain is out.
  - **A stirring hole** (packs director `stirring`): pairs of small eyes blinking in the dark and a rattling of dust, growing towards `at`. For holes in the middle of a corridor the same.
- [x] `TrapRenderer.ts`: still parts (slits, plates, rings) drawn once and redrawn only when their state changes; the announced ones per frame. Floor parts under units and doodads that lie flat, lines at the height of other warnings (see the z-order constants in `ArenaRenderer`). Warnings must follow the same light rule as every other floor warning (nothing drawn in the dark), and the traps on the floor must look right in the mission's light.
- [x] Storybook entry `castle-traps` with the real drawing code: every state side by side, a loop that plays a whole volley, plate and ring, and controls for the look and the moment (all as URL parameters).

Verify: ESLint and `tsc`; the orchestrator looks at it in the browser

**Report.** Built and looked at in the Storybook (`castle-traps`, all views) by the worker and the orchestrator. Announced arrows are amber lines with a clock that reaches the far end as the arrow leaves; a ring whose chain is out is not drawn. Warnings show only on lit floor. Not yet seen in a live battle: check after Step 12.

Pixi: `app.destroy(true)` also releases Pixi's shared pools and can blacken the next canvas on the page; use `app.destroy({ removeView: true }, { children: true })`. Done in all Storybook entries. A Vite server started in a worktree does not watch its files: restart it to see an edit.

### Step 9: What the bell looks like
Depends on: Step 4
Model: sonnet
Files: `game/GameRenderer/renderers/ShelterRenderer.ts`, `game/GameRenderer/renderers/shelterDrawing.ts` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/shelterStrikeStory.tsx`

- [x] `shelterDrawing.ts`: pure drawing from plain values. In the warning the struck floor is marked in red, as every big attack is (hatching or a rising edge that thickens towards the strike, `JAILOR_RED`, over a floor that has gone dark), without hiding units, husks or other warnings. The two safe cells stand out at once, also at the edge of the view: warm amber light on their floor and spilling through the doorway. A clock over each safe doorway and, if `clockOverCharacterId` is there, over his head: a ring that closes, no numbers.
  - **The strike:** the dark comes up out of the floor like black water for a moment and sinks back (no violet, no shake). The locked cells keep their light while the bars are shut.
  - Somebody off screen must be able to tell where to go: if the engine has off-screen markers for objectives, reuse their drawing for the nearest safe doorway; if that is not a small thing, leave it out and say so.
- [x] `ShelterRenderer.ts`: from the director's state alone, so a restored battle shows the same; static shapes are built once per strike, not per frame; same z-order family as other warnings, the rising dark over the floor and under units' health bars. Warnings are only drawn where there is light in this game: the mission keeps an ambient light of 3 for that reason; check that the red reads at that level and say so if it does not.
- [x] Storybook entry `shelter-strike` with the real drawing code: a small block of cells, a control for the moment (idle, warning at 0 to 100 percent, the strike, locked), one for which cells are safe, and a loop.

Verify: ESLint and `tsc`; the orchestrator looks at it in the browser

**Report.** Built and looked at in the Storybook (`shelter-strike`, both views) by the worker and the orchestrator. No marker for a safe cell that is off screen: the game's only one is a React overlay bound to objectives. Not yet seen in a live battle: check after Step 13.

### Step 10: Furnishing both missions
Depends on: Step 1
Model: sonnet
Files: `C/longWalkDoodads.ts` (new), `C/lightsOutDoodads.ts` (new), `game/doodads/doodadDefs.ts`, `game/doodads/gaolFurnishingsSvg.ts`

- [x] Read the `map-doodads` skill, `C/intakeDoodads.ts` and `C/gaolYardDoodads.ts` (the same prison). Export `longWalkDoodads()` and `lightsOutDoodads()`. Print both maps first (rooms `W/MapSegments/castle/{58_45,58_46,59_45,60_45}_*.ts`, cells in the two layout files).
  - **The Long Walk:** a guard's bench and wall hooks by the portcullis; the two drain grates in the drain room's side walls (`RatGrate`, at the holes `LONG_WALK_DRAINS`) and the drain channel between them; the open cells beside the lane with straw, shackles and scratches; the worn track of feet up the middle of the lane that goes **round** every plate; the winch room: chain running from the winch to the exit door (`WinchChain`), tools, a keeper's stool. The winch itself is drawn by its special tile: nothing on its 3 x 3 cells.
  - **Lights Out:** nine cells (`GAOL_BLOCK_CELLS`), each with one or two beds, straw, and something that tells one from the next (a child's drawing, tally scratches, a cook's apron on a hook, an empty name plate); the runner of royal carpet that goes straight through the bars in the corridor; the Listening Room: a brass pipe from every cell along its walls (`ListeningPipe`) that all end at one big chair (new piece) at `LISTENING_CHAIR_CELL`; the office: a desk with the ledger, a rack of keys, the winch's chain (the winch itself is a special tile); the yard behind the bars: **the bell**, a heavy bronze bell on an iron frame (new piece, 2 x 2, upper left at `YARD_BELL_CELL`), and what the fight's yard has where it can be seen (`gaolYardDoodads.ts`). The yard must look like the yard of the boss fight, not more cheerful.
- [x] Solid-looking pieces stand on wall cells; on open floor only flat ones, because units walk over them (nobody but the Jailor gets into the yard, so the bell may stand; the chair may too, if it stands clear of the way). Gates, slits, plates, rings and lamps are **not** doodads. Nothing in a gate's cells, nothing that looks like a plate or a ring, nothing amber that could be taken for a lit cell. The lamps are special tiles on the wall cells listed in the layouts: keep those cells free.
- [x] New pieces only where the existing gaol, study, hall and chapel art has nothing fitting. Muted stone and iron, no violet.

Verify: ESLint, `tsc`; `game/doodads/*.test.ts` in the final step; the orchestrator looks at it in the browser

**Report.** Both missions furnished; looked at by the orchestrator as rendered floor plans. New art in `gaolFurnishingsSvg.ts` (the yard's bell, the listening chair and its pipe bends, the footprints, small things for the cells). The three rat grates in the yard are the boss fight's own (`GAOL_YARD_GRATES`). The boss yard's chain rings are left out, so that nothing looks like a ring trap. By the orchestrator: the winch's wound chain runs out at the same height as the slack one, so it meets the run on the floor.

### Step 11: One harness for the prison missions
Depends on: Step 2, Step 3, Step 4, Step 5, Step 6
Model: opus (bots have to understand every new threat)
Files: `C/prisonMissionHarness.ts` (new, test only), `C/intakeMissionHarness.ts`, `C/intakeMission.test.ts` (imports only)

- [x] Take what is not about The Intake out of `intakeMissionHarness.ts` (starting a mission the way the live game does, saving and restoring, the bots' view of threats, the report) into `prisonMissionHarness.ts`; the intake keeps its own part on top and its test stays green.
- [x] The bots' view gets the new threats, from the directors' state and in the same form as the ones there: announced arrows (a line with the time it fires), plates and rings (floor a careful hero walks around when there is a way), the bell (everything outside the safe cells is dangerous at `until`; a careful hero goes to the nearest safe cell by path and stays until the gates open), the Head Warden's attacks.
- [x] Goals for the bots: a route of points and conditions ("go there", "stand at the winch until it is turned", "fight what is in the way", "leave"), so a mission is a short list. Careful and greedy heroes as before (a greedy one fights on until the last second); a "runner" who hardly fights.
- [x] The report adds: arrows, plates, rings and bells (hit, avoided, how far the nearest safe cell was), packs and how many were alive at most, time per part of the mission, longest quiet stretch, and any tile a hero stood on that was dark.
- [x] One quick check in `intakeMission.test.ts` style that the harness itself runs both new layouts is **not** needed; Steps 12 and 13 do that.

Verify: `intakeMission.test.ts` (this step may run it once)

**Report.** Built; `intakeMission.test.ts` passes (9) and takes 24 s instead of 67. How to start a mission, write a route and read a report is in the header of `prisonMissionHarness.ts`. Both layouts were played from entry to exit as trial missions; ten restores of each kind (a warning, a lock, arrows in the air, fixed times, both modes) went on the same.

First numbers, with trial triggers. The Long Walk: a lone careful hero 58 s in turns, 90 s in real time; the runner about 32 s; an arrow announced while a hero is mid-order can come too late to answer; plate `run_1` can hardly be stepped off in time; the default block of the party puts the second and fourth hero into the shut portcullis (use `partySpawnOffsets`). Lights Out: 225 to 390 s; real time much harsher than turns; quiet for 14 to 20 s on the way to the Listening Room. Word: Command puts its nest into the shut entry gate in both.

### Step 12: The Long Walk, put together
Depends on: Step 2, Step 3, Step 6, Step 7, Step 10, Step 11
Model: opus (pacing and tuning by judgement, over a headless playthrough)
Files: `W/missions/026_west_wall_walk.ts`, `C/longWalkLayout.ts`, `C/longWalkMission.test.ts` (new), `card_defs/20_castle_traps/trapConstants.ts`

- [x] **Mission file** in the manner of `025_barracks_wing.ts`: `castle_scripted`, no wall crystals, `LONG_WALK_LAMPS` and `LONG_WALK_WINCH` as special tiles, `longWalkDoodads()`, `longWalkDirectors()`, one Iron Warden at `LONG_WALK_WARDEN_CELL`. Objectives: turn the winch (`ActivateSpecialTiles` kind of objective if there is one, marker at the winch), then the exit (`exitAfterObjective`). Header comment as in mission 1.
- [x] **Triggers:** the rat that shows the plate (when a hero enters `LONG_WALK_RAT_CUE_AREA`: a cell rat at `from` that runs straight to `to` whoever is there; on `sentryPatrol` with exact waypoints or whatever does it, it must step on the plate and die on its own arrows every time); the drain (`LONG_WALK_DRAIN_ROOM` entered: `LONG_WALK_DRAIN_OPEN`); the winch turned (`LONG_WALK_WINCH_TURNED`).
- [x] **Light:** every tile the party can stand on is at least dimly lit (`DarknessLevel.MEDIUM_LIGHT_MIN` where anything is announced); check with the engine's light grid, light does not pass walls.
- [x] **Tune** with the harness; 1 and 2 heroes, careful, greedy and the runner, turn based and real time, a few seeds, one run with 4. Goals: a lone careful chapter 3 hero wins and has been hurt; a greedy one is in real danger; about 2.5 to 5 minutes of world time; the runner who slips past the Warden can win, but only just; plates kill rats when a hero uses them on purpose (say how many); never a stretch over about 12 s with nothing to do once the drain is open; every arrow can be walked out of. Move, add or drop plates, rings and slits freely.
- [x] **Test file** (under a minute in all): winnable with 1 and 2 heroes in both modes; the first rat dies on the plate; the drain opens and shuts; the exit cannot complete before the winch; no dark tile on the way; a checkpoint in the middle of the long lane plays on the same.

Verify: `longWalkMission.test.ts`

**Report.** Playable from the portcullis to the cell block with one, two and four heroes in both modes.

- **As built, not as first planned:** three winches instead of one, each its own objective that opens the next bars: drain room (8 s), lowest open cell (9 s), winch room at the top (12 s). The drain never shuts before the last one is turned. A husk comes behind the first crowd, husks get up in the cells, and the Iron Warden's call brings rats out of the open cells as well.
- **Never more than 8 rats alive** alone, 10 for two, 12 for more, both sources together. Packs of 3 / 4 / 5 / 5 every 8 s from the drain, 3 / 4 / 4 / 4 from the cells after his call. A plate is ready again after 4 s, so that it cannot go off before its own arrows have landed.
- **The plate at the last winch** shoots across the lane outside as well, where the rats come up. Plates in the long lane are worth stepping on (about one rat a volley, and the Warden loses health to them); the ones in the drain room are there for the rats.
- **Final table** (seeds 11 and 12, not used for tuning; health lost, lowest to highest hero). The bots cannot die, block or heal, so this is an upper bound.

  | Heroes | Style | Turns | Real time |
  |---|---|---|---|
  | 1, sword | careful | 30 to 77%, 178 s | 45 to 46%, 171 s |
  | 1, sword | greedy | 40 to 67%, 136 s | 71 to 89%, 165 s |
  | 1, rocks | careful | 16 to 21%, 103 s | 43 to 74%, 138 s |
  | 1, rocks | greedy | 60 to 79%, 107 s | 66 to 84%, 129 s |
  | 1, either | runner | 26 to 81%, 88 to 103 s | 69 to 103%, 88 to 93 s |
  | 2 | careful | 27 to 33%, 132 s | 19 to 45%, 138 s |
  | 2 | greedy | 38 to 74%, 113 s | 44 to 80%, 168 s |
  | 4 | careful | 14 to 66%, 142 s | 14 to 61%, 183 s |
  | 4 | greedy | 41 to 83%, 133 s | 40 to 109%, 156 s |

- **For tuning by hand:** a lone hero's runs differ a lot, mostly from rat bites while the Warden fight drags on; with four the husks' gas hurts most, so their number is the first thing to look at.

### Step 13: Lights Out, put together
Depends on: Step 3, Step 4, Step 5, Step 6, Step 7, Step 10, Step 11
Model: opus (pacing and tuning by judgement, over a headless playthrough)
Files: `W/missions/027_royal_chambers.ts`, `C/lightsOutLayout.ts`, `C/lightsOutMission.test.ts` (new), `card_defs/20_castle_traps/bellConstants.ts`, `card_defs/12_enemy_warden/wardenConstants.ts` (the Head Warden's numbers only)

- [x] **Mission file:** `castle_scripted`, `globalLightLevel: LIGHTS_OUT_AMBIENT_LIGHT`, `terrainOverrides: lightsOutTerrain()`, no wall crystals, lamps, winch, `lightsOutDoodads()`, `lightsOutDirectors()`, `LIGHTS_OUT_INITIAL_VARIABLES`. Placed: the Jailor on his round (`JAILOR_START_CELL`), one Iron Warden, two husks asleep in each of `SLEEPING_HUSK_CELLS` (the `sentryPatrol` set-up of mission 1's bunkhouse with next to no round; they wake when touched or hurt). Objectives one after another: turn the winch, defeat the Head Warden (marker on him), then the exit at the yard gate (`59_45_yard_gate`, `exitAfterObjective`).
- [x] **Triggers:** the bell starts when a hero is in `LIGHTS_OUT_FIRST_WINDOW_AREA`, and nobody can get past that without starting it; husks from `LIGHTS_OUT_SOUTH_CORRIDOR` on; the two `LISTENING_ROOM_ECHOES` at the chair, the second when the first is over (a scene stops time; it must not start while something is about to hit somebody); the winch: `LIGHTS_OUT_WINCH_TURNED` and the Head Warden at `HEAD_WARDEN_CELL`, who comes for them at once; his death: `LIGHTS_OUT_OVER`.
- [x] **The ending:** when the exit objective is complete the heroes stop (`UnitTag.Cutscene`), `LIGHTS_OUT_AT_GATE` is set, the Jailor comes to the gate and opens it, and the mission is won about 1.5 s after it is open (`victoryAlsoRequires`). Husks that are still alive must not spoil it: they stop or fall. Nothing here can hang: if he is not there, the mission is still won.
- [x] **Fair bell:** from anywhere in the corridor a hero can get to a safe cell in the warning time, also round the Warden, also past a husk in the doorway, also on a chain. If a cell with sleeping husks is one of the two, the other is empty.
- [x] **Tune** with the harness as in Step 12. Goals: a careful lone hero is hit by the bell once or not at all and is hurt by the rest; a greedy one is hit and in real danger; 3 to 6 minutes of world time; a bell about every 15 to 20 s (from one strike to the next), never two at once; the Head Warden clearly harder than the Iron Warden and beatable alone while the bell goes on; the Listening Room and the office are a moment of quiet, not a place to win the fight from.
- [x] **Test file** (under a minute in all): winnable with 1 and 2 heroes in both modes; the first bell with nobody else awake; no bell while everybody is in the Listening Room; the Head Warden comes with the winch; the ending plays through and the gate opens; a checkpoint during a warning and during a lock plays on the same.

Verify: `lightsOutMission.test.ts`

**Report.** Playable from the door to the opened yard gate, alone and by two, in both modes.

- **As built:** the Jailor walks to his bell and rings when somebody reaches the first window; every lamp but two cells goes out and any hero outside them is struck for 12. Husks follow each dark. The Iron Warden guards the south corridor. The bell waits while everybody is in the Listening Room, or in the office before the winch. The winch brings the Head Warden, and from then on the bell strikes the office too, with 6 s of warning instead of 5. When he falls the bell stops, and the Jailor opens the yard gate.
- **The bell hits heroes only:** lanternite nests, pets, illusions and companions lose nothing. The two cells with sleepers are never the lit pair (`neverTogether`, a general option of the shelter strike).
- **Head Warden:** 40 health + 85 per hero (125 alone, where the Iron Warden has 90).
- **Few husks for any party:** never more than two at once out of the corridor, one with a Warden's call. More of them followed a party into the light and cost it far more than the bell did.
- **Doorways:** the bell never lights a cell with an enemy in its doorway, unless the hero is inside already; if there is no other in reach it waits, 10 s at most.
- **Checked:** both scenes at the chair play; the last light leaves no husk; the gate opens by itself 14 s after they reach it when the Jailor does not come. A Warden who steps into a doorway after the bell has rung can cost somebody the 12 damage: 7 times in about 70 when it was set up on purpose.
- **Final table** (seeds 11 to 14, not used for tuning; average health lost). The bots cannot die, block or heal, so this is an upper bound.

  | Heroes | Style | Turns | Struck by the bell | Real time | Struck by the bell |
  |---|---|---|---|---|---|
  | 1 | careful | 24%, 162 s | 0 of 17 | 29%, 208 s | 0 of 20 |
  | 1 | greedy | 63%, 134 s | 0 of 15 | 21%, 145 s | 0 of 14 |
  | 2 | careful | 29%, 184 s | 0 of 42 | 39%, 276 s | 0 of 54 |
  | 2 | greedy | 96%, 194 s | 8 of 44 | 61%, 214 s | 1 of 42 |
  | 4 | careful | 36%, 188 s | 6 of 88 | 47%, 286 s | 3 of 124 |
  | 4 | greedy | 92%, 214 s | 23 of 104 | 74%, 239 s | 11 of 92 |

- **For tuning by hand:** alone it is on the soft side. The levers are `size` and `maxAliveByPlayers` of `lights_out_husks`. Three heroes were not measured.

### Step 14: The plan page and the docs
Depends on: Step 12, Step 13
Model: sonnet
Files: `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/concepts/{prisonWing.tsx,prisonMaps.ts}`, `C/AGENTS.md`, `game/directors/AGENTS.md`, `card_defs/20_castle_traps/AGENTS.md` (new, short), `card_defs/12_enemy_warden/AGENTS.md` or the Warden's section in `card_defs/19_enemy_jailor/AGENTS.md`, `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/missionFurnishingsStory.tsx`

- [x] `prisonWing.tsx`: missions 2 and 3 as built, with what they really do now (numbers from the constants, beats as tuned); the engine lists as finished; decisions: every bell brings husks, the bell hurts heroes only, the Head Warden has to fall before the Jailor opens the gate. `prisonMaps.ts`: props and captions as built (import the layouts, as mission 1 does).
- [x] `game/directors/AGENTS.md`: one table row for each of the five new directors. `C/AGENTS.md`: the prison wing section covers all three missions, where to tune each, and the shared harness. Read the `writing-nested-agents-files` skill.
- [x] Mission furnishings Storybook: the traps and the bell's area are drawn as well with the real renderer code, if the entry's structure makes it cheap; special tiles (lamps, winches) show for these missions.

Verify: `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/bossConcepts.test.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.test.tsx`

**Report.** Done.

- Plan page: all three missions described as built, 2 and 3 marked as still being tuned. Its maps and most numbers are now read from the game, so a tuning pass cannot leave the page behind; still literals are the Jailor's strip and slam, the Warden's strip width and the route points on the maps. The page looks up the packs `long_walk_crowd` and `long_walk_rats` by id, so renaming one means changing the page as well.
- Docs: `card_defs/20_castle_traps/AGENTS.md` (new), the director table, the prison wing section of `C/AGENTS.md` with where to tune each mission, and one row each in the docs of the Wardens, the doodads and the game.
- Storybook `mission-furnishings`: covers both missions; the traps and the bell are not drawn there but linked (`castle-traps`, `shelter-strike`).

### Step 15: Final verification
Depends on: Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9, Step 10, Step 11, Step 12, Step 13, Step 14
Model: opus (failures can be in any of the engine pieces)
Files: whatever a failure needs, in the files of the step that owns them

- [x] Run every test file listed above once, in parallel groups (no `*.playthrough.test.ts`), plus `card_defs/19_enemy_jailor/*.test.ts`, `W/missions/castlePath.test.ts`, `C/*.test.ts`, `game/triggers/*.test.ts`, the ability registry, bestiary, unit sprite and mission registry tests. Then `npm run test:sim`. Fix what fails.
- [x] Browser (orchestrator): both missions in the mission furnishings Storybook, `castle-traps`, `shelter-strike`, the Jailor effects entry, the plan page, and both missions started in the app if that is possible without an account of the user's.

**Report.** 1665 ordinary tests of everything touched, the 224 battle scenarios and the type check pass. No bot playthrough was run for this step: the last ones, during tuning, were before the final lunge fix (`moveLungerTo`) and before the bot runs moved to `*.playthrough.test.ts`.

- **Looked at in the browser:** both missions in `mission-furnishings`, `castle-traps` (also the plate at the last winch), `shelter-strike`, the plan page, and both missions in the real battle view with a frozen engine. Neither was started from the mission map in the app.
- **Engine faults found on the way and fixed, for every mission:** who ends up in a wall comes straight out of it and not out on the far side; a gate waits for somebody dashing through; nobody is placed in a shut gate when a mission starts; a lunge no longer ends inside a wall's corner (5 damage).

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Step 1 | Contracts, done by the orchestrator |
| 2 | Steps 2, 3, 4, 6 | Independent; disjoint files |
| 3 | Steps 5, 7, 8, 9, 10 | As soon as a worker is free; 8 needs 2 and 3, 9 needs 4 |
| 4 | Step 11 | Needs 2, 3, 4, 5, 6 |
| 5 | Steps 12, 13 | Both missions, disjoint files |
| 6 | Step 14 | Docs |
| 7 | Step 15 | Final verification |

## Agent Instructions

This plan is executed by `/jp-implement-plan` (`.claude/skills/jp-implement-plan/SKILL.md`). The invoking agent is the orchestrator only: it runs ready steps in parallel workers (Sonnet unless the step says `opus`, at most four at a time), owns this file, checks and commits each wave on the branch, and reports to the user. A worker does exactly one step, edits only its step's files, does not edit this file, reports one line per item, and stops without spawning agents.

- **Stay in the worktree** (see the top). `node_modules` is found from there by itself. Never `git stash`, never switch branches, **do not commit**.
- Regular steps **do not run Vitest**: write the tests, run ESLint on your own files and `npx tsc --noEmit --incremental --tsBuildInfoFile <a file of your own in the temp folder>` when you cross an interface (about 50 s the first time). Only errors in your files are yours. Steps 11, 12 and 13 are the exception: they may run their own harness and test files while tuning, one or two at a time, each run about a minute at most.
- One step 1 stub says "Step N of docs/plans/…" where your code goes: replace that comment.
- Test functionality, not content: no tests of story text, names, counts or exact numbers that tuning will change; read the constants instead.
- If turn based and real time would behave differently in a way this plan does not say, stop and report it as a question.
- Known failures that are not ours: 3 tests in `themes/svgPalette.test.ts`.
- Useful skills: `game-engine`, `working-on-ai-controllers`, `creating-an-ability`, `map-doodads`, `map-segments`, `missions`, `time-dilation`, `scoped-testing`, `writing-nested-agents-files`.
