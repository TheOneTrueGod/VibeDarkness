# The Wizard's Tower: two missions

Split mission 023 `wizards_tower` into an east-end mission and a new west-end mission, each with two room puzzles, two seals and the sealed wizard in view. Add his twisted raven familiar. Both lead into the existing boss mission 024 `court_magician_tower`.

**Design source:** `docs/ideas/plans/0018_2026-12-21_wizards-tower-mission.md` (agreed with the user). This plan says how to build it; where the two differ, **Changes from the design** below wins.

Paths are relative to `app/js/games/minion_battles/` unless they start with `app/` or `docs/`. `MISSIONS/` means `storylines/WorldOfDarkness/missions/` and `SEGMENTS/` means `storylines/WorldOfDarkness/MapSegments/castle/`.

## What gets built

**Part 1, the east end** (`wizards_tower`, file 023)
1. The party enters from the wall walk. The wizard stands chained in the great circle, faint and untouchable.
2. **Alchemy lab:** three braces hold the crucible. Only a crystal's ram cracks one. All three cracked breaks the lab seal. From then on he also throws Crystal Ram at the party.
3. **Binding circle:** stand by the seal for one full round while two crystals fire shard rings across it. Breaking it gives him Shard Nova.
4. Each seal plays an echo. After both, he opens his eyes and the mission is won.

**Part 2, the west end** (`wizards_tower_west`, new file 029)
1. The party starts beside the circle. He already has Ram and Nova.
2. **Library:** cross a gap where crystals swap squares on a steady beat, then stand by the seal. Breaking it gives him Rearrange.
3. **Study:** wake four of eight runes in the right order. The answer is a loop, so any starting point works. The ravens shout it, one rune per hit.
4. After both seals and their echoes comes the finale: time stops, heroes trade places with crystals inside the circle, victory. The boss mission is next.

**In both:** a raven keeps climbing out of the circle, with a see-through reflection.

## Changes from the design

- **Sealed floor instead of a wall down the middle.** A Brick wall would hide the wizard. A new terrain type, `SealedFloor`, blocks walking, knockback, blinks and spawning, but not sight, light or shots. It fills the heart of the circle and the far part of the circle. The rest of the far half becomes `Impassable` void, so nothing can spawn or land there. As a result, only channels on the party's own side are visible.
- **His unlocked attacks arrive as short-lived crystals.** He is too far from the rooms to hit anyone from the circle. A crystal rises near a hero, makes one attack and shatters. This also keeps them gentler than in the boss fight.
- **Crystals cast for themselves.** The wizard's own 1401 and 1402 command every crystal on the map. New single-crystal abilities (1408, 1409) let each room's crystals act alone, so no crystal-group concept is needed.
- **The reflection mirrors the raven through its target.** The two are always on opposite sides of the hero they hunt, so each swap puts the raven behind you.

## Map facts (checked against the real segments)

All four rooms load in a 2x2 block of 44 x 44 cells. Global cell = room-local cell, plus 22 cols for the `63_*` rooms and plus 22 rows for the `*_45` rooms. The circle's exact centre is the corner where the four rooms meet: `(880, 880)` px. Distances below run from a cell's centre to that point, in tiles.

**Terrain overrides, in this order:**

| Cells | Part 1 | Part 2 |
|---|---|---|
| Playable half | cols 22-43 | cols 0-21 |
| Playable half, distance < 3.9 | `SealedFloor` | `SealedFloor` |
| Far half, distance < 8 | `SealedFloor`, but Rock pillars stay | same |
| Far half, column beside the line, distance >= 8 | col 21 `Brick` | col 22 `Brick` |
| Rest of the far half | `Impassable` | `Impassable` |
| Library walls (Part 2 only) | - | `Brick`: rows 5 and 9 at cols 9-12; col 9 at rows 1-5; row 9 at cols 1-8 |

With these, every walkable cell of the playable half is reachable from the entry (810 cells in Part 1, 749 in Part 2).

| Thing | Global cells |
|---|---|
| Part 1 entry (existing POI `63_44_entry_east`) | (42, 10) |
| Part 2 entry (new POI `62_45_entry_circle`, local (15, 1)) | (15, 23) |
| Sealed wizard, both parts | exactly (880, 880) px |
| Raven rises at | Part 1 (27, 22); Part 2 (16, 22) |
| Lab seal (crucible pool, locked) | (36, 7) |
| Crucible braces | (33, 5), (33, 9), (39, 8) |
| Lab ram crystals | (30, 7), (36, 11), (42, 6) |
| Binding circle seal | (37, 37) |
| Binding circle nova crystals | (40, 34), (34, 40) |
| Library seal | (6, 6) |
| Library gap (3 rows x 4 cols) | rows 6-8, cols 9-12 |
| Study seal (scrying pool, locked) | (7, 36) |
| Eight runes, symbols 1-8 in order | (4,24), (9,25), (4,31), (10,30), (3,38), (9,41), (14,36), (19,36) |

**Channels** are the diagonal `ShallowWater` lines from each seal to the circle. Each step that needs one derives it from the composed terrain: ShallowWater cells on the diagonal between the two ends. Pools and vats are not part of it.

**Mission Map nodes** (checked against every chapter 3 node and edge): Part 1 `63, 45`; Part 2 `62, 45`; boss `62.5, 44.5`.

## Starting numbers

| Rule | Value |
|---|---|
| Raven | 4 hp at every player count, speed 95, size Small, peck 2 damage every 2 s |
| Raven respawn | 1 round after the last one dies; 1 alive, or 2 with three or more players |
| After a wrong rune answer | next raven within 2 s |
| Waking a rune | 2 s, within 1 tile, drains when left |
| Binding circle seal | 1 round, within 2 tiles, never drains |
| Library seal | 3 s, within 1 tile |
| Lab ram | one crystal every 3.5 s |
| Binding circle nova | the two crystals take turns, one ring every 3 s |
| Library swap | every 3 s: 1 s glide, landing 3 damage within 16 px of the crystal's edge |
| Attacks from the circle | every 1.5 rounds, at one random hero |
| Echo | 4.5 s Time Stop (the engine's limit is 5) |
| Finale | one hero swapped every 0.5 s, 4 s Time Stop |

## Shared names

**Battle variables** (`game/battleVariables.ts`; unset reads 0). Exported from `MISSIONS/castle/wizardsTowerLayout.ts`.

| Constant | Value | Meaning |
|---|---|---|
| `WT_SEALS_BROKEN` | `wt_seals_broken` | Seals broken over both missions, 0-4. Part 2 starts at 2. Drives his chains |
| `WT_UNLOCK_RAM` / `_NOVA` / `_REARRANGE` | `wt_unlock_ram` / `_nova` / `_rearrange` | 1 once he may use it |
| `WT_RUNE_ANSWER` | `wt_rune_answer` | Prefix: `wt_rune_answer_0` to `_3` hold the symbols 1-8 in order, 0 when there is no answer |
| `WT_RUNES_SOLVED` | `wt_runes_solved` | 1 once solved |
| `WT_RUNES_WRONG` | `wt_runes_wrong` | Number of wrong answers |
| `WT_ECHOES_PLAYED` | `wt_echoes_played` | Next echo to play |
| `WT_ENDING_DONE` | `wt_ending_done` | 1 when the closing beat is over; victory waits for it |

**Special tile group ids:** `wt_seal_lab`, `wt_seal_binding`, `wt_seal_library`, `wt_seal_study`, `wt_braces`, `wt_runes`.

## Agent Instructions

- Run this plan with `/jp-implement-plan`; see `.claude/skills/jp-implement-plan/SKILL.md`. The **invoking agent is the orchestrator only**: it runs ready steps in parallel workers (Sonnet unless a step says `opus`), owns this file, checks items off from the workers' reports, checks each wave and reports to the user.
- **Each worker does exactly one step**, edits only that step's files, does **not** edit this plan, reports one line per item, and stops without spawning agents. If another file must change, report it instead of editing it.
- **Skills:** `working-on-minion-battles` for every step. Also `missions`, `map-segments` and `modifying-spawn-definitions` (9, 14, 15, 16); `creating-an-ability` and `working-with-hitboxes` (10, 12); `working-on-ai-controllers` (10, 13); `game-engine` and `time-dilation` (6, 11, 13); `game-object-def-pattern` (1, 3); `minion-battles-assets` (10); `ability-tests` (18); `scoped-testing` (19).
- **Build the engine, not the feature** (`AGENTS.md`). Engine files must not name the Wizard's Tower. Only the `castle/wizardsTower*` files and missions 023 and 029 may.
- **Determinism:** the engine's seeded RNG only, world time for cadences, unit ids (never references) in saved state. The RNG's low bits repeat in short cycles, so make small picks from the high bits, as `pickRearrangeFormation` in `card_defs/14_enemy_court_magician/1401_Rearrange/1401Ability.ts` does.
- **Every new saved field** needs a JSON round trip, and must be left out of the output when unset so old checkpoints keep their shape.
- **Story text** never names an enemy's unit type. Mark new copy `// TODO(story)`, as the existing chapter 3 copy does.
- **Tests:** test mechanics, never authored text or its length. Per step, write the test file but **do not run Vitest**. Run only `npx eslint <your files>`, plus `npx tsc --noEmit` when types cross files, judging only errors in your own files. Between waves the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit`. All tests run once, in Step 19.
- **Commits:** only if the user asks. Then the orchestrator commits by path, as `CLAUDE.md` describes.

## Steps

### Step 1: Special tile groups, symbols and new tile types
Depends on: none
Model: sonnet
Files: `game/specialTiles/SpecialTile.ts`, `game/specialTiles/wakeSpecialTile.ts`, `game/managers/SpecialTileManager.ts`, `storylines/types.ts`, `storylines/specialTileDefs.ts`, `storylines/BaseMissionDef.ts`, `game/triggers/triggerTypes.ts`, `game/triggers/TriggerManager.ts`, `game/triggers/missionConditions.ts`, `game/specialTiles/specialTileGroups.test.ts` (new)

- [ ] Add three optional, saved fields to `SpecialTile` and `SpecialTilePlacement`, and copy them from placement to tile wherever `activationLocked` is copied:
  - `groupId?: string`: names a set of tiles.
  - `symbol?: number`: which glyph a rune carries (1-8).
  - `activation?: Partial<ProximityActivationSpec>`: overrides the def's proximity activation for this tile. `tickProximityActivations` uses `{ ...def.proximityActivation, ...tile.activation }`.
- [ ] Add optional `groupId` to the `specialTilesActiveAtLeast` condition and to the `wakeSpecialTiles` and `extinguishSpecialTiles` trigger actions. When set, only tiles of that group match, on top of the existing `defId` and `region` filters.
- [ ] Export `extinguishTile(tile: SpecialTile, lock: boolean): void` from `wakeSpecialTile.ts`: back to dormant, progress cleared, optionally locked. Make the manager's existing extinguish path use it, so directors can call it too.
- [ ] Add three defs to `specialTileDefs.ts`, each with a `*_TILE_DEFAULTS` placement preset like `CORRUPTED_CRYSTAL_TILE_DEFAULTS`. None gives light, and all start dormant:
  - `Seal` (`SEAL_TILE_DEFAULTS`): a woken seal is a **broken** one. Activation 2 tiles, one round, drain 0. `visibleInDarkness`.
  - `RuneStone` (`RUNE_STONE_TILE_DEFAULTS`): 1 tile, 2 s, default drain. `visibleInDarkness`.
  - `CrucibleBrace` (`CRUCIBLE_BRACE_TILE_DEFAULTS`): no proximity activation, `visibleInDarkness`, and a new def field `wokenByAbilities?: readonly string[]` set to `['1404']`. A woken brace is a **cracked** one. Step 7 reads the field.

Verify: `game/specialTiles/specialTileGroups.test.ts` (group filters on the condition and both actions, the per-tile activation override, JSON round trip, unset fields left out)

### Step 2: Sealed floor and repainting blocked ground
Depends on: none
Model: sonnet
Files: `terrain/TerrainType.ts`, `terrain/terrainLayerOrder.ts`, `terrain/TerrainManager.ts`, `terrain/terrainDescription.ts`, `terrain/mapTools/ascii.ts`, `terrain/segmentPreviewSvg.ts`, `terrain/AGENTS.md`, `app/js/components/minionBattlesHomePage/TerrainEditor/terrainEditorColors.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/terrainStory.tsx`, `terrain/TerrainManager.sealedFloor.test.ts` (new)

- [ ] Append `TerrainType.SealedFloor = 13`. It is not passable and not forced-movement passable, but it does not block projectiles, vision or light. It has no entry hazard, cannot be damaged or grown over, and is not a Rock variant. Runtime only: do not add it to `AUTHORED_TERRAIN_TYPES`.
- [ ] Draw it as its own `hard-edge` layer: dark violet stone, clearly different from Gravel and from void. Fill in every table that must list each terrain type. Follow the type errors, then compare with the files that mention `TerrainType.Flowers`.
- [ ] Add `TerrainManager.replaceFloorTile(col, row, terrainType): boolean`. It works like `convertFloorTile` but also on impassable ground, and still refuses out-of-bounds cells and `Impassable` void. It must use `writeFloorTile` and `notifyNavChanged`, so it is saved in checkpoints and paths update.
- [ ] Describe both in `terrain/AGENTS.md`.

Verify: `terrain/TerrainManager.sealedFloor.test.ts` (walking and forced movement blocked; sight, light and projectiles pass; `replaceFloorTile` opens a sealed cell)

### Step 3: Fixed health and stand-in masters
Depends on: Step 1
Model: sonnet
Files: `game/units/unit_defs/unitDef.ts`, `game/units/boundUnits.ts`, `game/units/enemyHealthScaling.ts` (new), `storylines/BaseMissionDef.ts`, `game/managers/LevelEventManager.ts`, `game/units/components/fusedBodySpawn.ts`, `game/units/components/nodeTreeHooks.ts`, `game/gardenHeart/growGardenTree.ts`, `worldModifiers/WorldModifierRuntime.ts`, `storylines/missionOverview/missionSpawnSummary.ts`, `storylines/missionOverview/placeMissionSpawns.ts`, `game/units/enemyHealthScaling.test.ts` (new)

- [ ] Add `fixedHealth?: boolean` to `UnitDefEntry`: health ignores the number of players.
- [ ] Add `enemyHealthMultiplierFor(characterId: string, playerCount: number): number` in `enemyHealthScaling.ts`. It returns 1 for a `fixedHealth` character, otherwise `getEnemyHealthMultiplier(playerCount)`. Keep it out of `constants/enemyConstants.ts`, which `unitDef.ts` imports.
- [ ] Use it at every place that scales an enemy's health today. Search for `getEnemyHealthMultiplier`; nothing outside `enemyHealthScaling.ts` and tests should call it directly afterwards.
- [ ] Add `standsInFor?: string` to `UnitDefEntry`: this character counts as a living master of that id for bound units. `despawnIfMasterGone` accepts it.

Verify: `game/units/enemyHealthScaling.test.ts` (a normal and a fixed unit at 1 and 4 players; a bound unit survives with only a stand-in master and fades with none)

### Step 4: Shouts and rune glyphs
Depends on: none
Model: sonnet
Files: `game/runes/runeGlyphs.ts` (new), `game/shouts/shoutVfx.ts` (new), `game/shouts/AGENTS.md` (new), `game/effect_defs/shoutEffects.ts` (new), `game/effect_defs/index.ts`, `game/effect_defs/boardPieceEffects.ts`, `game/boardPieces/boardPieceVfx.ts`, `card_defs/18_enemy_chess/1801_BoardMove/1801Ability.test.ts`, `game/shouts/shoutVfx.test.ts` (new)

- [ ] `runeGlyphs.ts`: `RUNE_GLYPH_COUNT = 8` and `runeGlyph(symbol: number): readonly (readonly [number, number][])[]`, the polylines of glyphs 1-8 in a box from -1 to 1. Pure data, no Pixi. They must be easy to tell apart at 24 px, with no two being mirror images or rotations of each other. The plan diagram `wizardsTowerRuneDiagrams.tsx` in `app/js/components/minionBattlesHomePage/Ideas/planDiagrams/` has glyphs to start from.
- [ ] Turn the chess `BoardNotation` effect into a general `Shout` effect with the same rise, pop, fade and `pauseBehaviour: 'hold'`:

  ```ts
  export type ShoutContent = { kind: 'text'; text: string } | { kind: 'rune'; symbol: number };
  export interface ShoutStyle { color: number; glow: number; emphasis?: boolean; durationSec?: number }
  export function spawnShoutVfx(
      engine: ShoutVfxEngine,
      at: { x: number; y: number; radius: number },
      content: ShoutContent,
      style: ShoutStyle,
      delaySec?: number,
  ): void;
  ```

  - `emphasis` is today's bigger capture look. `delaySec` uses `Effect.delay`, and nothing is drawn before it passes.
  - `at` is a point, so a shout can outlive the unit that made it.
- [ ] `spawnBoardNotationVfx` keeps its signature and calls `spawnShoutVfx`. Chess notation must look the same as before. Remove the old effect def and update the chess test's effect type.

Verify: `game/shouts/shoutVfx.test.ts` (content, delay and position), `card_defs/18_enemy_chess/1801_BoardMove/1801Ability.test.ts`

### Step 5: Castle mission builder options
Depends on: none
Model: sonnet
Files: `MISSIONS/castle/castleMission.ts`, `MISSIONS/castle/castleMission.towerOptions.test.ts` (new)

- [ ] `victoryAlsoRequires?: readonly VictoryCondition[]`: added to the automatic victory check, so a closing beat can finish after the last objective completes.
- [ ] `CastlePlacedEnemySpec.position?: { x: number; y: number }` (exact world point, wins over `at`) and `keepOnBlockedGround?: boolean` (skip the move to open ground).
- [ ] `wallCrystalExcludedCells?: readonly GridCell[]`, passed to `castleWallCrystals`, which already accepts excluded cells.
- [ ] Opening enemies use only `enemySpawn` points whose cell is passable on the mission's own terrain, after overrides.
- [ ] `initialBattleVariables?: Readonly<Record<string, number>>`, set in `initializeGameState` **before** `super.initializeGameState`, because directors are created inside it.

Verify: `MISSIONS/castle/castleMission.towerOptions.test.ts`

### Step 6: Ordered activation and respawner directors
Depends on: Step 1
Model: opus (saved puzzle state, seeded picks, and tick-order details that must match on every client)
Files: `game/directors/directorConfig.ts`, `game/directors/AGENTS.md`, `game/directors/orderedActivation/orderedActivationDirector.ts` (new), `game/directors/orderedActivation/sequenceMatch.ts` (new), `game/directors/orderedActivation/orderedActivationDirector.test.ts` (new), `game/directors/respawner/respawnerDirector.ts` (new), `game/directors/respawner/respawnerDirector.test.ts` (new)

- [ ] `sequenceMatch.ts`: `sequenceMatches(answer: readonly number[], given: readonly number[], cyclic: boolean): boolean`. With `cyclic`, any rotation matches, but a reversed order does not. For 5273 it accepts 2735, 7352 and 3527.
- [ ] `orderedActivation` director:

  ```ts
  interface OrderedActivationDirectorConfig {
      type: 'orderedActivation'; id: string;
      tileGroup: string;        // SpecialTile.groupId; each tile has a distinct `symbol`
      length: number;
      cyclic?: boolean;
      answerVariable: string;   // sets `${answerVariable}_0..n` to the symbols
      solvedVariable: string;   // set to 1 when solved
      wrongVariable?: string;   // +1 on each wrong answer
  }
  ```

  - `create` rolls `length` distinct symbols from the group's tiles with the engine RNG and publishes them as battle variables.
  - Each tick it notes newly woken tiles in order (same tick: tile order). It checks **only once `length` tiles are awake**, so nobody can find the answer one rune at a time.
  - Correct: set `solvedVariable`, lock the unwoken tiles, set the answer variables back to 0, and return `'finished'`.
  - Wrong: put the whole group out with `extinguishTile`, clear the entry, raise `wrongVariable`, and show a short red pulse on each tile.
- [ ] `respawner` director:

  ```ts
  interface RespawnerDirectorConfig {
      type: 'respawner'; id: string;
      template: EnemySpawnDef;
      at: { col: number; row: number };
      delayRounds: number;
      firstDelayRounds?: number;           // default delayRounds
      maxAliveByPlayers?: readonly { minPlayers: number; count: number }[];  // default 1
      hurryVariable?: string;              // when this rises, the wait drops to hurrySeconds
      hurrySeconds?: number;
      stopWhenVariable?: string;           // no more spawns once it is >= 1
  }
  ```

  - It tracks its own units by id. The timer runs on world time and starts when a slot is free. It spawns through `spawnUnit` with that function's own nearest-open placement, and plays a soft pulse.
- [ ] Register both in `directorConfig.ts` and add them to the table in `game/directors/AGENTS.md`.

Verify: both new test files (solved by each rotation, wrong order resets, ties, save and restore half way through, delay after death, player counts, hurry, stop)

### Step 7: Charges that hit special tiles
Depends on: Step 1
Model: sonnet
Files: `game/specialTiles/specialTileImpacts.ts` (new), `abilities/CastBehaviours/ChargeBehaviour.ts`, `game/specialTiles/specialTileImpacts.test.ts` (new)

- [ ] `wakeTilesHitBy(engine, abilityId, from, to, radiusPx): SpecialTile[]`: wakes every standing, dormant tile whose def lists `abilityId` in `wokenByAbilities` and whose cell overlaps the swept capsule. It ignores `activationLocked`, which only blocks proximity. It wakes through `wakeSpecialTile`.
- [ ] `ChargeBehaviour` calls it on each lunge tick with the distance covered that tick and the charge's capsule radius. Return early when no tile on the map can be woken by that ability, so ordinary charges cost nothing. The charge is not stopped by the tile.

Verify: `game/specialTiles/specialTileImpacts.test.ts` (a real 1404 cast cracks a brace in its lane, misses one beside it, and a boar charge cracks nothing)

### Step 8: How seals, runes and braces look
Depends on: Step 1, Step 4
Model: sonnet
Files: `game/specialTiles/specialTileLook.ts`, `game/GameRenderer/renderers/SpecialTileRenderer.ts`, `game/GameRenderer/GameRenderer.ts`, `storylines/specialTileHints.ts`, `game/GameRenderer/renderers/runeReadability.ts` (new), `game/GameRenderer/renderers/runeReadability.test.ts` (new)

- [ ] **Seal:** a ring of violet script, bright while whole, cracked and dim once broken.
- [ ] **Brace:** a dark iron strut, with a clear crack and lean once broken.
- [ ] **Rune:** the glyph from `runeGlyph(tile.symbol)`, faint while asleep and bright violet while awake.
- [ ] **Runes hide in light.** `runeReadability(lightLevel: number, awake: boolean): number` gives the glyph's opacity: full in darkness, almost nothing in the middle of a wall crystal's light. An awake rune stays visible as a glow, but its glyph fades the same way. `SpecialTileRenderer.render` takes an optional light lookup that `GameRenderer` passes. Rendering only: no rule may read it.
- [ ] Add a hint for each to `specialTileHints.ts`. The rune hint must not say that order matters or where the answer comes from.

Verify: `game/GameRenderer/renderers/runeReadability.test.ts`

### Step 9: Split the mission and move the map nodes
Depends on: Step 2, Step 5
Model: sonnet
Files: `MISSIONS/castle/wizardsTowerLayout.ts` (new), `MISSIONS/023_wizards_tower.ts`, `MISSIONS/029_wizards_tower_west.ts` (new), `MISSIONS/024_court_magician_tower.ts`, `SEGMENTS/62_45_wizards_study.ts`, `storylines/WorldOfDarkness/WorldOfDarkness.ts`, `storylines/WorldOfDarkness/chapter3Fog.ts`, `app/js/storylines/worldOfDarkness/chapter3.script.ts`, `MISSIONS/castlePath.test.ts`, `MISSIONS/castle/wizardsTowerLayout.test.ts` (new)

- [ ] `wizardsTowerLayout.ts` holds geometry and names only:
  - every constant in **Shared names**, and every cell in **Map facts**, named;
  - `WIZARDS_TOWER_ROOMS` (the four segment ids) and `WIZARDS_TOWER_CENTRE_PX`;
  - `wizardsTowerTerrain(half: 'east' | 'west'): MissionTerrainOverride[]`, following the override table;
  - `sealedHeartCells(half)` (the playable half's cells nearer than 3.9 tiles) and `channelCells(seal: 'lab' | 'binding' | 'library' | 'study')`.
- [ ] Add the POI `62_45_entry_circle` to the study segment: local (15, 1), type `generic`, tag `entry`.
- [ ] Rework 023 and create 029 (`WIZARDS_TOWER_WEST_MISSION_ID = 'wizards_tower_west'`). Both load all four rooms with their half's terrain, keep `disabled: MISSION_MAP_DISABLED` and `spawnPreset: 'castle_explore'`, and have the node positions above. For now each has two temporary reach objectives, at open cells beside its two seals. Steps 15 and 16 replace them.
- [ ] New order: East Wall Walk -> `wizards_tower` -> `wizards_tower_west` -> `court_magician_tower`. Update the victory edges and the chapter's `missionIds`. `storylines/index.ts` finds mission files by itself, so there is nothing to register.
- [ ] Fog: Part 1 reveals `tiles(63, 43, 1, 3)`, Part 2 reveals `tiles(62, 43, 1, 3)`, and the boss mission reveals nothing new. Move the boss node.
- [ ] Copy for both missions in `chapter3.script.ts`: name, description, story lines and these objective labels, used by later steps: `break_lab_seal`, `break_binding_seal`, `break_library_seal`, `break_study_seal`. Part 1's story should let the tower door and the figure in the circle be noticed. Use the design's story: a king who trusted no one.
- [ ] Update `castlePath.test.ts` for the new chain, node positions and objectives.

Verify: `MISSIONS/castlePath.test.ts`, `MISSIONS/castle/wizardsTowerLayout.test.ts` (in each half every open cell is reachable from the entry, no open cell is left in the far half, every named cell stands on open ground except the two pool seals, and runes are at least 4 tiles apart)

### Step 10: The mirror familiar
Depends on: Step 3, Step 4
Model: opus (two linked units, swap and mirrored movement inside the tick, death ordering, and saved links)
Files: `game/units/components/reflection.ts` (new), `game/units/components/reflectionHooks.ts` (new), `game/units/components/shoutOnHit.ts` (new), `game/units/components/shoutOnHitHooks.ts` (new), `game/units/components/unitComponentHooks.ts`, `game/units/unit_defs/unitDef.ts`, `game/units/unit_defs/unitSprites.ts`, `constants/enemyConstants.ts`, `card_defs/14_enemy_court_magician/courtMagicianConstants.ts`, `card_defs/14_enemy_court_magician/1410_Peck/1410Ability.ts` (new), `card_defs/14_enemy_court_magician/1410_Peck/peck.svg` (new), `card_defs/index.ts`, `abilities/AbilityRegistry.ts`, `app/js/games/minion_battles/assets/characters/dark_animals/raven.svg` (new), `game/units/components/mirrorFamiliar.test.ts` (new)

- [ ] **Units.**
  - `familiar_raven` (`ENEMY_FAMILIAR_RAVEN`): `creatureType: 'dark_creature'`, 4 hp, `fixedHealth`, tags `CcImmune` and `BleedImmune`, `flatDamageReductions: [{ amount: 1e9, floor: 1 }]`, AI `hunt`, both components below, and a Bestiary entry whose text does not give the puzzle away.
  - `familiar_raven_reflection`: `ethereal: true`, `displayAlpha: 0.45`, tag `Clone`, the same sprite, AI `boundFixture`, `boundToCharacterId: 'familiar_raven'`, `noSummoningSickness`, Bestiary hidden. `ethereal` is what lets attacks and shots pass through.
- [ ] **`reflection` component**, options `{ reflectionCharacterId: string; offsetTiles: number }`. State: the reflection's unit id and the last seen hp.
  - First tick: spawn the reflection beside the raven.
  - Each tick: move the reflection towards the raven's position mirrored through its nearest living enemy, at no more than 1.5x the raven's speed, clamped to walkable ground. With no enemy, keep `offsetTiles` to the side.
  - When hp has dropped since the last tick and the raven still lives, trade places **once** with `swapUnitPositions` and pulse at both spots, however many hits landed that tick.
  - When the raven starts a cast, the reflection starts the same ability at the same target.
  - On death, remove its own reflection by id. The `boundFixture` rule alone would keep it while a second raven lives.
- [ ] **`shoutOnHit` component**, options `{ provider: string }`, with `registerShoutProvider(id, (unit, hitIndex, engine) => { content: ShoutContent; style: ShoutStyle } | null)`.
  - Every hit removes exactly 1 hp, so the number of hits is the hp lost since the last tick. Count the killing hit in `onDeath`, which must not count it twice.
  - Shouts queue at least 0.7 s apart through `delaySec`, so a flurry can still be read and the fourth shout survives the raven.
- [ ] **Provider `loopSequence`:** reads the answer from the battle variables named by the component's extra option `sequenceVariable`. Each unit starts at a random place in the loop, rolled once and saved, then shouts consecutive symbols. When the answer is unset it shouts a text screech instead. Set the raven's `sequenceVariable` to `'wt_rune_answer'` as a plain string in `enemyConstants.ts` (`FAMILIAR_SHOUT_SEQUENCE_VARIABLE`).
- [ ] **Peck (1410):** a short melee hit, 0.4 s windup, 2 damage, red telegraph, blockable. Follow a simple existing bite such as `0013`.

Verify: `game/units/components/mirrorFamiliar.test.ts` (a 50 damage hit takes 1 hp; stun and knockback do nothing; attacks and projectiles pass through the reflection; a hit swaps; two hits in one tick swap once and shout twice; four hits shout all four symbols in loop order from any start; no answer means a screech; the reflection goes with its own raven when two are alive; save and restore)

### Step 11: Trigger actions for seals, echoes and the finale
Depends on: Step 1, Step 2, Step 3, Step 4
Model: opus (timed actions inside a Time Stop, saved mid-sequence, and orders that must not stall the battle)
Files: `game/triggers/triggerTypes.ts`, `game/triggers/TriggerManager.ts`, `game/triggers/AGENTS.md`, `game/managers/LevelEventManager.ts`, `storylines/missionOverview/missionSpawnSummary.ts`, `storylines/missionOverview/missionStoryOverview.ts`, `game/effect_defs/echoEffects.ts` (new), `game/effect_defs/index.ts`, `game/triggers/sceneActions.test.ts` (new)

- [ ] `{ type: 'paintTerrain'; cells: readonly { col: number; row: number }[]; terrain: TerrainType }`, using `replaceFloorTile`.
- [ ] `{ type: 'addBattleVariable'; variable: string; amount: number }`.
- [ ] `{ type: 'timeStop'; seconds: number }`, through `engine.startTimeStop`, with no one exempt.
- [ ] `{ type: 'swapUnits'; units: TriggerUnitFilter; withUnits: TriggerUnitFilter; region?: rect; intervalSeconds: number }`.
  - Pairs living units in engine order and trades one pair every `intervalSeconds` with `swapUnitPositions` and a pulse. Extra units on either side stay put.
  - It must keep running during a Time Stop, so it counts simulation ticks, not world time. The schedule is saved, as `tileFlickers` is.
- [ ] `{ type: 'playEcho'; echoes: readonly EchoDef[]; counterVariable: string; at: { x: number; y: number } }`. It plays `echoes[counter]`, then raises the counter, so scenes keep story order whichever seal breaks first. Past the end it does nothing.

  ```ts
  interface EchoFigureDef { sprite: string; dx: number; dy: number; faceLeft?: boolean; enterAtSec?: number; tint?: number }
  interface EchoDef { id: string; figures: readonly EchoFigureDef[]; line: string; seconds: number }
  ```

  - It starts a Time Stop of `seconds` and shows the figures as pale, see-through `EchoFigure` effects with the line above them. Effects run on wall time, so they play while the world is stopped, and they hold on a pause.
- [ ] Check that a hero who owes an order when the stop begins does not freeze the scene or the battle. The Crystal Laser (`card_defs/14_enemy_court_magician/1490_CrystalLaser/1490Ability.ts`) already runs inside a Time Stop: follow it.
- [ ] Handle the new actions in both mission overview files, and describe them in `game/triggers/AGENTS.md`.

Verify: `game/triggers/sceneActions.test.ts` (each action; echo order; swaps finishing during a Time Stop; save and restore between two swaps; a battle that carries on normally afterwards)

### Step 12: The sealed wizard and self-acting crystals
Depends on: Step 10
Model: opus (new ability timing on fixtures, and a change to an existing boss's family)
Files: `game/units/unit_defs/unitDef.ts`, `constants/enemyConstants.ts`, `card_defs/14_enemy_court_magician/courtMagicianConstants.ts`, `card_defs/14_enemy_court_magician/1402_ShardNova/1402Ability.ts`, `card_defs/14_enemy_court_magician/1408_CrystalBurst/1408Ability.ts` (new), `card_defs/14_enemy_court_magician/1408_CrystalBurst/crystalBurst.svg` (new), `card_defs/14_enemy_court_magician/1409_CrystalGlide/1409Ability.ts` (new), `card_defs/14_enemy_court_magician/1409_CrystalGlide/crystalGlide.svg` (new), `card_defs/index.ts`, `abilities/AbilityRegistry.ts`, `game/units/unitRenderOptions.ts`, `game/GameRenderer/renderers/unitRenderOptionsVisual.ts`, `game/GameRenderer/renderers/UnitRenderer.ts`, `card_defs/14_enemy_court_magician/sealedMagician.test.ts` (new)

- [ ] **`court_magician_sealed`** (`ENEMY_COURT_MAGICIAN_SEALED`): the magician's sprite, `ethereal`, `displayAlpha: 0.55`, tag `Structure` (so standing on sealed floor never pushes him out), speed 0, AI `boundFixture`, no abilities, `standsInFor: 'court_magician'`, Bestiary hidden.
- [ ] **Chains:** a render option `anchorChains?: { count: number; radiusPx: number; brokenVariable: string }`. Draws `count` taut chains from him to points around the circle, and drops one for each point of the battle variable. Render only. He gets 4 chains and `'wt_seals_broken'`.
- [ ] **Crystal Burst (1408):** one crystal fires its own ring of shards. Share the windup look, ring and `spawnDarkShard` with 1402: move the per-crystal spoke drawing into an exported helper. 1402 must behave and look exactly as before.
- [ ] **Crystal Glide (1409):** one crystal glides to a target point over 1 s in flight, with a 0.4 s warning at the landing spot, then strikes. Build it on `ArrangeBehaviour` with the caster as its only unit; confirm that works for a unit moving itself. Cast payload: `{ strikeRadiusPx: number; damage: number }`, defaulting to the values 1401 uses. `damage: 0` is a harmless move with no red warning.
- [ ] Give `ENEMY_COURT_CRYSTAL` both abilities. Neither may ever be picked by AI (`aiMaxRange: 0` or `canUse: () => false`), so the boss fight does not change.

Verify: `card_defs/14_enemy_court_magician/sealedMagician.test.ts` (crystals live while only the sealed form exists; he cannot be hit or moved; a burst fires one ring; a glide lands and hurts only inside its radius; a harmless glide hurts nobody), `card_defs/14_enemy_court_magician/courtMagician.test.ts`

### Step 13: Crystal directors
Depends on: Step 6, Step 12
Model: opus (cadence, target choice and unit ownership that must match on every client)
Files: `game/directors/courtCrystals/crystalPatternDirector.ts` (new), `game/directors/courtCrystals/crystalAmbushDirector.ts` (new), `game/directors/directorConfig.ts`, `game/directors/AGENTS.md`, `game/directors/courtCrystals/courtCrystalDirectors.test.ts` (new)

- [ ] `crystalPattern` director: spawns its own crystals at `cells` when it is created, and only ever commands those. It casts as `cadenceCastHooks.ts` does: `grantAbilityUses`, then `executeUnitAbility`.

  ```ts
  interface CrystalPatternDirectorConfig {
      type: 'crystalPattern'; id: string;
      cells: readonly { col: number; row: number }[];
      pattern:
          | { kind: 'ram'; intervalSec: number; nearTileGroup?: string; aimRangePx: number }
          | { kind: 'nova'; intervalSec: number }
          | { kind: 'swapSquares'; intervalSec: number; squares: readonly { col: number; row: number }[]; strikeRadiusPx: number; damage: number };
      activeRegion?: { col: number; row: number; width: number; height: number };  // only acts while a hero is inside
      stopWhenVariable?: string;   // the crystals shatter once it is >= 1
  }
  ```

  - **ram:** aims at the hero nearest an unbroken tile of `nearTileGroup`, so waiting by a brace always draws a ram. The crystal nearest that hero goes. If it is out of ram range it first glides closer with a harmless 1409.
  - **nova:** the crystals take turns with 1408.
  - **swapSquares:** the crystals start on the light squares of a checkerboard over `squares` and all move to the dark ones, then back. The rhythm never changes, so it can be learned.
- [ ] `crystalAmbush` director:

  ```ts
  interface CrystalAmbushDirectorConfig {
      type: 'crystalAmbush'; id: string;
      intervalRounds: number;
      attacks: readonly { kind: 'ram' | 'nova' | 'glide'; whenVariable: string }[];
      stopWhenVariable?: string;
  }
  ```

  - Each interval it picks one unlocked attack and one living hero, raises a crystal on open ground 3 to 4 tiles away in clear sight of them, makes that one attack, then lets the crystal expire (`ephemeralExpiryPolicy: 'finishCast'`). `glide` lands on the hero's spot. With nothing unlocked it does nothing and does not save up.
- [ ] Register both and add them to `game/directors/AGENTS.md`.

Verify: `game/directors/courtCrystals/courtCrystalDirectors.test.ts` (each pattern; two directors never command each other's crystals; the region gate; ambush unlocks; stop; save and restore)

### Step 14: The parts both missions share
Depends on: Step 6, Step 9, Step 10, Step 11, Step 12, Step 13
Model: sonnet
Files: `MISSIONS/castle/wizardsTowerCast.ts` (new), `app/js/storylines/worldOfDarkness/chapter3.script.ts`, `MISSIONS/castle/wizardsTowerCast.test.ts` (new)

- [ ] `sealedWizard(): CastlePlacedEnemySpec`: `ENEMY_COURT_MAGICIAN_SEALED` at the exact centre, `keepOnBlockedGround`.
- [ ] `familiarRespawner(half)`: the `respawner` config from **Starting numbers**, with `hurryVariable: WT_RUNES_WRONG` and `stopWhenVariable: WT_ENDING_DONE`.
- [ ] `crystalAttacksFromCircle()`: the `crystalAmbush` config with ram, nova and glide on their unlock variables.
- [ ] `sealBrokenTriggers({ seal, unlock?, echoes, echoAt })`: when that seal's group is awake, in order: raise `WT_SEALS_BROKEN`, set the unlock variable, turn the seal's channel into Gravel with `paintTerrain`, then `playEcho`.
- [ ] `sealObjective(id, label, groupId, markerCell)`: completes on `specialTilesActiveAtLeast` for that group, with an objective marker.
- [ ] Four echoes in the script, two per part, in the design's story order. Part 1 makes the king look careful and the prison look wise. Part 2 shows who it was for. One short line each, using existing human sprites.

Verify: `MISSIONS/castle/wizardsTowerCast.test.ts` (breaking either seal first plays the echoes in the same order, drains only that seal's channel and unlocks only that attack)

### Step 15: Part 1, the east end
Depends on: Step 7, Step 8, Step 14
Model: sonnet
Files: `MISSIONS/023_wizards_tower.ts`, `MISSIONS/023_wizards_tower.test.ts` (new)

- [ ] Place the sealed wizard, the raven, the attacks from the circle, both seals and the three braces.
- [ ] **Lab:** a `crystalPattern` `ram` director with `nearTileGroup: 'wt_braces'`, active only while a hero is in the lab. All three braces cracked wakes the locked lab seal. The crystals shatter when it breaks.
- [ ] **Binding circle:** a `nova` director, active only while a hero is within about 6 tiles of the seal. The crystals shatter when it breaks.
- [ ] Objectives: `break_lab_seal` and `break_binding_seal`, in either order. The lab one shows how many braces are cracked.
- [ ] **Ending:** 1 s of battle time after the second echo ends, he opens his eyes: a message and a soft pulse from the circle. Then set `WT_ENDING_DONE`, which victory waits for (`victoryAlsoRequires`).
- [ ] The raven only screeches here, because no rune answer is ever set.
- [ ] `litWallCrystalsNearEntryTiles`, so the party arrives in light. No `lightWave` action.

Verify: `MISSIONS/023_wizards_tower.test.ts` (starts with him at the centre and no hero able to reach him; rams crack braces and break the seal; victory comes only after the ending; both seal orders win)

### Step 16: Part 2, the west end
Depends on: Step 8, Step 14
Model: opus (the finale moves heroes onto ground that opens the same moment, inside a Time Stop, at the end of the mission)
Files: `MISSIONS/029_wizards_tower_west.ts`, `MISSIONS/029_wizards_tower_west.test.ts` (new)

- [ ] Start with `initialBattleVariables`: two seals broken, Ram and Nova unlocked.
- [ ] **Library:** a `swapSquares` director with 6 crystals over the 12 gap squares, active while a hero is within about 5 tiles of the gap. The seal uses `activation: { radiusTiles: 1, durationSeconds: 3 }`. The crystals shatter when it breaks.
- [ ] **Study:** eight runes and an `orderedActivation` director (`length: 4`, `cyclic: true`). `WT_RUNES_SOLVED` wakes the locked study seal.
- [ ] **Room for the runes:** use `wallCrystalExcludedCells` so no wall crystal is within 3 tiles of a rune. Otherwise, standing by a rune could light a crystal that hides it.
- [ ] No `lightWave` action: it would destroy the ravens before they shout.
- [ ] Six crystals ring the heart of the circle, enough for six heroes.
- [ ] **Finale:** 1 s of battle time after the second echo ends. In this order: tag the heroes `Cutscene`, paint `sealedHeartCells('west')` as Dirt so nobody is stuck in blocked ground, stop time, swap each hero with a crystal in the heart, and finish with `WT_ENDING_DONE`. Crystals sent out to the heroes' old places must not hurt anyone.
  - Check whether the heart's far cells need opening too, so every swapped hero stands on open ground.
  - If the engine already has a fade to black, use it. If not, victory follows directly; report that rather than building one.

Verify: `MISSIONS/029_wizards_tower_west.test.ts` (starts with two seals broken; both rooms can be solved in either order; a wrong rune order resets; after the finale every hero stands on open ground inside the circle, unhurt, and the mission is won; the next mission is the boss)

### Step 17: Storybook page
Depends on: Step 8, Step 10, Step 12
Model: sonnet
Files: `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/wizardsTowerStory.tsx` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`

- [ ] Add a **Wizard's Tower** entry (`wizards-tower`) drawn by the real renderers and effects, never copies: the eight runes asleep and awake; a rune under a light slider; a rune shout and a text shout, replayed; seal and brace, whole and broken; the raven with its reflection; the sealed wizard with 0 to 4 chains broken.
- [ ] Controls: `light`, `broken`, `symbol`. List it under Ability effects.

Verify: `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.test.tsx`

### Step 18: Headless scenario for the rune puzzle
Depends on: Step 6, Step 10
Model: sonnet
Files: `testing/scenarios/general/runePuzzle.ts` (new), `testing/scenarios/registry.ts`

- [ ] One short, deterministic scenario on a tiny map: a hero hits a raven four times, reads the four symbols from the shout effects, wakes those four runes in that order starting from the **second** symbol, and the puzzle is solved. It covers the raven, the shouts, the loop rule and waking by standing near, together.

Verify: `npm run test:sim` (in Step 19)

### Step 19: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9, Step 10, Step 11, Step 12, Step 13, Step 14, Step 15, Step 16, Step 17, Step 18
Model: sonnet
Files: any file above that a failing check points to

- [ ] Run `npm run lint:changed` and `npx tsc --noEmit`.
- [ ] Run every test file named in a `Verify:` line **once**, in a single `npx vitest run --project unit <files>`, together with these existing tests that cover changed code: `game/enemyScalingPlayerCount.test.ts`, `storylines/missionOverview/missionOverview.test.ts`, `game/directors/DirectorManager.test.ts`, `game/directors/chessBoard/chessBoardDirector.test.ts`, `game/triggers/extinguishSpecialTiles.test.ts`, `game/managers/SpecialTileManager.proximityActivation.test.ts`, `storylines/specialTileDefs.test.ts`, `terrain/TerrainRenderer.test.ts`, `terrain/TerrainType.variants.test.ts`, `abilities/templates/ChargeAttack.telegraph.test.ts`, `MISSIONS/castle/castleMission.test.ts`, `MISSIONS/013_court_magician.test.ts`, `MISSIONS/021_chapel_wing.test.ts`. Fix failures, then rerun only the files that failed.
- [ ] Run `npm run test:sim` once. Never `npm run test:all`.
- [ ] Check `/campaign/ideas/storybook/wizards-tower` on the dev server with no console errors: all eight runes can be told apart, and they fade as `light` rises.
- [ ] Leave this checklist for the user, who can play the missions as an admin:
  - Part 1: he is visible from both rooms. A ram can be lured into each brace without a long wait.
  - Part 1: the binding circle can be held for a round by one hero.
  - Part 2: the library gap can be read and crossed. With four players, note whether they queue.
  - Part 2: the runes can be read in the dark, shouts can be read during a fast attack, and a wrong answer is clearly wrong.
  - The raven is a nuisance, not a wall. The attacks from the circle do not overwhelm the puzzles.
  - The finale does not drag, and the boss mission opens afterwards.
  - Both missions are still switched off for players (`MISSION_MAP_DISABLED`). Switch them on **together**, or the boss cannot be reached.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | 1, 2, 4, 5 | Contracts and independent engine pieces |
| 2 | 3, 6, 7, 8, 9 | 3 waits for 1 because both edit `BaseMissionDef.ts`. After 9, both missions can be walked through |
| 3 | 10, 11 | The raven; the trigger actions |
| 4 | 12, 18 | The sealed wizard; the rune puzzle scenario |
| 5 | 13, 17 | Crystal directors; Storybook |
| 6 | 14 | What both missions share |
| 7 | 15, 16 | Part 1 and Part 2, side by side |
| 8 | 19 | Final verification |

To play a finished Part 1 before work starts on Part 2, run Step 15 on its own and hold Step 16.
