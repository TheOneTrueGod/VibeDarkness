# Castle missions

The building blocks every chapter 3 castle mission is made from, so a mission file is a config (rooms, entry, exit, spawn preset, boss) rather than a hand-written mission class. Mission files themselves stay one level up in `missions/` (this folder is not scanned for missions).

| File | Owns |
|------|------|
| `castleMission.ts` | `defineCastleMission` / `CastleMission`: derives the layout, party spawn, objectives, victory check, spawn events, opening enemies and Mission Map node from the config. Also the POI helpers (`castlePoi`, `castlePoiMapPosition` for placing a map node on a POI, room address parsing). |
| `castleSpawnPresets.ts` | The spawn presets (waves per round interval, opening enemies at `enemySpawn` POIs) and the shared spawn helpers first written for East of the Cave (`011` re-exports them). |
| `castleBosses.ts` | Boss setups (units around a centre cell plus their objective): the placeholder Alpha Wolf, the Court Magician (also used by the Chapter 0 test bed, `013`), the Garden Heart, the Jailor and the Fallen King (him alone, either part; the mission brings the objectives). |
| `intakeLayout.ts`, `intakeDoodads.ts` | Mission 1 of the prison wing (`025`): its cells, battle variables, gates and cell releases, and its furniture. |
| `longWalkLayout.ts`, `longWalkDoodads.ts` | Mission 2 (`026`): cells, winches, lamps, traps, gates and packs, and its furniture. |
| `lightsOutLayout.ts`, `lightsOutDoodads.ts`, `gaolLamps.ts` | Mission 3 (`027`): cells and windows, lamps, the bell, the Jailor's round and the husks, and its furniture. `gaolLamps` places the lamps of both. |
| `prisonMissionHarness.ts`, `intakeMissionHarness.ts` | Test only: bots play a whole prison mission. The second adds mission 1's own counts on top. |
| `kingLayout.ts` | The Fallen King's two missions (`016`, `030`): every crystal and named cell, and the directors of both. His numbers are in `card_defs/21_enemy_king/` (see its `AGENTS.md`). Both use `wallCrystals: false` and `castle_scripted`. |
| `roomDoodads.ts` | Furniture of rooms that more than one mission uses: the great hall (`014`, `030`) and the chapel (`021`, `030`). Placed from the room's top-left cell; `keepClear` leaves cells out and caps the run again. |
| `gaolYardLayout.ts`, `gaolYardDoodads.ts` | The gaol yard of the Jailor's fight (`028`): terrain, named cells, its three directors, and its furniture. |

**Wall crystals:** every castle mission places dormant `WallCrystal`s on wall faces at battle start (`castleWallCrystals`: `wallLightSpots` greedy cover over the composed terrain, tuned by `CASTLE_WALL_CRYSTAL_SPOTS` to light ~70% of the floor and leave small dark pockets). Heroes wake one by standing within 2 tiles for 2 s. Override with `wallCrystals: { ... }` or turn off with `wallCrystals: false`. `litWallCrystalsNearEntryTiles: n` starts every crystal within `n` tiles (Chebyshev) of the entry awake, so the party arrives in light (The Overgrown Garden uses 4). `movedWallCrystals: [{ from, to }]` nudges a generated crystal to another wall cell without disturbing the rest; `addedWallCrystals: [cell]` adds one the same way. They are generated, not segment POIs, so they follow the terrain automatically. The hand-written chapter 3 missions (`011_east_of_the_cave`, `012_the_castle_courtyard`) call `castleWallCrystals` themselves in `initializeGameState`; a new hand-written castle mission must do the same.

**Grounded Garden nodes (`groundedNodeTrees`):** the Garden Heart's node kinds (Thornspitter, Pod Mortar, Hive Gourd, Creeper, Gloam Lily; all tagged `UnitTag.GardenNode`) work as ordinary lead-up enemies. Each `CastleGroundedNodeTreeSpec` is `{ at, layout, stemDeath? }`: `at` is a room-addressed POI ref, `layout` is a `GardenNodeSpec[]` as in the Heart's layouts, and a `parent: null` node is **grounded**, its Stem tethered to the ground at `at` instead of to a Heart. Trees are grown at battle start by `growGroundedGardenTree` (after `super.initializeGameState`, before the boss setup), so tag objectives see them from tick 0.
- **Chains:** children hang off a grounded node as off the Heart (`Bud -> Knot -> ground`); put the chain in one layout, with Buds about `3 * CELL_SIZE` apart so each has room.
- **No pass-through damage:** a grounded tree never applies Severance (a killed node costing its parent's health); nothing in it passes damage on. Killing a node frees its children; it never hurts another unit.
- **Stem on death:** the top node's Stem withers (default) or leaves Briar with `stemDeath: 'briar'`. The anchor never burrows: the node's leash is measured from it, and hops stay between the anchor and the party within the leash.
- **Objectives:** pair it with the tag objective blocks (`noLivingUnitWithTag`, `unitsWithTagKilled`, `nearestUnitTag`; see the `missions` skill). The Overgrown Garden (`019`) is the first user.

**Placed enemies (`placedEnemies`):** `{ at, template, stackSize? }[]`: enemies waiting at fixed POI cells at battle start, on top of the preset's opening enemies (moved to open ground if blocked). The Overgrown Garden uses it for the Thornbinders guarding its east cluster. `position` (an exact world point) wins over `at`, and `keepOnBlockedGround` skips the move to open ground.

**Wizard's Tower boss arena:** `sealedCircleTerrain()` (`wizardsTowerLayout.ts`) seals every floor cell outside the great circle (8 tiles) for the boss mission (`024`); `sealCirclePaints(half)` gives the same ground as `paintTerrain` groups, which the finale of `029` uses. Change the arena there and both follow. A boss `poi` may be a fractional cell (`WIZARDS_TOWER_CENTRE_CELL`) to stand on a corner between cells.

## The prison wing

The upper left of the castle (columns 58 to 60, rows 44 to 46) is the Jailor's prison. The room plan is in the header of `MapSegments/castle/index.ts`; the approved design is the Storybook entry `chapter3-jailor-missions` (the game never imports from it). Mission ids are older than the prison.

| Mission | Rooms | State |
|---------|-------|-------|
| `025_barracks_wing`, The Intake | 59_46 intake hall, 60_46 bunkhouse and counting square | Built |
| `026_west_wall_walk`, The Long Walk | 58_45, 58_46 | Built |
| `027_royal_chambers`, Lights Out | 59_45, 60_45 (southern cell block) | Built |
| `028_royal_bedchamber`, the Jailor | 59-60 x 44-45 | Boss fight, see Gaol yard below |

**The Intake:** the party comes up through the bunkhouse (two husks who patrol its whole length), meets one Iron Warden in the counting square and a second at the winch in the hall, and leaves west. From half health the first Warden's call brings husk pairs through the bunkhouse doorways; in the hall pairs come out of opposite pens. Never more than one called pair alive. Rats come in by the entrance behind the party until the portcullis opens, never more than eight alive (`intakeRats`). The square is dark but for the light by its west doorway, and the hall is dark: each room's crystals come on when the party gets into it. The one tutorial is the first chain (`TUTORIAL_CHAINED` in `../../tutorials.ts`). The charge and the trip are the Jailor's surprise: no mission teaches them.

**The Long Walk:** its one new thing is the floor and the walls: arrow slits, plates that set them off and iron rings, which hurt or chain anybody, creatures far more than heroes. Three sets of bars, each held by a winch to be stood at (drain room, lowest open cell, winch room at the top), each with its own objective; the last opens the way out and stops the rats. A first rat shows the first plate and a crowd follows. The Warden's call, or somebody at the last winch, starts rats out of the open cells too. Husks lie in the open cells; an Iron Warden stands at the top of the lane.

**Lights Out:** its one new thing is the bell. The Jailor walks his round behind barred windows (cut with `terrainOverrides`, barred by gates that never open) and walks to his bell to ring it: every lamp but two goes out, the dark hurts heroes only (two cells with a sleeper are never the lit pair), and husks walk out of the north afterwards. The bell waits for a shackle that is being cast or holds somebody, and never lights a cell with an enemy in its doorway. The office winch brings the Head Warden, and from then on the bell reaches the office. Once he falls the party walks to the yard gate and the Jailor opens it (`victoryAlsoRequires`).

**Gates and cells** are directors (`game/directors/gate/`, `game/directors/cellRelease/`), listed in `intakeDirectors()`. A gate is told by a battle variable and drawn by `GateRenderer`; it is not a doodad and is never painted into a room. A cell release lets prisoners out a group at a time and only writes its gates' variables. Doodads stay out of gate cells.

**Where to tune mission 1:**

| What | File |
|------|------|
| The Warden's numbers and pace | `card_defs/12_enemy_warden/wardenConstants.ts` |
| His attack order | `card_defs/12_enemy_warden/wardenScript.ts` |
| Husk pair timings, the rats, pen order, gate and cell positions, where the Wardens and husks stand | `intakeLayout.ts` |
| Wall crystals (every tile of both fights has to be lit once its lights are on) | `intakeLayout.ts` |
| Furniture | `intakeDoodads.ts` |
| Measure it, **only when the user asks** (**mission-playthroughs** skill): bots play the whole mission and report time, damage, chains and quiet stretches | `intakeMission.playthrough.test.ts`, `playIntake` in `intakeMissionHarness.ts` |
| Terrain | the room files in `MapSegments/castle/` |

**Where to tune missions 2 and 3:**

| What | File |
|------|------|
| Winches, lamps, plates and slits, rings, packs and party sizes | `longWalkLayout.ts` |
| Cells, lamps, the Jailor's round and errands, the husks | `lightsOutLayout.ts` |
| What sets things off, objectives, the ending | `026_west_wall_walk.ts`, `027_royal_chambers.ts` (one level up) |
| Arrows, plates, rings and the bell in numbers | `card_defs/20_castle_traps/` |
| Both Wardens | `card_defs/12_enemy_warden/wardenConstants.ts` |
| Furniture | `longWalkDoodads.ts`, `lightsOutDoodads.ts` |
| Measure it, **only when the user asks** (**mission-playthroughs** skill): a mission as a route of steps, played by careful, greedy or running bots | `*.playthrough.test.ts`, `playMission` in `prisonMissionHarness.ts` (its header explains it; the bots are `testing/harness/heroBots.ts`) |

**Gaol yard (`gaolYardLayout.ts`, `028`):** a square yard in the middle of the cell block's four rooms, with everything outside its brick wall sealed. How big it is, how it closes, what its walls shoot and where the rats and posts come up are numbers in `card_defs/19_enemy_jailor/jailorConstants.ts`; the layout reads them, so tune the fight there.
- **Directors:** `closingArea` first (the bars, and the lamps that are the fight's only light), then `arenaFire` and `slowSection`, which read the bars. There are no wall crystals and no waves (`castle_boss_alone`).
- **Floor:** drawn as an ASCII map (`FLOOR`). Flagstones are `Gravel`, which slows heroes, so keep the part inside 16 tiles mostly `Dirt`: that is where heroes have to outrun the bell.
- **Holes in the wall:** cells, the desk and the gate stand on `SealedFloor` recesses, not on brick. Nobody can enter them. Light stops at sealed floor, so only the front tile of a recess is lit.
- **Furniture:** the outer rings are lost as the bars close, so whatever the fight needs is placed by inset (a grate on every side at each size at which rats come out). Things on the floor are not tied to it, so they stay lying behind the bars. `wallCell` / `onWall` / `runOnWall` place a piece on any of the four walls, turned to face the yard.

**Closing beats and starting state:** `victoryAlsoRequires` adds conditions to the automatic victory check, so a scene can finish after the last objective. `initialBattleVariables` are set before directors are created. `wallCrystalExcludedCells` keeps wall crystals off given wall cells. Opening enemies only use `enemySpawn` points the mission's own terrain leaves open.

**Purify objectives (`CorruptedCrystal`):** place `CORRUPTED_CRYSTAL_TILE_DEFAULTS` tiles via `specialTiles` and pair them with `allSpecialTilesActive` / `specialTilesActive`. Heroes purify one by standing within 2 tiles for a round; progress keeps when they step away (`drainPerSecond: 0`). It gives no light. Wall crystals never land on a cell a configured special tile already uses. The Kennels (`018`) is the first user.

**Pickups (`Apple`):** the same proximity activation as a corrupted crystal, on a short timer (`APPLE_ACTIVATION`: within 1 tile for 2 s, progress kept). Its def sets `hiddenWhenActive`, so a picked apple draws nothing and has no hint, but stays in the engine awake: `allSpecialTilesActive` / `specialTilesActive` count it as collected. A new pickup is a def with `proximityActivation` and `hiddenWhenActive`, plus a look and hint. Pick the Orchard (`questMissions/quest_castle_orchard.ts`) puts one on every fully ringed fruit tree (`ringedCells`).

**Map doodads (`doodads`):** flavour pictures on mission-global cells (see `game/doodads/AGENTS.md`). The Kennels puts a `KennelCage` on each Brick hut.

**Timed spawn sequences (`storylines/spawnSequence.ts`):** `spawnSequence({ id, startWhen, beats })` turns beats (spawns N seconds after a start condition) into mission triggers, and `spawnLanes(lanes, clusters, gap)` runs the same clusters through several spawn rects at staggered offsets. Pass `sequence.triggers` as `triggers`; `sequence.finished` (a `battleVariableAtLeast` on the beat counter) completes a "survive the horde" objective once the last beat is in. The Crossroads (`014`) is the first user: a horde through the great hall's three doors once the party enters it.

**`castle_scripted` preset:** no waves and no opening: the mission brings its own spawn events (`levelEvents`, often gated on `triggers`) and waiting enemies (`placedEnemies`). `wolfDenSpawn(count)` is a wolf stack out of the nearest dark wolf den (`enemySpawn` POIs tagged `CASTLE_WOLF_DEN_TAG`, e.g. the kennel yard's three dens; a lit den is skipped). The Kennels uses both, stepping its den waves down with `specialTilesActiveAtLeast` triggers as crystals are purified.

**`castle_garden` preset:** `castle_standard`'s waves and opening, with the per-round road swarmling as a stack of `SWARMLING_STACK_SIZE` (2) instead of a lone one; wolves already come as stacks of 2. Built from `roadDarknessWave({ swarmlingStackSize })`, whose default is unchanged.

Mission POIs (`entry` / `exit` / `boss` / `explore` tags, `enemySpawn`) live in the castle segments under `MapSegments/castle/`. Map positions come from `chapter3Map.ts`.

Quest missions use the same preset from `questMissions/` (e.g. `quest_castle_*` for Raid the Larder and Forage the Garden): their own `missionId`, `mapNode: null` (no campaign map node; the quest bank is the node), copy and `postMissionStory` from `quests.script.ts`. A room list must fill its bounding box: an empty layout slot composes as open Grass.
