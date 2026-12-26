# The prison wing: new map, new Iron Warden, and mission 1 "The Intake"

Turn the upper left wing of the chapter 3 castle into the Jailor's prison, rebuild the Iron Warden as a small Jailor, and build the wing's first mission. The other two missions become placeholders on the new map. Then stop, so the user can playtest mission 1.

**Status (2026-12-25): all twelve steps are done, nothing is committed.** Mission 1 is waiting for the user's playtest; Step 10's report lists the tuning goals it does not meet yet. Missions 2 and 3 are placeholders.

The approved design is the Storybook page `/campaign/ideas/storybook/chapter3-jailor-missions` (code: `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/concepts/prisonWing.tsx`, `prisonDemos.ts`, `prisonMaps.ts`, `prisonWorld.ts`). The game must not import from the Ideas folder.

All paths are relative to `app/js/games/minion_battles/` unless they start with `app/` or `docs/`. `W/` is `storylines/WorldOfDarkness/`.

## Context

**What was asked for (the user's words, condensed):**

- Change the upper left area to a prison, "also … the rendered maps used in mission previews and on the map itself".
- The Iron Warden "should feel closer to the jailor to introduce the mechanics and make it feel consistent for the area". His old hook and shield: "Delete them. They weren't fun."
- Mission 1: the barracks are the entry point, "used to introduce the iron warden, and a couple of husks at a time to show how the chained mechanic can be dangerous".
- "Use tutorials sparingly … The first time chains are applied is a good thing to tutorialize."
- "The game generally has constant waves of enemies, and this is a good mechanic to keep that going."
- The Jailor's charge and the trip are **not** taught in any mission: "Keep it for a surprise for the fight."
- Placeholder missions 2 and 3 on the new map, "but don't implement anything else for them".

**Standing design rules for these fights:**

- Big attacks are fair: red, telegraphed, always a way out. Light attacks (1 to 3 damage) are woven in, so shields and dodges have to be chosen and no fight is "solved".
- Tuned for 1 and 2 players. Solo has to be fun. More players must still work.
- One new thing per mission. In this one it is the chain.
- No sound effects, no screen shake.
- Build the engine, not the feature (`AGENTS.md`). Turn based is the primary mode; real time plays by the same rules and numbers here, nothing differs between the modes.

## How mission 1 plays

1. The party comes up from the barracks lane into the bunkhouse. The door shuts behind them. Two husks stand by their beds in the east half; there is a way round them to the west doorway.
2. The counting square: the first Iron Warden stands guard, alone. He sees them, chains one hero (the tutorial stops the game for that player the first time ever), then uses his strip and his slam.
3. At half health he bangs on the door. Husks come in a pair, one from each bunkhouse doorway, and another pair a while after the last one is dead, until he falls.
4. When he falls, the bars to the intake hall open. A second Warden stands at the winch between four pillars. Two pens open at a time, always on opposite sides; the husks are seen behind the bars first. His own call at half health hurries the next pair. The pillars stop his strip, so there are good and bad places to be chained.
5. When he falls the portcullis goes up, no more pens open, and the party leaves west.

**Never more than one pair of called husks alive at once.**

## Architecture

Step 1 wrote the types and the wiring for everything below. "Complete" files are read-only for every step unless it lists them.

| Piece | File | What it is |
|---|---|---|
| Rooms | `W/MapSegments/castle/{58_44,58_45,58_46,59_44,59_45,59_46,60_44,60_45,60_46}_*.ts` (complete) | the redrawn rooms, checked: every open cell can be reached, no new mismatches at the seams, 86% Brick |
| Gate | `game/directors/gate/gateDirector.ts` (types, stub tick) | bars across a doorway, told by a battle variable |
| Cell release | `game/directors/cellRelease/cellReleaseDirector.ts` (types, stub tick) | lets prisoners out a group at a time, never two groups at once |
| Gate drawing | `game/GameRenderer/renderers/GateRenderer.ts` (stub, wired into `GameRenderer`) | draws gates from their state |
| Guarding boss | `game/units/unitAI/scriptedBoss/attackScript.ts` (`guard`), `context.ts` (`scriptAwake`) (complete) | a scripted boss that waits until he notices somebody |
| Warden's call | `card_defs/12_enemy_warden/wardenConstants.ts` (`WARDEN_CALL_VARIABLE = 'iron_warden_calls'`) | battle variable, one more each time a Warden calls |
| Mission layout | `W/missions/castle/intakeLayout.ts` (cells, gates, directors: complete until Step 10) | where everything in mission 1 is |
| Missions | `W/missions/025_barracks_wing.ts` (skeleton), `026_west_wall_walk.ts`, `027_royal_chambers.ts` (placeholders, complete) | ids and unlocks unchanged |
| Copy | `app/js/storylines/worldOfDarkness/chapter3.script.ts` (complete) | names, objectives, the ledger story |

If a contract is wrong or short of a field, the step that owns the file changes it and says so in its report.

**Clocks.** World seconds (`gameTime`) for everything, except a hero's own cast time. Randomness only through the engine's `generateRandomInteger`. State is plain JSON with unit ids and survives `toJSON` / `fromJSON`.

**Colours.** Big attacks `JAILOR_RED`. The chain, the shackle's mark and lamps `JAILOR_IRON`. Links `JAILOR_STEEL`. Nothing light is red.

---

### Step 1: Contracts and wiring
Depends on: none
Model: opus (done by the orchestrator)
Files: the rooms above, `W/MapSegments/castle/index.ts` (imports only), `game/directors/gate/gateDirector.ts`, `game/directors/cellRelease/cellReleaseDirector.ts`, `game/directors/directorConfig.ts`, `game/GameRenderer/renderers/GateRenderer.ts`, `game/GameRenderer/GameRenderer.ts`, `game/units/unitAI/scriptedBoss/{attackScript,context}.ts`, `card_defs/12_enemy_warden/wardenConstants.ts`, `W/missions/{025_barracks_wing,026_west_wall_walk,027_royal_chambers,028_royal_bedchamber}.ts`, `W/missions/castle/{intakeLayout,intakeDoodads,gaolYardLayout}.ts`, `app/js/storylines/worldOfDarkness/chapter3.script.ts`

- [x] Redraw the eight rooms and wall up the guard room's door; new points of interest and network links; old room files removed
- [x] Gate, cell release, guard and Warden's call contracts; registries and `GameRenderer` wired
- [x] Mission 1 layout, gates and cells; missions 2 and 3 as placeholders on the new map; mission copy

### Step 2: The castle map around the new rooms
Depends on: Step 1
Model: sonnet
Files: `W/MapSegments/castle/castle.test.ts`, `W/MapSegments/castle/index.ts`, `W/MapSegments/castle/*.svg` (the nine redrawn rooms), `W/missions/castle/gaolYardLayout.ts`, `W/missions/castle/gaolYard.test.ts`, `W/missions/castle/castleMission.test.ts`, `W/missions/castle/castleMission.groundedTrees.test.ts`, and any `.md` that still names the old rooms (not under `docs/plans/done/`)

- [x] `castle/index.ts`: rewrite the header comment for the prison (plan table, quarters, ways in, stone, network). The wing in words: 60_46 bunkhouse + counting square, 59_46 intake hall, 58_46 + 58_45 the Long Walk, 59-60 x 44-45 one cell block round a walled yard whose **only** way in is the 3-wide door at the end of the Long Walk (58_45 cols 20-21, rows 2-4). The guard room 58_44 no longer has a door into it. Correct what the header says about the sally port, the "winding" wall walk and the murder holes on the west side; the east side is unchanged.
- [x] `castle.test.ts`: make it describe the new castle. `ROYAL_CHAMBER_DOORS` becomes 58_45 col 21 rows 2-4 (rename constants and test titles from "royal chambers" to "cell block" where it reads wrong). Entry/exit list: `59_45_entry_west`, `58_45_exit_east`, `60_45_office_winch` in place of `59_44_entry_west`, `59_44_exit_east`, `59_45_exit_east`, `60_45_entry_west`; `59_44_boss` stays. West walk: rooms 58_46 + 58_45, `58_46_entry_east` to `58_45_exit_east`. Everything else it checks (seams, reachability, unique ids, the ring's openings, Rock per area, 70% Brick) must hold **unchanged**: if a check fails, find out which room is wrong and report it rather than loosening the check.
- [x] Regenerate the `.svg` tiles of the nine redrawn rooms with `generateSegmentPreviewSvg` (`terrain/segmentPreviewSvg.ts`; see how the other tiles in the folder were written and how `app/backend` / the PHP handler decides a tile is fresh: the `.svg` must be newer than its `.ts`). Use a throwaway script outside the repo run with `npx vite-node`; do not add it to the repo. Delete nothing else.
- [x] `gaolYardLayout.ts`: the yard now sits inside the real cell block, whose own yard is the same 20x20 square with the same 2-thick wall. The fight must play exactly as before (same floor, wall, recesses, gate, sealed floor outside). Update its header comment to the new story (the rooms *are* a cell block), and check what is now visible outside the wall: rooms outside keep their walls and get sealed floor as before.
- [x] Fix the listed tests where they name old rooms, POIs or cells.

Verify: `castle.test.ts`, `gaolYard.test.ts`, `castleMission.test.ts`, `castleMission.groundedTrees.test.ts`

**Report.** Header of `castle/index.ts` rewritten; `castle.test.ts` describes the cell block and the Long Walk with no check loosened (the wing test's sally port cell moved to 58_46 (13,10), because (15,10) is a wall now); nine `.svg` tiles regenerated; `gaolYardLayout.ts` changed in comments only; the three mission tests needed no change; one phrase in `docs/ideas/plans/0006_…chapter-3-bosses.md`. A script that mirrors the changed checks found nothing cut off. The west walk passes the winding check narrowly (47.7 against 46.4).

### Step 3: Gates and cells
Depends on: Step 1
Model: opus (runtime terrain, serialization and spawn timing in the simulation)
Files: `game/directors/gate/gateDirector.ts`, `game/directors/gate/gateDirector.test.ts` (new), `game/directors/cellRelease/cellReleaseDirector.ts`, `game/directors/cellRelease/cellReleaseDirector.test.ts` (new), `game/units/spawning/spawnScaledEnemy.ts` (new), `game/directors/respawner/respawnerDirector.ts`, `game/directors/AGENTS.md`

- [x] **Gate** (`gateDirector.ts`, rules in its header). Shut cells are `TerrainType.SealedFloor` through `terrainManager.replaceFloorTile`; remember the floor and put it back when fully open. Starting shut seals at creation (`create` gets the engine). Bodies count, not centres: a unit overlapping `clearArea` keeps it open; so does a fallen hero. Units never end up on a sealed cell. Must also be right when the variable flips back and forth mid-move.
- [x] **Cell release** (`cellReleaseDirector.ts`, rules in its header). Complete `CellReleaseDirectorState` as plain JSON (store what it needs from the config, as `respawner` does). A waiting prisoner neither walks nor casts and cannot be woken: use an existing mechanism (look at `SummoningSicknessBuff`, `blocksActing`, `boundFixture`, exile) rather than a new one, and make sure that turn based play is not stopped waiting for it. It can be hit through the bars; if it dies there the group counts it as dead. Its gate shuts once it has left `area`, or died. A cell without a gate: it still appears `warnSeconds` before it moves.
- [x] `spawnScaledEnemy.ts`: the "spawn this `EnemySpawnDef` near a point with party-scaled health" part of `respawnerDirector.ts` as a helper, used by both directors. The respawner behaves as before.
- [x] Tests: opening, shutting, restoring the floor, waiting for a body in the doorway, turning round half way, a checkpoint in the middle of a move; groups in order, never two at once, warning, hurry (and a rise that is kept), start and stop variables, gate shut behind a prisoner, a checkpoint in every state.
- [x] `directors/AGENTS.md`: one table row each.

Verify: `gateDirector.test.ts`, `cellReleaseDirector.test.ts`, `game/directors/respawner/*.test.ts`

**Report.** Both directors built, with `spawnScaledEnemy.ts` shared with the respawner. Two changes to the contract, both so a hero is never locked in: a cell's gate stays open while anybody free is inside it, and after `stopWhenVariable` the director is in phase `over` but never `finished`, because it still minds its gates. Waiting prisoners use the existing `boundFixture` tree and `SummoningSicknessBuff`; the turn never waits for them. For Step 10: "never two pairs" holds within one director only.

### Step 4: What a gate looks like
Depends on: Step 3
Model: sonnet
Files: `game/GameRenderer/renderers/GateRenderer.ts`, `game/GameRenderer/renderers/gateDrawing.ts` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/missionFurnishingsStory.tsx`

- [x] `gateDrawing.ts`: draw a gate from `{ area, look, openness }` alone. Three looks (see `GateLook`): iron `bars` in the style of the Jailor's cage (`arenaDrawing.ts` `drawBars`), a heavier `portcullis`, a planked `door` with iron bands. The bars run along the longer side of the area, or across the walls on a square. They slide away as `openness` rises and leave a stub at the jamb. While it is shut, cover the cells with the dark stone of a threshold: `SealedFloor` is violet and must not show through. Muted iron and stone; no red.
- [x] `GateRenderer.ts`: one still `Graphics` per gate, redrawn only when its key (openness step, look) changes, cleaned up when the director is gone, right z-order (over doodads and floor, under units; look at `ArenaRenderer`'s constants), and hidden with the same debug layer handling as similar renderers.
- [x] Extend the mission furnishings Storybook entry (it draws a mission's opening map) to draw the mission's gates with the real renderer code, with a `gates` control (`as they start` / `open` / `shut`) and a 0-100 openness slider. Missions with directors but no doodads must be selectable too if that is cheap.

Verify: ESLint and `tsc` only (drawing); the orchestrator looks at it in the browser.

**Report.** `gateDrawing.ts` draws bars, portcullis and door from area, look and openness; `GateRenderer.ts` keeps one drawing per gate and redraws it only when it changes. The mission furnishings Storybook shows gates (`gates`, openness) and lists missions that have directors but no doodads. Looked at in the browser by the worker and the orchestrator. Not tried: a square gate (no mission has one).

### Step 5: A boss who stands guard
Depends on: Step 1
Model: sonnet
Files: `game/units/unitAI/scriptedBoss/scriptedBoss_run.ts`, `game/units/unitAI/scriptedBoss/scriptedBoss.guard.test.ts` (new), `game/units/unitAI/AGENTS.md` if it describes the tree

- [x] `AttackScriptDef.guard`: until awake he stands (`stand`), plays no step and starts no clock. He wakes when one of `scriptEnemies` is within `noticePx` with line of sight (use the same sight check as the sentry AI), or when his health is below its maximum, or a chain or other hostile effect of an enemy has touched him if there is a cheap existing signal. Once awake, always awake (`scriptAwake` on his AI context, so it survives a checkpoint). No `guard`: exactly as today (the Jailor must not change).
- [x] Make sure nothing else he owns goes off while asleep unless it should: `proximityCast` may (somebody is right beside him, and that wakes him anyway).
- [x] Tests: asleep out of range, asleep behind a wall, wakes in range, wakes when hurt from afar, stays awake when they leave, unchanged without `guard`, checkpoint asleep and awake.

Verify: `scriptedBoss.guard.test.ts`, `scriptedBoss.test.ts`

**Report.** Guard built in `scriptedBoss_run.ts`: he wakes when hurt, when an enemy's chain is on him, or when an enemy is within `noticePx` in line of sight (the sentry's check). Stuns and debuffs without damage do not wake him. Nothing changes without `guard`. Tests written in `scriptedBoss.guard.test.ts`, not run yet. For Step 10: sealed gates do not block sight, so a guarding Warden sees through bars; from the square the second one is 12 tiles (480 px) away, beyond his 300 px.

### Step 6: The new Iron Warden
Depends on: Step 1
Model: opus (refactor of the finished boss's attacks without changing him, plus a new enemy)
Files: `card_defs/gaolerAttacks/**` (new), `card_defs/19_enemy_jailor/{1901_IronSlam/1901Ability,1902_Shackle/1902Ability,1903_ChainLane/1903Ability,1912_KeyRing/1912Ability,jailorStrikes,jailorConstants}.ts`, `card_defs/19_enemy_jailor/AGENTS.md`, `card_defs/12_enemy_warden/**`, `card_defs/{index,AbilityGroupId}.ts`, `card_defs/windupMigration.enemies.test.ts`, `abilities/AbilityRegistry.ts`, `abilities/AGENTS.md`, `constants/enemyConstants.ts`, `game/units/unit_defs/unitDef.ts`, `assets/characters/iron_warden.svg`, `game/projectiles/projectile_defs/{index,tetheredHookDef}.ts`, `game/effect_defs/{index,chainEffects}.ts`

- [x] **Shared attacks** in `card_defs/gaolerAttacks/`: the slam, the shackle, the chain lane and the close swing as factories that take a table of numbers (ids, name, image, damage, sizes, timings, colours, texts) and a few options, used by the Jailor **and** the Warden. Only the Jailor: the tally on a miss, a second shackle target from Lockdown on, lanes that run to the closing bars. New option for the lane: it ends at the first solid tile on its middle line (terrain that blocks projectiles; sealed gates do not stop it). The Jailor must behave exactly as before: his tests, his scenarios and his timings are the proof. Keep his public exports (`jailorStrikes.ts`, `*_1901` …) for their users; `jailorEffectsStory.tsx` imports them.
- [x] **Numbers** in `wardenConstants.ts` (dependency-light, like `jailorConstants.ts`): 100 health + 50 per hero (`healthPerPlayer`), speed 48, size `Large`.

  | Id | Attack | Numbers |
  |---|---|---|
  | 1201 | Shackle | mark radius 26, 1 s warning, 0.4 s recovery, chain 3 tiles, holds 6 s, stake 16 health alone / 26 with friends, one hero only, no damage |
  | 1202 | Slam | circle radius 58, 1.4 s warning, 0.6 s recovery, 8 damage |
  | 1203 | Chain Strip | 64 px wide, from him over the stake to the first solid tile, 1.45 s warning, 0.5 s recovery, 8 damage |
  | 1204 | Chain Flick | up close (radius 84), 0.7 s, 2 damage and a small shove, on whoever stays beside him 0.6 s, at most every 3.2 s (`PROXIMITY_CAST_COMPONENT`) |
  | 1205 | Call | at half health (`HP_STEP_COMPONENT`, shown on his health bar), 0.8 s, harmless: he bangs on the wall and raises `WARDEN_CALL_VARIABLE` by one; a small ring in the air |

- [x] **Order** (`wardenScript.ts`, `AttackScriptDef`): `guard: { noticePx: 300 }`, stalks to 110 px. Opener: a short stalk. Loop: shackle the farthest unchained hero if he has nobody on a chain; strip at the chained one; slam; stalk about 2.5 s; slam; stalk about 1.5 s. Never more than one of his chains at a time. With one chain of 6 s he must land the strip and the slam while it holds.
- [x] **Def:** `iron_warden` on the `scriptedBoss` tree, keep the character id, bestiary entry with the five new abilities and a new `uiDescription`, no `shieldbreak` phase, not a boss (no boss HUD), some crowd control resistance as an elite but he can be stunned. A death in keeping (plain; not the Jailor's sequence). New token art in `iron_warden.svg`: same 512 px token style, no shield and no hook; a smaller cousin of `jailor.svg` (helmet with a slit, a loop of chain and one key).
- [x] **Delete** the hook, the execution slam and the bulwark: their folders, constants, registrations, cards, `IRON_WARDEN_SHIELDBREAK_THRESHOLD`, the old `ironWarden.test.ts`. Checked by the orchestrator: `tetheredHookDef` / `TETHERED_HOOK_PROJECTILE_TYPE` and `CHAIN_LINK_EFFECT_TYPE` / `chainLinkEffectDef` are used only by the hook, so remove them. Keep `drawChainLinks`, `IRON_CHAIN_STYLE`, `groundSlamEffects`, `defineDirectionalShield` (with `blockImpact` and `candidateScope`) and `reelToSource`: other things use them.
- [x] New `ironWarden.test.ts` (replaces the old one): the shackle chains one hero for 6 s to a weaker stake; the strip stops at a pillar and goes past a sealed gate; the order of his attacks alone and with two heroes; the call raises the variable once, at half health; never two chains. Update `windupMigration.enemies.test.ts` for the new abilities.

Verify: `card_defs/12_enemy_warden/ironWarden.test.ts`, `card_defs/19_enemy_jailor/{chainAttacks,jailorUnits,yardAbilities}.test.ts`, `card_defs/windupMigration.enemies.test.ts`; in the final step also `jailorFight.test.ts` and `test:sim`

**Report.** Shared attacks in `card_defs/gaolerAttacks/` (`defineSlam`, `defineShackle`, `defineChainLane`, `defineCloseSwing`); the Jailor's own rules are options he passes. The Warden's numbers, order, definition, token and five abilities as planned; the hook, the execution slam, the bulwark and what only they used are gone. First test run by the orchestrator: all of his and the Jailor's attack tests pass. Choices the plan did not spell out: he is no longer a `dark_creature` (like the Jailor; one line in `unitDef.ts` brings it back); marks set with `showOnHpBar` are now drawn on small health bars too; new `ChainSwing` effect. The call can be lost if he is stunned during it or dies in one blow from above half health, so no objective may depend on it.

### Step 7: Furnishing the Intake
Depends on: Step 1
Model: sonnet
Files: `W/missions/castle/intakeDoodads.ts`, `game/doodads/doodadDefs.ts`, `game/doodads/gaolFurnishingsSvg.ts`

- [x] Read the `map-doodads` skill and `gaolYardDoodads.ts` (the same prison, same art). Furnish mission 1's rooms (cells in `intakeLayout.ts` and in the two room files; columns 0-21 hall, 22-43 bunkhouse and square):
  - **Bunkhouse** (cols 24-41, rows 13-18): made beds in two rows with space to walk (`StrawBed`, a belt on each pillow already in the art), the keeper's lamp. Keep both doorways, the husks' cells and the middle lane clear.
  - **Counting square** (cols 23-42, rows 1-11): the ledger table on the north wall about col 32-35; rows of worn standing marks or numbers on the floor where people were counted; five low stakes with `ChainRing`s, flat, around (27,4) (38,4) (27,8) (38,8) (32,6); scratches on the walls; lamps in the corners.
  - **Intake hall** (cols 2-19, rows 4-17): the winch for the portcullis at (10,10) (a new flat piece or two: drum, spokes and the chain that runs west to the portcullis), straw and a bench in each pen, shackles on the pens' back walls, a drain, tally scratches on the pillars, lamps.
- [x] Solid-looking pieces stand on wall cells; on open floor only flat ones, because units walk over them. Runs with two ends use `doodadRun`. Gates are **not** doodads (drawn by the gate renderer). Doodads in a gate's cells must survive the floor changing (`tiedToTerrain: false`) or stay out of them.
- [x] New pieces only where the existing gaol, study, hall and chapel art has nothing fitting. Muted stone and iron, amber only for small lit things.

Verify: ESLint, `tsc`; `game/doodads/*.test.ts` in the final step; the orchestrator looks at it in the browser.

**Report.** Bunkhouse, counting square and hall furnished in `intakeDoodads.ts`; nothing in a gate's cells, doorways and lanes clear. New art: `PortcullisWinch`, `WinchChain` (run `winchChain`), `PenStraw`, `WallBench`, `StandingMarksA/B`. Looked at by the orchestrator as a composite; the real Storybook view is still to do. For Step 10: wall crystals should avoid the lamp cells.

### Step 8: The first chain, explained once
Depends on: Step 1
Model: sonnet
Files: `tutorials/tutorialTypes.ts`, `tutorials/tutorialLogic.ts`, `tutorials/tutorialChain.ts` (new), `tutorials/tutorialChain.test.ts` (new), `ui/pages/battlePhase/useBattleTutorial.ts`, `W/tutorials.ts`, `app/js/accountKnowledge.ts`

- [x] New trigger `{ type: 'localUnitChained' }`: in any mission, while the local player's unit has a live chain on it (`liveChainOn` / `chainOn`). Same shape as `localUnitGrabbed`: context flag, helper in `tutorialChain.ts`, filled in `useBattleTutorial.ts`, case in `triggerMatches`.
- [x] `TUTORIAL_CHAINED` in `W/tutorials.ts` with its own knowledge key next to `KNOWLEDGE_TUTORIAL_GRABS` (and its entry in the list there), so each player sees it once ever. `pauseGame: true`, one step, pointing at the stake (`gaol_stake`, hostile), "Got it". Text, in the game's plain voice: title "Chained"; "You are chained to a stake. You can still move, dodge and use your cards, but only inside this circle.\nBreak the stake to get free, or hold out until the chain falls off." Do not name a number of seconds: the Jailor's holds longer.
- [x] The backend and any list of knowledge keys: check whether a new key has to be known elsewhere (`KNOWLEDGE_TUTORIAL_GRABS` is only in `accountKnowledge.ts` and `tutorials.ts`).
- [x] Tests for the trigger, in the new file.

Verify: `tutorials/tutorialChain.test.ts`, `tutorials/tutorialLogic.test.ts`

**Report.** `localUnitChained` trigger, helper `tutorialChain.ts`, `TUTORIAL_CHAINED` with its own knowledge key `TutorialChains`, pointing at the `gaol_stake`. The backend needs no change. Tests written in `tutorialChain.test.ts`, not run yet.

### Step 9: Mission Map, fog and the placeholders
Depends on: Step 1, Step 2
Model: sonnet
Files: `W/chapter3Fog.ts`, `W/chapter3Map.ts`, `W/missions/castlePath.test.ts`, `W/missions/{026_west_wall_walk,027_royal_chambers,028_royal_bedchamber}.ts`

- [x] Nodes: The Intake on its two rooms (as now), The Long Walk between 58_45 and 58_46, Lights Out between 59_45 and 60_45, the Jailor stays at (60, 44.5). At least `WOD_CH3_MIN_NODE_GAP_PX` apart, and no path line runs over another mission's node (`castlePath.test.ts` knows the rules). Move a node only if a rule needs it.
- [x] Fog: The Long Walk clears the west column as now; Lights Out clears the southern cell block `tiles(59, 45, 2, 1)`; the Jailor the northern `tiles(59, 44, 2, 1)`.
- [x] `castlePath.test.ts`: rooms, entries, exits and node positions of the wing as they are now. Pin behaviour (routes, no gap in the path, rooms shared with the boss fight), not text. The unlock chain does not change.
- [x] The two placeholders: check that they can be won (a way from entry to exit exists, crystals do not block it, the standard spawns have room) and that their comments say what is missing. Nothing more is built for them.

Verify: `castlePath.test.ts`

**Report.** Map nodes already come out right from the rooms (closest pair 85 px, needs 72). Fog areas follow the cell block. `castlePath.test.ts` describes the wing's rooms, entries, exits and the ways between them. Both placeholders were won in a headless run with 4 heroes. `028` header corrected.

### Step 10: Mission 1, put together
Depends on: Step 3, Step 5, Step 6, Step 7, Step 8
Model: opus (pacing and tuning by judgement, over a headless playthrough)
Files: `W/missions/025_barracks_wing.ts`, `W/missions/castle/intakeLayout.ts`, `W/missions/castle/intakeMissionHarness.ts` (new, test only), `W/missions/castle/intakeMission.test.ts` (new), `card_defs/12_enemy_warden/{wardenConstants,wardenScript}.ts` (tuning only), `game/directors/cellRelease/cellReleaseDirector.ts` and its test (`afterPrisonersOf`)

- [x] **Mission file:** the two bunkhouse husks as `placedEnemies` (`BUNKHOUSE_HUSK_CELLS`, `sentryPatrol` with a short round by the beds and `sentryWakeOn: ['hurt', 'bump', 'push']`, so they can be walked round), two Iron Wardens (`FIRST_WARDEN_CELL`, `SECOND_WARDEN_CELL`), objective "Defeat the Iron Warden at the winch" (`SCRIPT.objectives.defeat_warden`), then the exit (`exitAfterObjective`). Only one objective line should be shown at a time, and "!" markers should not give the second Warden away before the hall opens if that is easy to avoid.
- [x] **Triggers:** the entry door shuts once everybody has come far enough in (`INTAKE_ENTRY_OPEN` to 0; the gate itself waits for bodies); the hall opens when the first Warden is dead (one or none of `iron_warden` left alive); `INTAKE_HALL_ENTERED` when a hero steps into `INTAKE_HALL_AREA`; `INTAKE_DONE` when the second is dead. The second cannot be woken through the shut bars from the square in practice: check it (he stands 11 tiles from them).
- [x] **Light:** dormant wall crystals as in other castle missions, none in or beside a gate, a pen or the winch, and light enough to read the red marks in the square and between the pillars.
- [x] **Harness:** play the whole mission with `testing/harness/heroBots.ts`, reusing the kits of `card_defs/19_enemy_jailor/jailorFightHarness.ts`; 1 and 2 heroes, careful and greedy, turn based and real time, with a report (time to win, damage taken by source, chains, husk pairs, longest quiet stretch). The harness plays what the live game sets up (`buildMissionEngineFromSnapshot`).
- [x] **Tune** with it, in the constants only. Goals: a lone careful chapter 3 hero wins and is hurt doing so, a greedy one is in real danger; about 2.5 to 5 minutes of world time; being chained with husks coming is clearly the worst moment; no quiet stretch over about 15 s once the first Warden is awake; never two pairs of called husks alive.
- [x] **Test file** (under a minute in all): the mission can be won with 1 and with 2 heroes in both modes; gates and doors open and shut in order; a checkpoint in the middle of each fight plays on the same; the exit cannot complete early. No tests of story text.

Verify: `intakeMission.test.ts`

**Report.** The mission is built and is won by bots with 1 and 2 heroes in both modes (4 seeds each, one run with 4 heroes); never two called pairs at once, every big mark can be walked out of, longest quiet stretch 14 s.

- Tuned: Warden health 10 + 140 per hero (was 100 + 50), big attacks 6 damage (8), slam warning 1.8 s (1.4), strip warning 1.5 s (1.45), second walk 2 s (1.5), 12 s between husk pairs (6).
- New engine piece: `afterPrisonersOf` on the cell release director, so husks the first Warden called count for the hall's pens too.
- Wall crystals are placed by hand (the generated ones landed on pens and gates); every tile of both fights is lit.
- Bots neither block nor heal, so their damage is an upper bound. Solo sword: careful 72 of 84 health in 186 s, greedy 78 in 141 s. Two swords: about 42 each careful, about 110 each greedy (they would die).
- **Goals not met:** a rock thrower is through in 90 to 99 s in turn based and barely hurt when careful (12 of 70); sword and rocks together take 99 to 118 s. Being chained with husks about is as bad as being chained alone for a careful player, and worse only for a greedy one.
- **Engine gaps found, fixed afterwards:** uses per round (`AbilityUseTracker`) and a unit's last tile (`tileTransitions.ts`) were not part of a save, so a battle restored in the middle of a round could take another course (the test now saves all through both fights). Husks hunted a Lanternite nest they cannot hurt (fixed afterwards in the engine: the AI leaves units alone that none of its attacks can hit, `abilities/canStrike.ts`).
- Fixed by the orchestrator afterwards: gates no longer wait for structures (a nest in the entry kept that door open for good).

### Step 11: The plan page and the docs
Depends on: Step 1
Model: sonnet
Files: `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/concepts/{prisonWing.tsx,prisonDemos.ts,prisonMaps.ts,prisonWorld.ts}`, `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/{castleBase,conceptTypes}.ts`, `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/{ConceptMap,ConceptPage,conceptEntry}.tsx`, `W/missions/castle/AGENTS.md`

- [x] The user's answers go into the plan page (`prisonWing.tsx`), and the open questions become decisions:
  1. Seeing the Jailor through the bars in mission 3 stays.
  2. The charge and the trip are kept for the boss fight: remove the trip from mission 3 (its mechanic card, demo, beats, `leavesKnowing`) and the charge from the Head Warden (what is left of him: a stronger Warden with a longer chain).
  3. Enemies keep coming in every mission: rats in mission 2 until the winch is turned; in mission 1 husks in pairs until each Warden falls.
  4. Same clocks for traps and the bell in both modes, with warnings half again as long in real time.
  5. The Iron Warden's old hook and shield are gone.
- [x] Mission 1 is marked as built (follow how `jailor.tsx` marks the finished boss); missions 2 and 3 as placeholders in the game. Correct anything the page says is missing that now exists (gates).
- [x] `prisonMaps.ts`: draw from the real rooms in the game (importing game code into the Ideas folder is fine) with the page's props and markers on top, and drop "The same rooms today", which no longer exist. Remove what nothing uses any more (`trip` demo code, the old-map view). The other brainstorm pages that show the castle must still work.
- [x] `W/missions/castle/AGENTS.md`: a short section on the prison wing (layout, doodads, gates and cells, where to tune).

Verify: `app/js/components/minionBattlesHomePage/Ideas/bossConcepts/bossConcepts.test.ts`, the Storybook entries test

**Report.** The plan page carries the user's decisions, shows the real rooms with mission 1's real gates and furniture, and marks mission 1 as built and 2 and 3 as placeholders. The trip and the Head Warden's charge are gone from it. `castle/AGENTS.md` has a prison wing section. To do after Step 10: compare the page's mission 1 text with the tuned numbers and add the mission harness to "Where to tune". Whether enemies keep coming in mission 3, and how, is still to be designed.

### Step 12: Final verification
Depends on: Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9, Step 10, Step 11
Model: opus (failures can be in any of the engine pieces)
Files: whatever a failure needs, in the files of the step that owns them

- [x] Run every test file listed above once, in parallel groups, plus `card_defs/19_enemy_jailor/jailorFight.test.ts`, `game/units/unitAI/scriptedBoss/*.test.ts`, `game/doodads/*.test.ts`, `game/triggers/*.test.ts`, `W/missions/012_the_castle_courtyard.test.ts`, `ui/components/timelineUnitName.test.ts` and the bestiary, unit sprite and mission registry tests that touch `iron_warden`. Then `npm run test:sim`. Fix what fails.
- [x] Browser (orchestrator): mission furnishings Storybook for `barracks_wing`, gates open and shut; the Mission Map entry (tiles and fog); the plan page; the Jailor effects entry.

**Report.** Everything passes; type-check and lint are clean.

- Unit tests by area: mission 1, directors, Warden and boss script 186; castle map, castle path, gaol yard, plan page and Storybook 162; Jailor fight, doodads, triggers 69 and the courtyard and timeline name 15 (the first group again after the last fixes). `npm run test:sim` 224 (before the last tuning).
- Fixed here: the guard test's wall (sight reads the base grid), gates waiting for structures, the Warden health test (now reads the constants).
- Browser: mission furnishings for `barracks_wing` with gates open and shut, the Mission Map with the four prison missions, the plan page, and the Warden's strip, slam, flick and chain swing in the Jailor effects entry.
- Not done: nobody has played mission 1 live yet; it is with the user.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Step 1 | Contracts, done by the orchestrator |
| 2 | Steps 2, 3, 5, 6 | Independent; disjoint files |
| 3 | Steps 4, 7, 8, 9 | 4 needs 3, 9 needs 2 |
| 4 | Steps 10, 11 | 10 needs 3, 5, 6, 7, 8 |
| 5 | Step 12 | Final verification |

## Agent Instructions

This plan is executed by `/jp-implement-plan` (`.claude/skills/jp-implement-plan/SKILL.md`). The invoking agent is the orchestrator only: it runs ready steps in parallel workers (Sonnet unless the step says `opus`), owns this file, checks each wave and reports to the user. A worker does exactly one step, edits only its step's files, does not edit this file, reports one line per item, and stops without spawning agents.

- Regular steps **do not run Vitest**: write the tests, run ESLint on your own files and `npx tsc --noEmit` when you cross an interface. Only errors in your files are yours. Step 10 is the exception: it may run its own harness and test file while tuning. Keep single runs to about a minute, at most two at a time.
- Step 12 runs the tests. Never `npm run test:all`.
- Do not commit. Do not touch or revert these uncommitted changes of other people: root `AGENTS.md` and `CLAUDE.md`, `AGENTS.md` (the "Two modes" section), `game/units/castStateRing*.ts`, `game/GameRenderer/renderers/{UnitRenderer,castStateRingVisual*}.ts`, Storybook `AGENTS.md`, `storybookEntries.ts`, `entries/realtimeCooldownRingStory.tsx`, `storage/accounts/accounts_index.json`.
- If turn based and real time would behave differently, stop and report it as a question.
- Known failures that are not ours: 3 tests in `themes/svgPalette.test.ts`.
- Useful skills: `map-segments`, `map-design`, `map-doodads`, `missions`, `game-engine`, `creating-an-ability`, `working-on-ai-controllers`, `scoped-testing`, `writing-nested-agents-files`.
