# The Wizard's Tower: two missions

> **Completed 2026-12-21.** All 19 steps are built. Nothing is committed, and both missions are still switched off (`MISSION_MAP_DISABLED`). Three failing tests remain (one unit, two sim), all older than this work; see the Step 19 notes. Still to do: play both missions in the live app, replace the `TODO(story)` placeholder text, then switch both missions on together. Possible follow-ups: the three older failures, and the `courtMagicianConstants.ts` import cycle.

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

- [x] Add three optional, saved fields to `SpecialTile` and `SpecialTilePlacement`, and copy them from placement to tile wherever `activationLocked` is copied:
  - Done: `groupId`, `symbol` and `activation` are on `SpecialTile` and `SpecialTilePlacement`, saved only when set. `activation` only applies to defs that already have proximity activation.
  - `groupId?: string`: names a set of tiles.
  - `symbol?: number`: which glyph a rune carries (1-8).
  - `activation?: Partial<ProximityActivationSpec>`: overrides the def's proximity activation for this tile. `tickProximityActivations` uses `{ ...def.proximityActivation, ...tile.activation }`.
- [x] Add optional `groupId` to the `specialTilesActiveAtLeast` condition and to the `wakeSpecialTiles` and `extinguishSpecialTiles` trigger actions. When set, only tiles of that group match, on top of the existing `defId` and `region` filters.
  - Done: `groupId` filters the `specialTilesActiveAtLeast` condition and the wake and extinguish actions.
- [x] Export `extinguishTile(tile: SpecialTile, lock: boolean): void` from `wakeSpecialTile.ts`: back to dormant, progress cleared, optionally locked. Make the manager's existing extinguish path use it, so directors can call it too.
  - Done: `extinguishTile(tile, lock)` exported. The existing path was in `LevelEventManager.ts`, not the tile manager; the orchestrator moved it onto the helper.
- [x] Add three defs to `specialTileDefs.ts`, each with a `*_TILE_DEFAULTS` placement preset like `CORRUPTED_CRYSTAL_TILE_DEFAULTS`. None gives light, and all start dormant:
  - Done: `Seal`, `RuneStone` and `CrucibleBrace` defs with their `*_TILE_DEFAULTS`, and the `wokenByAbilities` def field.
  - `Seal` (`SEAL_TILE_DEFAULTS`): a woken seal is a **broken** one. Activation 2 tiles, one round, drain 0. `visibleInDarkness`.
  - `RuneStone` (`RUNE_STONE_TILE_DEFAULTS`): 1 tile, 2 s, default drain. `visibleInDarkness`.
  - `CrucibleBrace` (`CRUCIBLE_BRACE_TILE_DEFAULTS`): no proximity activation, `visibleInDarkness`, and a new def field `wokenByAbilities?: readonly string[]` set to `['1404']`. A woken brace is a **cracked** one. Step 7 reads the field.

Verify: `game/specialTiles/specialTileGroups.test.ts` (group filters on the condition and both actions, the per-tile activation override, JSON round trip, unset fields left out)

**Notes from the work:**
- Braces must be placed with `CRUCIBLE_BRACE_TILE_DEFAULTS`: it sets `dormant: true`, because a brace has no proximity activation to start it dormant.
- The three defs carry placeholder SVG images; Step 8 draws them properly, including `specialTileLook.ts` and the hints.

### Step 2: Sealed floor and repainting blocked ground
Depends on: none
Model: sonnet
Files: `terrain/TerrainType.ts`, `terrain/terrainLayerOrder.ts`, `terrain/TerrainManager.ts`, `terrain/terrainDescription.ts`, `terrain/mapTools/ascii.ts`, `terrain/segmentPreviewSvg.ts`, `terrain/AGENTS.md`, `app/js/components/minionBattlesHomePage/TerrainEditor/terrainEditorColors.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/terrainStory.tsx`, `terrain/TerrainManager.sealedFloor.test.ts` (new)

- [x] Append `TerrainType.SealedFloor = 13`. It is not passable and not forced-movement passable, but it does not block projectiles, vision or light. It has no entry hazard, cannot be damaged or grown over, and is not a Rock variant. Runtime only: do not add it to `AUTHORED_TERRAIN_TYPES`.
  - Done: `TerrainType.SealedFloor = 13` blocks walking and forced movement; sight, light and shots cross it. Runtime only.
- [x] Draw it as its own `hard-edge` layer: dark violet stone, clearly different from Gravel and from void. Fill in every table that must list each terrain type. Follow the type errors, then compare with the files that mention `TerrainType.Flowers`.
  - Done: Own `hard-edge` layer, flat dark violet, between Gravel and Rock so Rock pillars paint over it; ascii `^`, preview, editor colours and a "Sealed floor" Storybook layout (`terrain?layout=sealed`).
- [x] Add `TerrainManager.replaceFloorTile(col, row, terrainType): boolean`. It works like `convertFloorTile` but also on impassable ground, and still refuses out-of-bounds cells and `Impassable` void. It must use `writeFloorTile` and `notifyNavChanged`, so it is saved in checkpoints and paths update.
  - Done: `TerrainManager.replaceFloorTile` works on impassable ground; refuses off-grid cells, `Impassable` void and unchanged tiles.
- [x] Describe both in `terrain/AGENTS.md`.
  - Done: Both are described in `terrain/AGENTS.md`.

Verify: `terrain/TerrainManager.sealedFloor.test.ts` (walking and forced movement blocked; sight, light and projectiles pass; `replaceFloorTile` opens a sealed cell)

**Notes from the work:**
- Added beyond the items: terrain property `unalterable`, set on SealedFloor. Without it, rock-raising abilities could turn sealed floor into Rock and then into walkable Gravel.
- Orchestrator fix outside the file list: SealedFloor joined the terrain that thorns and brambles cannot be laid on (`game/terrainEffects/terrainEffectDefs.ts`).
- Existing behaviour, left alone: `createOrMarkRock` can raise rock over in-bounds `Impassable` void. The far half's void is behind sealed floor or Brick, so it cannot connect to the playable half by itself.

### Step 3: Fixed health and stand-in masters
Depends on: Step 1
Model: sonnet
Files: `game/units/unit_defs/unitDef.ts`, `game/units/boundUnits.ts`, `game/units/enemyHealthScaling.ts` (new), `storylines/BaseMissionDef.ts`, `game/managers/LevelEventManager.ts`, `game/units/components/fusedBodySpawn.ts`, `game/units/components/nodeTreeHooks.ts`, `game/gardenHeart/growGardenTree.ts`, `worldModifiers/WorldModifierRuntime.ts`, `storylines/missionOverview/missionSpawnSummary.ts`, `storylines/missionOverview/placeMissionSpawns.ts`, `game/units/enemyHealthScaling.test.ts` (new)

- [x] Add `fixedHealth?: boolean` to `UnitDefEntry`: health ignores the number of players.
  - Done: `fixedHealth` on `UnitDefEntry`.
- [x] Add `enemyHealthMultiplierFor(characterId: string, playerCount: number): number` in `enemyHealthScaling.ts`. It returns 1 for a `fixedHealth` character, otherwise `getEnemyHealthMultiplier(playerCount)`. Keep it out of `constants/enemyConstants.ts`, which `unitDef.ts` imports.
  - Done: `enemyHealthMultiplierFor` in `game/units/enemyHealthScaling.ts`.
- [x] Use it at every place that scales an enemy's health today. Search for `getEnemyHealthMultiplier`; nothing outside `enemyHealthScaling.ts` and tests should call it directly afterwards.
  - Done: All eight scaling sites use it; nothing else outside tests calls `getEnemyHealthMultiplier`.
- [x] Add `standsInFor?: string` to `UnitDefEntry`: this character counts as a living master of that id for bound units. `despawnIfMasterGone` accepts it.
  - Done: `standsInFor` on `UnitDefEntry`; `despawnIfMasterGone` accepts a living stand-in on the same team.

Verify: `game/units/enemyHealthScaling.test.ts` (a normal and a fixed unit at 1 and 4 players; a bound unit survives with only a stand-in master and fades with none)

**Notes from the work:**
- `standsInFor` only affects the fade check. `getBoundUnits` is unchanged, so a stand-in does not command bound units.
- `scaledFusedBodyHp` gained an optional third argument, `characterId`.

### Step 4: Shouts and rune glyphs
Depends on: none
Model: sonnet
Files: `game/runes/runeGlyphs.ts` (new), `game/shouts/shoutVfx.ts` (new), `game/shouts/AGENTS.md` (new), `game/effect_defs/shoutEffects.ts` (new), `game/effect_defs/index.ts`, `game/effect_defs/boardPieceEffects.ts`, `game/boardPieces/boardPieceVfx.ts`, `card_defs/18_enemy_chess/1801_BoardMove/1801Ability.test.ts`, `game/shouts/shoutVfx.test.ts` (new)

- [x] `runeGlyphs.ts`: `RUNE_GLYPH_COUNT = 8` and `runeGlyph(symbol: number): readonly (readonly [number, number][])[]`, the polylines of glyphs 1-8 in a box from -1 to 1. Pure data, no Pixi. They must be easy to tell apart at 24 px, with no two being mirror images or rotations of each other. The plan diagram `wizardsTowerRuneDiagrams.tsx` in `app/js/components/minionBattlesHomePage/Ideas/planDiagrams/` has glyphs to start from.
  - Done: `runeGlyphs.ts` holds eight glyphs scaled from the plan diagram; an unknown symbol returns `[]`.
- [x] Turn the chess `BoardNotation` effect into a general `Shout` effect with the same rise, pop, fade and `pauseBehaviour: 'hold'`:
  - Done: General `Shout` effect in `effect_defs/shoutEffects.ts`, spawned by `spawnShoutVfx`; empty text spawns nothing.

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
- [x] `spawnBoardNotationVfx` keeps its signature and calls `spawnShoutVfx`. Chess notation must look the same as before. Remove the old effect def and update the chess test's effect type.
  - Done: `spawnBoardNotationVfx` calls `spawnShoutVfx` with the same sizes, colours and timing; the `BoardNotation` def is gone.

Verify: `game/shouts/shoutVfx.test.ts` (content, delay and position), `card_defs/18_enemy_chess/1801_BoardMove/1801Ability.test.ts`

**Notes from the work:**
- Effect type is `SHOUT_EFFECT_TYPE = 'Shout'`, with data `ShoutData` (`{ content, color, glow, emphasis }`).
- Glyph legibility at 24 px still has to be seen on screen (Step 17 and Step 19).

### Step 5: Castle mission builder options
Depends on: none
Model: sonnet
Files: `MISSIONS/castle/castleMission.ts`, `MISSIONS/castle/castleMission.towerOptions.test.ts` (new)

- [x] `victoryAlsoRequires?: readonly VictoryCondition[]`: added to the automatic victory check, so a closing beat can finish after the last objective completes.
  - Done: `victoryAlsoRequires` conditions are appended to the automatic victory check.
- [x] `CastlePlacedEnemySpec.position?: { x: number; y: number }` (exact world point, wins over `at`) and `keepOnBlockedGround?: boolean` (skip the move to open ground).
  - Done: `position` wins over `at` (now optional); `keepOnBlockedGround` skips the move to open ground.
- [x] `wallCrystalExcludedCells?: readonly GridCell[]`, passed to `castleWallCrystals`, which already accepts excluded cells.
  - Done: `wallCrystalExcludedCells` is passed to `castleWallCrystals`, as global wall cells.
- [x] Opening enemies use only `enemySpawn` points whose cell is passable on the mission's own terrain, after overrides.
  - Done: Opening enemies are filtered to passable `enemySpawn` cells on the battle grid, overrides included.
- [x] `initialBattleVariables?: Readonly<Record<string, number>>`, set in `initializeGameState` **before** `super.initializeGameState`, because directors are created inside it.
  - Done: `initialBattleVariables` are set before `super.initializeGameState`.

Verify: `MISSIONS/castle/castleMission.towerOptions.test.ts`

**Notes from the work:**
- A placed enemy with neither `at` nor `position` throws when the mission is defined.
- The test checks a kept enemy right after initialization only; staying put on later ticks relies on the `Structure` tag (Step 12).

### Step 6: Ordered activation and respawner directors
Depends on: Step 1
Model: opus (saved puzzle state, seeded picks, and tick-order details that must match on every client)
Files: `game/directors/directorConfig.ts`, `game/directors/AGENTS.md`, `game/directors/orderedActivation/orderedActivationDirector.ts` (new), `game/directors/orderedActivation/sequenceMatch.ts` (new), `game/directors/orderedActivation/orderedActivationDirector.test.ts` (new), `game/directors/respawner/respawnerDirector.ts` (new), `game/directors/respawner/respawnerDirector.test.ts` (new)

- [x] `sequenceMatch.ts`: `sequenceMatches(answer: readonly number[], given: readonly number[], cyclic: boolean): boolean`. With `cyclic`, any rotation matches, but a reversed order does not. For 5273 it accepts 2735, 7352 and 3527.
  - Done: `sequenceMatches` accepts any rotation when cyclic, never a reversal or another length.
- [x] `orderedActivation` director:
  - Done: `orderedActivation`: rolls from the high bits of a 16-bit draw, checks only once `length` tiles are awake, then solves and locks, or resets with a red pulse.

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
- [x] `respawner` director:
  - Done: `respawner`: tracks its own units by id on one world-time timer; spawns with `nearestOpenTo` placement and a soft violet pulse.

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
- [x] Register both in `directorConfig.ts` and add them to the table in `game/directors/AGENTS.md`.
  - Done: Both registered in `directorConfig.ts` and listed in `game/directors/AGENTS.md`.

Verify: both new test files (solved by each rotation, wrong order resets, ties, save and restore half way through, delay after death, player counts, hurry, stop)

**Notes from the work:**
- Uses Step 3's `enemyHealthMultiplierFor`, so a `fixedHealth` unit keeps its health.
- Two free slots fill one after the other, `delayRounds` apart: with three or more players the second raven comes a round after the first.
- A hurry only shortens a wait that is already running. A wrong answer while the most ravens allowed are alive is not saved for the next death.
- `hurrySeconds` defaults to 2. If no tile near `at` is open it tries again after 1 s.
- `orderedActivation` throws at mission start if the group has fewer distinct symbols than `length`.
- After a wrong answer, a hero still standing by a rune starts waking it again at once, and it becomes the first symbol of the next try. On the playtest list.
- `firstDelayRounds` defaults to `delayRounds`, so the first raven comes after 1 round unless Step 14 sets it.

### Step 7: Charges that hit special tiles
Depends on: Step 1
Model: sonnet
Files: `game/specialTiles/specialTileImpacts.ts` (new), `abilities/CastBehaviours/ChargeBehaviour.ts`, `game/specialTiles/specialTileImpacts.test.ts` (new)

- [x] `wakeTilesHitBy(engine, abilityId, from, to, radiusPx): SpecialTile[]`: wakes every standing, dormant tile whose def lists `abilityId` in `wokenByAbilities` and whose cell overlaps the swept capsule. It ignores `activationLocked`, which only blocks proximity. It wakes through `wakeSpecialTile`.
  - Done: `wakeTilesHitBy` in `game/specialTiles/specialTileImpacts.ts`; ignores `activationLocked`, returns the tiles it woke, and returns early when no tile can be woken by the ability.
- [x] `ChargeBehaviour` calls it on each lunge tick with the distance covered that tick and the charge's capsule radius. Return early when no tile on the map can be woken by that ability, so ordinary charges cost nothing. The charge is not stopped by the tile.
  - Done: `ChargeBehaviour` calls it each lunge tick with that tick's segment and the capsule radius. The tile does not stop the charge.

Verify: `game/specialTiles/specialTileImpacts.test.ts` (a real 1404 cast cracks a brace in its lane, misses one beside it, and a boar charge cracks nothing)

**Notes from the work:**
- On a charge that stops at its first hit, the sweep ends at the contact point, not at the end of the planned segment.
- A charge whose hit was blocked still cracks a brace it reaches that tick.

### Step 8: How seals, runes and braces look
Depends on: Step 1, Step 4
Model: sonnet
Files: `game/specialTiles/specialTileLook.ts`, `game/GameRenderer/renderers/SpecialTileRenderer.ts`, `game/GameRenderer/GameRenderer.ts`, `storylines/specialTileHints.ts`, `game/GameRenderer/renderers/runeReadability.ts` (new), `game/GameRenderer/renderers/runeReadability.test.ts` (new)

- [x] **Seal:** a ring of violet script, bright while whole, cracked and dim once broken.
  - Done: Seal: a ring of violet script, dim with a jagged crack once broken; same shapes in battle and in the UI icon.
- [x] **Brace:** a dark iron strut, with a clear crack and lean once broken.
  - Done: Brace: a dark iron strut with a centre band; cracked, the top half leans off with an ember-coloured crack.
- [x] **Rune:** the glyph from `runeGlyph(tile.symbol)`, faint while asleep and bright violet while awake.
  - Done: Rune: a dark slab with the tile's glyph, faint violet asleep, bright with a glow awake.
- [x] **Runes hide in light.** `runeReadability(lightLevel: number, awake: boolean): number` gives the glyph's opacity: full in darkness, almost nothing in the middle of a wall crystal's light. An awake rune stays visible as a glow, but its glyph fades the same way. `SpecialTileRenderer.render` takes an optional light lookup that `GameRenderer` passes. Rendering only: no rule may read it.
  - Done: `runeReadability` gives 1 (awake) or 0.6 (asleep) in darkness, falling to 6% of that at a wall crystal's light. `GameRenderer` passes `engine.getLightAt`; no rule reads it.
- [x] Add a hint for each to `specialTileHints.ts`. The rune hint must not say that order matters or where the answer comes from.
  - Done: Hints for all three; the rune hint mentions neither order nor the ravens.

Verify: `game/GameRenderer/renderers/runeReadability.test.ts`

**Notes from the work:**
- The rune's UI icon (Terrain Details) shows anonymous scratches on purpose, so the panel cannot reveal a mark that light is hiding.
- For Step 17: the light slider can drive the third argument (`lightAt`) of `SpecialTileRenderer.render`.
- Orchestrator fix: a locked seal (lab, study) hints "Standing near it does nothing yet." instead of telling players to stand by it.

### Step 9: Split the mission and move the map nodes
Depends on: Step 2, Step 5
Model: sonnet
Files: `MISSIONS/castle/wizardsTowerLayout.ts` (new), `MISSIONS/023_wizards_tower.ts`, `MISSIONS/029_wizards_tower_west.ts` (new), `MISSIONS/024_court_magician_tower.ts`, `SEGMENTS/62_45_wizards_study.ts`, `storylines/WorldOfDarkness/WorldOfDarkness.ts`, `storylines/WorldOfDarkness/chapter3Fog.ts`, `app/js/storylines/worldOfDarkness/chapter3.script.ts`, `MISSIONS/castlePath.test.ts`, `MISSIONS/castle/wizardsTowerLayout.test.ts` (new)

- [x] `wizardsTowerLayout.ts` holds geometry and names only:
  - Done: `wizardsTowerLayout.ts` holds the names, cells, `wizardsTowerTerrain`, `sealedHeartCells` and `channelCells`.
  - every constant in **Shared names**, and every cell in **Map facts**, named;
  - `WIZARDS_TOWER_ROOMS` (the four segment ids) and `WIZARDS_TOWER_CENTRE_PX`;
  - `wizardsTowerTerrain(half: 'east' | 'west'): MissionTerrainOverride[]`, following the override table;
  - `sealedHeartCells(half)` (the playable half's cells nearer than 3.9 tiles) and `channelCells(seal: 'lab' | 'binding' | 'library' | 'study')`.
- [x] Add the POI `62_45_entry_circle` to the study segment: local (15, 1), type `generic`, tag `entry`.
  - Done: POI `62_45_entry_circle` at local (15, 1), `generic`, tag `entry`.
- [x] Rework 023 and create 029 (`WIZARDS_TOWER_WEST_MISSION_ID = 'wizards_tower_west'`). Both load all four rooms with their half's terrain, keep `disabled: MISSION_MAP_DISABLED` and `spawnPreset: 'castle_explore'`, and have the node positions above. For now each has two temporary reach objectives, at open cells beside its two seals. Steps 15 and 16 replace them.
  - Done: 023 reworked and 029 created with all four rooms, each half's terrain, two temporary reach objectives, still `MISSION_MAP_DISABLED`.
- [x] New order: East Wall Walk -> `wizards_tower` -> `wizards_tower_west` -> `court_magician_tower`. Update the victory edges and the chapter's `missionIds`. `storylines/index.ts` finds mission files by itself, so there is nothing to register.
  - Done: East Wall Walk -> `wizards_tower` -> `wizards_tower_west` -> `court_magician_tower`, in the victory edges and `missionIds`.
- [x] Fog: Part 1 reveals `tiles(63, 43, 1, 3)`, Part 2 reveals `tiles(62, 43, 1, 3)`, and the boss mission reveals nothing new. Move the boss node.
  - Done: Part 1 reveals `tiles(63, 43, 1, 3)`, Part 2 `tiles(62, 43, 1, 3)`; the boss node is at `62.5, 44.5`.
- [x] Copy for both missions in `chapter3.script.ts`: name, description, story lines and these objective labels, used by later steps: `break_lab_seal`, `break_binding_seal`, `break_library_seal`, `break_study_seal`. Part 1's story should let the tower door and the figure in the circle be noticed. Use the design's story: a king who trusted no one.
  - Done: Copy for both missions with the four `break_*_seal` labels, marked `// TODO(story)`. Part 2 is named "The Western Rooms".
- [x] Update `castlePath.test.ts` for the new chain, node positions and objectives.
  - Done: `castlePath.test.ts` updated.

Verify: `MISSIONS/castlePath.test.ts`, `MISSIONS/castle/wizardsTowerLayout.test.ts` (in each half every open cell is reachable from the entry, no open cell is left in the far half, every named cell stands on open ground except the two pool seals, and runes are at least 4 tiles apart)

**Notes from the work:**
- Checked by script against the real segments: 810 open cells in the east half and 749 in the west, all reachable from each entry.
- Change: the boss mission's fog entry is `tiles(62, 44, 2, 2)`, not empty, because `missionMapFog.test.ts` needs every node to reveal its own spot. Parts 1 and 2 already reveal those tiles, so it shows nothing new.
- Names: groups are `WT_GROUP_*`; cells are `WT_FAMILIAR_CELLS`, `WT_LAB_SEAL_CELL`, `WT_CRUCIBLE_BRACE_CELLS`, `WT_LAB_RAM_CRYSTAL_CELLS`, `WT_BINDING_SEAL_CELL`, `WT_BINDING_NOVA_CRYSTAL_CELLS`, `WT_LIBRARY_SEAL_CELL`, `WT_LIBRARY_GAP`, `WT_STUDY_SEAL_CELL`, `WT_RUNE_CELLS` (index 0 is symbol 1).
- `channelCells` leaves out the seal's own cell and the pool or ring water beside it. The library channel skips (9, 9), which is now a wall.
- Orchestrator: `castlePath.test.ts` no longer needs the two missions' objectives to be reach objectives. Its "opening enemies on open ground" test will meet the sealed wizard, who stands on sealed floor on purpose, once Steps 15 and 16 place him, so it now accepts enemies on sealed floor.

### Step 10: The mirror familiar
Depends on: Step 3, Step 4
Model: opus (two linked units, swap and mirrored movement inside the tick, death ordering, and saved links)
Files: `game/units/components/reflection.ts` (new), `game/units/components/reflectionHooks.ts` (new), `game/units/components/shoutOnHit.ts` (new), `game/units/components/shoutOnHitHooks.ts` (new), `game/units/components/unitComponentHooks.ts`, `game/units/unit_defs/unitDef.ts`, `game/units/unit_defs/unitSprites.ts`, `constants/enemyConstants.ts`, `card_defs/14_enemy_court_magician/courtMagicianConstants.ts`, `card_defs/14_enemy_court_magician/1410_Peck/1410Ability.ts` (new), `card_defs/14_enemy_court_magician/1410_Peck/peck.svg` (new), `card_defs/index.ts`, `abilities/AbilityRegistry.ts`, `app/js/games/minion_battles/assets/characters/dark_animals/raven.svg` (new), `game/units/components/mirrorFamiliar.test.ts` (new)

- [x] **Units.**
  - Done: `familiar_raven` (shown as "Twisted Raven") and `familiar_raven_reflection` as specified, with new `raven.svg` art.
  - `familiar_raven` (`ENEMY_FAMILIAR_RAVEN`): `creatureType: 'dark_creature'`, 4 hp, `fixedHealth`, tags `CcImmune` and `BleedImmune`, `flatDamageReductions: [{ amount: 1e9, floor: 1 }]`, AI `hunt`, both components below, and a Bestiary entry whose text does not give the puzzle away.
  - `familiar_raven_reflection`: `ethereal: true`, `displayAlpha: 0.45`, tag `Clone`, the same sprite, AI `boundFixture`, `boundToCharacterId: 'familiar_raven'`, `noSummoningSickness`, Bestiary hidden. `ethereal` is what lets attacks and shots pass through.
- [x] **`reflection` component**, options `{ reflectionCharacterId: string; offsetTiles: number }`. State: the reflection's unit id and the last seen hp.
  - Done: `reflection`: the spawn, mirrored glide, one swap per tick with pulses, joined casts, and removal by id on death. It walks round walls, so a swap never puts the raven inside one.
  - First tick: spawn the reflection beside the raven.
  - Each tick: move the reflection towards the raven's position mirrored through its nearest living enemy, at no more than 1.5x the raven's speed, clamped to walkable ground. With no enemy, keep `offsetTiles` to the side.
  - When hp has dropped since the last tick and the raven still lives, trade places **once** with `swapUnitPositions` and pulse at both spots, however many hits landed that tick.
  - When the raven starts a cast, the reflection starts the same ability at the same target.
  - On death, remove its own reflection by id. The `boundFixture` rule alone would keep it while a second raven lives.
- [x] **`shoutOnHit` component**, options `{ provider: string }`, with `registerShoutProvider(id, (unit, hitIndex, engine) => { content: ShoutContent; style: ShoutStyle } | null)`.
  - Done: `shoutOnHit` and `registerShoutProvider`; the killing hit is counted once, in `onDeath`; shouts are 0.7 s apart.
  - Every hit removes exactly 1 hp, so the number of hits is the hp lost since the last tick. Count the killing hit in `onDeath`, which must not count it twice.
  - Shouts queue at least 0.7 s apart through `delaySec`, so a flurry can still be read and the fourth shout survives the raven.
- [x] **Provider `loopSequence`:** reads the answer from the battle variables named by the component's extra option `sequenceVariable`. Each unit starts at a random place in the loop, rolled once and saved, then shouts consecutive symbols. When the answer is unset it shouts a text screech instead. Set the raven's `sequenceVariable` to `'wt_rune_answer'` as a plain string in `enemyConstants.ts` (`FAMILIAR_SHOUT_SEQUENCE_VARIABLE`).
  - Done: `loopSequence` reads `<prefix>_0`, `_1` and so on up to the first 0. The start is rolled once, on the first rune shout, and saved. With no answer it screeches.
- [x] **Peck (1410):** a short melee hit, 0.4 s windup, 2 damage, red telegraph, blockable. Follow a simple existing bite such as `0013`.
  - Done: Peck (1410) uses the same builder as `0013`: 0.4 s windup, 2 damage, one peck every 2 s.

Verify: `game/units/components/mirrorFamiliar.test.ts` (a 50 damage hit takes 1 hp; stun and knockback do nothing; attacks and projectiles pass through the reflection; a hit swaps; two hits in one tick swap once and shout twice; four hits shout all four symbols in loop order from any start; no answer means a screech; the reflection goes with its own raven when two are alive; save and restore)

**Notes from the work:**
- Options added: `reflection.pulseColors`; `shoutOnHit.sequenceVariable`, `emptyText` and `style`. New ids `PECK_ABILITY_ID`, `FAMILIAR_RAVEN_ID` and `FAMILIAR_RAVEN_REFLECTION_ID` are in `courtMagicianConstants.ts`.
- A shout rises where the raven has just landed, not where it was hit.
- Both bodies peck for real damage, so a hero between them can take 2 + 2.
- Limit: `fixedHealth` only turns off player-count scaling. Darkness Strength packages and the host's Darkness Upgrades can still raise the raven above 4 hp; it then takes more hits and the loop repeats. Left as it is.
- For headless tests: a battle with no living hero counts as lost after its first tick, so always place one.

### Step 11: Trigger actions for seals, echoes and the finale
Depends on: Step 1, Step 2, Step 3, Step 4
Model: opus (timed actions inside a Time Stop, saved mid-sequence, and orders that must not stall the battle)
Files: `game/triggers/triggerTypes.ts`, `game/triggers/TriggerManager.ts`, `game/triggers/AGENTS.md`, `game/managers/LevelEventManager.ts`, `storylines/missionOverview/missionSpawnSummary.ts`, `storylines/missionOverview/missionStoryOverview.ts`, `game/effect_defs/echoEffects.ts` (new), `game/effect_defs/index.ts`, `game/triggers/sceneActions.test.ts` (new)

- [x] `{ type: 'paintTerrain'; cells: readonly { col: number; row: number }[]; terrain: TerrainType }`, using `replaceFloorTile`.
  - Done: `paintTerrain` uses `replaceFloorTile`; void and off-grid cells are left alone.
- [x] `{ type: 'addBattleVariable'; variable: string; amount: number }`.
  - Done: `addBattleVariable` adds `amount`; an unset variable counts from 0.
- [x] `{ type: 'timeStop'; seconds: number }`, through `engine.startTimeStop`, with no one exempt.
  - Done: `timeStop` calls `engine.startTimeStop` with nobody exempt.
- [x] `{ type: 'swapUnits'; units: TriggerUnitFilter; withUnits: TriggerUnitFilter; region?: rect; intervalSeconds: number }`.
  - Done: `swapUnits` fixes its pairs when the action runs and trades them on simulation ticks, so it runs through a Time Stop. The schedule is saved as `unitSwaps`.
  - Pairs living units in engine order and trades one pair every `intervalSeconds` with `swapUnitPositions` and a pulse. Extra units on either side stay put.
  - It must keep running during a Time Stop, so it counts simulation ticks, not world time. The schedule is saved, as `tileFlickers` is.
- [x] `{ type: 'playEcho'; echoes: readonly EchoDef[]; counterVariable: string; at: { x: number; y: number } }`. It plays `echoes[counter]`, then raises the counter, so scenes keep story order whichever seal breaks first. Past the end it does nothing.
  - Done: `playEcho` plays the next echo with the new `EchoFigure` and `EchoLine` effects and a Time Stop.

  ```ts
  interface EchoFigureDef { sprite: string; dx: number; dy: number; faceLeft?: boolean; enterAtSec?: number; tint?: number }
  interface EchoDef { id: string; figures: readonly EchoFigureDef[]; line: string; seconds: number }
  ```

  - It starts a Time Stop of `seconds` and shows the figures as pale, see-through `EchoFigure` effects with the line above them. Effects run on wall time, so they play while the world is stopped, and they hold on a pause.
- [x] Check that a hero who owes an order when the stop begins does not freeze the scene or the battle. The Crystal Laser (`card_defs/14_enemy_court_magician/1490_CrystalLaser/1490Ability.ts`) already runs inside a Time Stop: follow it.
  - Done: Nothing stalls: a hero who becomes free on the tick a scene starts still answers one order prompt, and the order is kept until time resumes. Covered by a test.
- [x] Handle the new actions in both mission overview files, and describe them in `game/triggers/AGENTS.md`.
  - Done: Both overview files handle the actions; `game/triggers/AGENTS.md` has a "Staged scenes" section.

Verify: `game/triggers/sceneActions.test.ts` (each action; echo order; swaps finishing during a Time Stop; save and restore between two swaps; a battle that carries on normally afterwards)

**Notes from the work:**
- Finale order: put `timeStop` before `swapUnits` in the same action list.
- `triggerFired.afterSeconds` is world time, which stands still during a stop. A trigger that runs after an echo or the finale needs only a small `afterSeconds`, counted from when time resumes.
- The first swap comes one interval after the action starts. An interval of 0 trades everyone at once. `region` narrows only `withUnits`. A pair that loses a member before its turn is skipped.
- `EchoFigureDef.sprite` is a key of `UNIT_SPRITE_URLS`; a missing one draws a plain silhouette. Both seal triggers of a mission must share one `echoes` list and one `counterVariable`.
- Limits: two seals broken on the same tick would play their echoes on top of each other. A player who rejoins mid-scene sees only the rest of the stop.
- To see on screen: echo size and opacity, `faceLeft`, and whether the line reads in a dark room.

### Step 12: The sealed wizard and self-acting crystals
Depends on: Step 10
Model: opus (new ability timing on fixtures, and a change to an existing boss's family)
Files: `game/units/unit_defs/unitDef.ts`, `constants/enemyConstants.ts`, `card_defs/14_enemy_court_magician/courtMagicianConstants.ts`, `card_defs/14_enemy_court_magician/1402_ShardNova/1402Ability.ts`, `card_defs/14_enemy_court_magician/1408_CrystalBurst/1408Ability.ts` (new), `card_defs/14_enemy_court_magician/1408_CrystalBurst/crystalBurst.svg` (new), `card_defs/14_enemy_court_magician/1409_CrystalGlide/1409Ability.ts` (new), `card_defs/14_enemy_court_magician/1409_CrystalGlide/crystalGlide.svg` (new), `card_defs/index.ts`, `abilities/AbilityRegistry.ts`, `game/units/unitRenderOptions.ts`, `game/GameRenderer/renderers/unitRenderOptionsVisual.ts`, `game/GameRenderer/renderers/UnitRenderer.ts`, `card_defs/14_enemy_court_magician/sealedMagician.test.ts` (new)

- [x] **`court_magician_sealed`** (`ENEMY_COURT_MAGICIAN_SEALED`): the magician's sprite, `ethereal`, `displayAlpha: 0.55`, tag `Structure` (so standing on sealed floor never pushes him out), speed 0, AI `boundFixture`, no abilities, `standsInFor: 'court_magician'`, Bestiary hidden.
  - Done: `court_magician_sealed` as specified, also `fixedHealth`; placeholder name "Bound Figure", since story text must not name an enemy's type.
- [x] **Chains:** a render option `anchorChains?: { count: number; radiusPx: number; brokenVariable: string }`. Draws `count` taut chains from him to points around the circle, and drops one for each point of the battle variable. Render only. He gets 4 chains and `'wt_seals_broken'`.
  - Done: `anchorChains` render option. Four chains, 180 px long, on the diagonals; they break NE, SE, SW, NW, so Part 1 loses the two east ones whichever seal goes first. Variable: `SEALED_MAGICIAN_BROKEN_VARIABLE`.
- [x] **Crystal Burst (1408):** one crystal fires its own ring of shards. Share the windup look, ring and `spawnDarkShard` with 1402: move the per-crystal spoke drawing into an exported helper. 1402 must behave and look exactly as before.
  - Done: Crystal Burst (1408) shares `burstShardRing` and `drawShardSpokes` with 1402; `spawnDarkShard` takes an optional ability to credit.
- [x] **Crystal Glide (1409):** one crystal glides to a target point over 1 s in flight, with a 0.4 s warning at the landing spot, then strikes. Build it on `ArrangeBehaviour` with the caster as its only unit; confirm that works for a unit moving itself. Cast payload: `{ strikeRadiusPx: number; damage: number }`, defaulting to the values 1401 uses. `damage: 0` is a harmless move with no red warning.
  - Done: Crystal Glide (1409) on `ArrangeBehaviour` with the caster as its only unit; `damage: 0` gives a small puff, no warning, no damage.
- [x] Give `ENEMY_COURT_CRYSTAL` both abilities. Neither may ever be picked by AI (`aiMaxRange: 0` or `canUse: () => false`), so the boss fight does not change.
  - Done: `ENEMY_COURT_CRYSTAL` carries both; `canUse: () => false` and AI range 0.

Verify: `card_defs/14_enemy_court_magician/sealedMagician.test.ts` (crystals live while only the sealed form exists; he cannot be hit or moved; a burst fires one ring; a glide lands and hurts only inside its radius; a harmless glide hurts nobody), `card_defs/14_enemy_court_magician/courtMagician.test.ts`

**Notes from the work:**
- For Step 13, casting: `grantAbilityUses(crystal, id, 1)`, then `executeUnitAbility`. 1408 takes no targets; 1409 takes one `pixel` target.
- For Step 13, the strike: call `setCrystalGlideStrike(crystal, { strikeRadiusPx, damage })` right after casting 1409; it returns false if the cast was refused. The radius is from the crystal's centre, so "16 px from its edge" is `crystal.radius + 16`.
- For Step 13, timing: a glide lands at 1.4 s and the cast ends at 1.6 s. A burst fires at 1.1 s and ends at about 1.7 s.
- A glide's landing spot moves to the nearest walkable cell when the cast starts, so for the finale the heart must be Dirt before anything glides there.
- To see on screen: chain length and readability, and the two new icons.
- Orchestrator fix: he would have been hidden wherever the circle was dark. New unit field `visibleInDarkness` (always seen, not drawn fainter in the dark; display only), set on him. Files: `unitDef.ts`, `Unit.ts`, `game/visibility/teamPerception.ts` and its test, `UnitRenderer.ts`.

### Step 13: Crystal directors
Depends on: Step 6, Step 12
Model: opus (cadence, target choice and unit ownership that must match on every client)
Files: `game/directors/courtCrystals/crystalPatternDirector.ts` (new), `game/directors/courtCrystals/crystalAmbushDirector.ts` (new), `game/directors/directorConfig.ts`, `game/directors/AGENTS.md`, `game/directors/courtCrystals/courtCrystalDirectors.test.ts` (new)

- [x] `crystalPattern` director: spawns its own crystals at `cells` when it is created, and only ever commands those. It casts as `cadenceCastHooks.ts` does: `grantAbilityUses`, then `executeUnitAbility`.
  - Done: `crystalPattern`: raises its own crystals at `cells`, commands only those by id; ram, nova and swapSquares, region gate and stop as specified.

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
- [x] `crystalAmbush` director:
  - Done: `crystalAmbush`: picks an unlocked attack, a living hero and a cell from the high bits of the RNG, raises a crystal 3 to 4 tiles away with an open line, attacks once, then the crystal expires.

  ```ts
  interface CrystalAmbushDirectorConfig {
      type: 'crystalAmbush'; id: string;
      intervalRounds: number;
      attacks: readonly { kind: 'ram' | 'nova' | 'glide'; whenVariable: string }[];
      stopWhenVariable?: string;
  }
  ```

  - Each interval it picks one unlocked attack and one living hero, raises a crystal on open ground 3 to 4 tiles away in clear sight of them, makes that one attack, then lets the crystal expire (`ephemeralExpiryPolicy: 'finishCast'`). `glide` lands on the hero's spot. With nothing unlocked it does nothing and does not save up.
- [x] Register both and add them to `game/directors/AGENTS.md`.
  - Done: Both registered and listed in `game/directors/AGENTS.md`.

Verify: `game/directors/courtCrystals/courtCrystalDirectors.test.ts` (each pattern; two directors never command each other's crystals; the region gate; ambush unlocks; stop; save and restore)

**Notes from the work:**
- For Step 16, `strikeRadiusPx` is from the crystal's centre, so the plan's "16 px from the crystal's edge" is 28 (a dark crystal's radius is 12).
- For Step 16, `swapSquares`: pass the six light squares as `cells` and all 12 gap squares as `squares`, row by row. The nth light and nth dark squares are partners. A start cell with no partner throws at mission start. Keep `intervalSec` above 1.6 s.
- For Step 15, ram: `aimRangePx` is how close a crystal must be before it rams, capped at the ram's reach (272 px). From further away it first glides closer. Only heroes inside `activeRegion` are targeted.
- The beat keeps running while the region is empty, so stepping in and out never shifts the rhythm; the first attack after entering can come at once, with its normal windup.
- Pattern crystals need the sealed wizard (or another master) alive or they fade. Ambush crystals do not.
- Pattern crystals aim dead straight (`moveJitter = 0.5`); otherwise each would carry a fixed aim error for life. Ambush crystals keep the normal error, which is gentler.
- The ambush timer restarts while nothing is unlocked, so the first attack comes a full interval after the first unlock.
- Shared helpers live at the bottom of `crystalPatternDirector.ts`.

### Step 14: The parts both missions share
Depends on: Step 6, Step 9, Step 10, Step 11, Step 12, Step 13
Model: sonnet
Files: `MISSIONS/castle/wizardsTowerCast.ts` (new), `app/js/storylines/worldOfDarkness/chapter3.script.ts`, `MISSIONS/castle/wizardsTowerCast.test.ts` (new)

- [x] `sealedWizard(): CastlePlacedEnemySpec`: `ENEMY_COURT_MAGICIAN_SEALED` at the exact centre, `keepOnBlockedGround`.
  - Done: `sealedWizard()` at `WIZARDS_TOWER_CENTRE_PX`, kept on blocked ground.
- [x] `familiarRespawner(half)`: the `respawner` config from **Starting numbers**, with `hurryVariable: WT_RUNES_WRONG` and `stopWhenVariable: WT_ENDING_DONE`.
  - Done: `familiarRespawner(half)` with the starting numbers; the first raven also comes after 1 round.
- [x] `crystalAttacksFromCircle()`: the `crystalAmbush` config with ram, nova and glide on their unlock variables.
  - Done: `crystalAttacksFromCircle()`: every 1.5 rounds, ram, nova and glide on their unlock variables; stops on `WT_ENDING_DONE`.
- [x] `sealBrokenTriggers({ seal, unlock?, echoes, echoAt })`: when that seal's group is awake, in order: raise `WT_SEALS_BROKEN`, set the unlock variable, turn the seal's channel into Gravel with `paintTerrain`, then `playEcho`.
  - Done: `sealBrokenTriggers` returns one trigger, `wt_seal_broken_<seal>`: count the seal, unlock, paint the channel, play the echo.
- [x] `sealObjective(id, label, groupId, markerCell)`: completes on `specialTilesActiveAtLeast` for that group, with an objective marker.
  - Done: `sealObjective` completes on the seal's group, with a position marker that also shows off-screen.
- [x] Four echoes in the script, two per part, in the design's story order. Part 1 makes the king look careful and the prison look wise. Part 2 shows who it was for. One short line each, using existing human sprites.
  - Done: `WIZARDS_TOWER_ECHOES.east` and `.west` in the script, 4.5 s each, marked `// TODO(story)`.

Verify: `MISSIONS/castle/wizardsTowerCast.test.ts` (breaking either seal first plays the echoes in the same order, drains only that seal's channel and unlocks only that attack)

**Notes from the work:**
- `echoAt` is in world px and should be close to the seal, since the camera may not show the circle. Figures stand 44 px either side of it, with the line above.
- Place seal tiles with `SEAL_TILE_DEFAULTS` and their `WT_GROUP_SEAL_*` group id. Both seals of a mission must be given the same echo list.
- The mission tests are the first run of the respawner and ambush configs.
- The game has no human king sprite, so the echoes use `chess_king` for the king and `court_magician` for the mage, both tinted pale. To see on screen.

### Step 15: Part 1, the east end
Depends on: Step 7, Step 8, Step 14
Model: sonnet
Files: `MISSIONS/023_wizards_tower.ts`, `MISSIONS/023_wizards_tower.test.ts` (new), `app/js/storylines/worldOfDarkness/chapter3.script.ts` (added: the ending's message needs a line)

- [x] Place the sealed wizard, the raven, the attacks from the circle, both seals and the three braces.
  - Done: The wizard, the raven, the attacks from the circle, both seals (the lab one locked) and the three braces are placed.
- [x] **Lab:** a `crystalPattern` `ram` director with `nearTileGroup: 'wt_braces'`, active only while a hero is in the lab. All three braces cracked wakes the locked lab seal. The crystals shatter when it breaks.
  - Done: A `ram` director over the north-east room; three cracked braces wake the lab seal through `wt_braces_cracked`; the crystals shatter on `WT_UNLOCK_RAM`.
- [x] **Binding circle:** a `nova` director, active only while a hero is within about 6 tiles of the seal. The crystals shatter when it breaks.
  - Done: A `nova` director active in the 13x13 square round the seal; the crystals shatter on `WT_UNLOCK_NOVA`.
- [x] Objectives: `break_lab_seal` and `break_binding_seal`, in either order. The lab one shows how many braces are cracked.
  - Done: Both seals in either order; the lab one shows "(n/3)" cracked braces.
- [x] **Ending:** 1 s of battle time after the second echo ends, he opens his eyes: a message and a soft pulse from the circle. Then set `WT_ENDING_DONE`, which victory waits for (`victoryAlsoRequires`).
  - Done: A chat line and a pulse from the circle 1 s after the second echo; `WT_ENDING_DONE` follows 1.5 s later, and victory waits for it.
- [x] The raven only screeches here, because no rune answer is ever set.
  - Done: No rune answer is ever set.
- [x] `litWallCrystalsNearEntryTiles`, so the party arrives in light. No `lightWave` action.
  - Done: `litWallCrystalsNearEntryTiles: 4`; no `lightWave`.

Verify: `MISSIONS/023_wizards_tower.test.ts` (starts with him at the centre and no hero able to reach him; rams crack braces and break the seal; victory comes only after the ending; both seal orders win)

**Notes from the work:**
- Orchestrator: no trigger action could draw the ending's pulse, so a general `pulse` action was added (`triggerTypes.ts`, `TriggerManager.ts`, `missionSpawnSummary.ts`, `game/triggers/AGENTS.md`, a case in `sceneActions.test.ts`).
- Added: 1.5 s between his eyes opening and victory, so the line and pulse can be seen. The plan gave no gap.
- The line is `WIZARDS_TOWER_EYES_OPEN_LINE` in the script, marked `// TODO(story)`.
- "In the lab" is the whole north-east room, and the party's entry is inside it, so rams can start about 3.5 s into the mission. On the playtest list.
- Ram `aimRangePx` is 180, so the lane carries on past the hero to the brace behind.

### Step 16: Part 2, the west end
Depends on: Step 8, Step 14
Model: opus (the finale moves heroes onto ground that opens the same moment, inside a Time Stop, at the end of the mission)
Files: `MISSIONS/029_wizards_tower_west.ts`, `MISSIONS/029_wizards_tower_west.test.ts` (new)

- [x] Start with `initialBattleVariables`: two seals broken, Ram and Nova unlocked.
  - Done: Starts with two seals broken, Ram and Nova unlocked.
- [x] **Library:** a `swapSquares` director with 6 crystals over the 12 gap squares, active while a hero is within about 5 tiles of the gap. The seal uses `activation: { radiusTiles: 1, durationSeconds: 3 }`. The crystals shatter when it breaks.
  - Done: Library: 6 crystals over the 12 gap squares every 3 s, 3 damage within 28 px of a crystal's centre, active within 5 tiles of the gap. The seal takes 3 s within 1 tile. The crystals stop on `WT_UNLOCK_REARRANGE`.
- [x] **Study:** eight runes and an `orderedActivation` director (`length: 4`, `cyclic: true`). `WT_RUNES_SOLVED` wakes the locked study seal.
  - Done: Study: eight runes, the `orderedActivation` director, and a trigger on `WT_RUNES_SOLVED` that wakes the locked seal.
- [x] **Room for the runes:** use `wallCrystalExcludedCells` so no wall crystal is within 3 tiles of a rune. Otherwise, standing by a rune could light a crystal that hides it.
  - Done: No wall crystal within 3 tiles of a rune; in the built map the nearest is 5 tiles away.
- [x] No `lightWave` action: it would destroy the ravens before they shout.
  - Done: No `lightWave`, with a warning in the file header.
- [x] Six crystals ring the heart of the circle, enough for six heroes.
  - Done: Six crystals ring him at 2.75 tiles. Nothing commands them, so they never attack.
- [x] **Finale:** 1 s of battle time after the second echo ends. In this order: tag the heroes `Cutscene`, paint `sealedHeartCells('west')` as Dirt so nobody is stuck in blocked ground, stop time, swap each hero with a crystal in the heart, and finish with `WT_ENDING_DONE`. Crystals sent out to the heroes' old places must not hurt anyone.
  - Done: Finale in the plan's order, 1 s after the second echo. The far cells do need opening, so both halves of the heart become Dirt.
  - Check whether the heart's far cells need opening too, so every swapped hero stands on open ground.
  - If the engine already has a fade to black, use it. If not, victory follows directly; report that rather than building one.

Verify: `MISSIONS/029_wizards_tower_west.test.ts` (starts with two seals broken; both rooms can be solved in either order; a wrong rune order resets; after the finale every hero stands on open ground inside the circle, unhurt, and the mission is won; the next mission is the boss)

**Notes from the work:**
- `WT_ENDING_DONE` is set by a second trigger 0.05 s after time resumes; in the same action list, victory would have come before the swaps.
- The engine has no fade to black a mission can use, so victory follows directly.
- Played by a throwaway script on the real mission with 1 hero (library first) and 6 heroes (study first): both won, a wrong order reset the runes, and every hero ended unhurt on open ground in the circle.
- Orchestrator: the tests of Steps 14 and 15 now pass the terrain to `prepareForNewGame`, as the live game does; without it `paintTerrain` does nothing.
- For the playtest: a solo finale has about 3.5 s with nothing moving after its one swap; a hero caught mid-dash may slide in the last ticks before victory; the heart crystals are hard to see in the dark; the party arrives with no lit wall crystals.

### Step 17: Storybook page
Depends on: Step 8, Step 10, Step 12
Model: sonnet
Files: `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/wizardsTowerStory.tsx` (new), `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.ts`, `app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`

- [x] Add a **Wizard's Tower** entry (`wizards-tower`) drawn by the real renderers and effects, never copies: the eight runes asleep and awake; a rune under a light slider; a rune shout and a text shout, replayed; seal and brace, whole and broken; the raven with its reflection; the sealed wizard with 0 to 4 chains broken.
  - Done: `wizards-tower` entry with the real tile renderer, shout and pulse effects, `renderUnit` and `syncAnchorChains`: runes asleep and awake, one rune under the light slider, both shouts looping, seal and brace, the raven with its reflection, and the bound wizard at 0 to 4 broken chains.
- [x] Controls: `light`, `broken`, `symbol`. List it under Ability effects.
  - Done: Controls `light`, `broken` and `symbol`; listed under Ability effects; `AGENTS.md` updated.

Verify: `app/js/components/minionBattlesHomePage/Ideas/storybook/storybookEntries.test.tsx`

**Notes from the work:**
- Checked in the browser: all panels draw, the glyphs look distinct, and the chains drop NE, SE, SW, NW. The only console errors were HTTP 500s with the PHP server not running.
- The raven demo circles and swaps on a timer: it shows the look, not the real component's movement.
- The light slider changes only the glyph. How hidden a rune is in a lit room still needs a playtest.
- At true scale the bound wizard is small and faint beside his 180 px chains. On the playtest list.

### Step 18: Headless scenario for the rune puzzle
Depends on: Step 6, Step 10
Model: sonnet
Files: `testing/scenarios/general/runePuzzle.ts` (new), `testing/scenarios/registry.ts`

- [x] One short, deterministic scenario on a tiny map: a hero hits a raven four times, reads the four symbols from the shout effects, wakes those four runes in that order starting from the **second** symbol, and the puzzle is solved. It covers the raven, the shouts, the loop rule and waking by standing near, together.
  - Done: `rune_puzzle_from_shouts` on a 22x12 map with eight rune stones, in a new `Puzzles` group on the Ability Test page.

Verify: `npm run test:sim` (in Step 19)

**Notes from the work:**
- The hits are scripted, one per second and credited to the hero, and the hero is placed beside each stone rather than walked there. The raven, shouts, director and waking are the real ones.
- If starting from the second symbol would give exactly the published order, it starts from the third, so the any-starting-point rule is always tested.

### Step 19: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9, Step 10, Step 11, Step 12, Step 13, Step 14, Step 15, Step 16, Step 17, Step 18
Model: sonnet
Files: any file above that a failing check points to

- [x] Run `npm run lint:changed` and `npx tsc --noEmit`.
  - Done: Both exit clean. One lint warning, the unused `CAMPSITE_CH3_CROSSROADS` in `castlePath.test.ts`, was there before this work.
- [x] Run every test file named in a `Verify:` line **once**, in a single `npx vitest run --project unit <files>`, together with these existing tests that cover changed code: `game/enemyScalingPlayerCount.test.ts`, `storylines/missionOverview/missionOverview.test.ts`, `game/directors/DirectorManager.test.ts`, `game/directors/chessBoard/chessBoardDirector.test.ts`, `game/triggers/extinguishSpecialTiles.test.ts`, `game/managers/SpecialTileManager.proximityActivation.test.ts`, `storylines/specialTileDefs.test.ts`, `terrain/TerrainRenderer.test.ts`, `terrain/TerrainType.variants.test.ts`, `abilities/templates/ChargeAttack.telegraph.test.ts`, `MISSIONS/castle/castleMission.test.ts`, `MISSIONS/013_court_magician.test.ts`, `MISSIONS/021_chapel_wing.test.ts`, `ui/components/CharacterEditor/MissionMap/missionMapFog.test.ts` (added after Step 9), `game/triggers/TriggerManager.test.ts` and `storylines/missionOverview/missionStoryOverview.test.ts` (added after Step 11), `game/visibility/teamPerception.test.ts`, `game/unitRenderOptions.test.ts` and `game/units/unit_defs/unitDefRegistry.test.ts` (added after Step 12). Fix failures, then rerun only the files that failed.
  - Done: First run: 476 of 494 passed (40 files, 6 with failures). After fixes, the 6 failing files and 2 related ones were rerun: 81 of 82 passed. The one left is older than this work (see notes). The other 34 files were not rerun after the fixes.
- [x] Run `npm run test:sim` once. Never `npm run test:all`.
  - Done: 219 of 221 passed, both before and after the ram fix. `rune_puzzle_from_shouts` passes. The two failures are older than this work (see notes).
- [x] Check `/campaign/ideas/storybook/wizards-tower` on the dev server with no console errors: all eight runes can be told apart, and they fade as `light` rises.
  - Done: Viewed before the Step 19 fixes, none of which touch this page: the eight runes are distinct and fade as `light` rises. The only console errors were `/api/account/me` 500s (PHP was not running) and dev server WebSocket failures.
- [x] Leave this checklist for the user, who can play the missions as an admin:
  - Done: Handed to the user in the final report. Nobody has played either mission in the live app yet.
  - Part 1: he is visible from both rooms. A ram can be lured into each brace without a long wait.
  - Part 1: the binding circle can be held for a round by one hero.
  - Part 2: the library gap can be read and crossed. With four players, note whether they queue.
  - Part 2: the runes can be read in the dark, shouts can be read during a fast attack, and a wrong answer is clearly wrong.
  - The raven is a nuisance, not a wall. The attacks from the circle do not overwhelm the puzzles.
  - The finale does not drag, and the boss mission opens afterwards.
  - Both missions are still switched off for players (`MISSION_MAP_DISABLED`). Switch them on **together**, or the boss cannot be reached.

**Notes from the work:**
- Bug found and fixed: in the lab, a crystal ram could clip a wall corner, stop short and repeat forever, so the third brace could not be cracked that way. `isOpenLine` in `crystalPatternDirector.ts` now sweeps the path the ram really travels; the crystal glides to a clear spot first.
- Test-only fixes: `courtCrystalDirectors.test.ts`, `specialTileImpacts.test.ts`, `specialTileGroups.test.ts`, `storybookEntries.test.tsx`, `023_wizards_tower.test.ts`, `wizardsTowerCast.test.ts`.
- Older failure: `castlePath.test.ts` expects the training campsite to restore 50 hunger, but `CAMPSITE_HUNGER_RECOVERY` is already 20 at `e3bf6e47`.
- Older failures: sim `pet_displacement_strike_clones_hunt` and `pet_displacement_clone_finishes_cast`. Commit `6e4bdecc` made the clone last 1.5 rounds and the scenarios' time limits were not raised. This cause was read from the history, not proven by a run.
- Older import cycle, not changed: loading `courtMagicianConstants.ts` before anything else leaves the magician's abilities unregistered. The missions, the storyline index, `enemyConstants.ts` and `GameEngine.ts` all load them correctly.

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
