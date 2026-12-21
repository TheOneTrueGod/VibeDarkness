> **Completed 2026-12-21.** Chapel Wing reworked and enabled.
> - **Engine:** the `extinguishSpecialTiles` trigger action and `activationLocked` on special tiles; doodad `rotation` / `offset`; Pew, Altar, ChapelEmblem and CandleStand doodads; `exitAfterObjective` on castle missions; `UnitTag.ObjectiveTarget`.
> - **Mission:** both chapel rooms repainted. The mission runs purify the altar → ambush plus a 20-token onslaught → leave by the north gap.
> - **Verification:** tsc, lint and the 8 listed test files all pass.
> - **Follow-ups:** the manual browser checklist; the stale `62_46_chapel_nave.svg` / `63_46_chapel_altar.svg` previews; the flank crystals sit on floor, not wall.
# Chapel Wing: purify the altar, survive the onslaught

Rework mission 021 `chapel_wing` (`storylines/WorldOfDarkness/missions/021_chapel_wing.ts`) from a plain walk-through into a three-beat mission, repaint its two rooms, and enable it on the Mission Map.

All paths below are relative to `app/js/games/minion_battles/` unless they start with `app/` or `docs/`.

## Design (agreed with the user)

**Beats**
1. **Purify the altar.** A Corrupted Crystal sits just west of the altar. The party stands within 2 tiles of it for one round (as in The Kennels, `CORRUPTED_CRYSTAL_TILE_DEFAULTS`). The darkness waves are `castle_garden`'s: a wolf stack and a slime every round. There are no Thornbinders and no recurring swarmlings.
2. **The ambush starts the moment purifying completes:**
   - Every lit wall crystal on the map flickers off, the way the crossroads hall's crystals flicker on. From then on no wall crystal can be woken by standing near it.
   - The purified crystal becomes a cave `Crystal` giving **DayLight** (it hurts dark creatures) over only about a 5x5 area round the altar.
   - Two crystals beside the altar flicker on with **FireLight** over a larger radius. They start dormant and cannot be woken by the party before this.
   - **The onslaught** comes from three spawn boxes (north transept, south transept, and the west arm of the dirt cross). Each box runs its own clusters 0.6 s apart, offset by 0 / 0.2 / 0.4 s, so a token rises every 0.2 s somewhere. Per box:
     - 2 wolf stacks (2) and 2 swarmling stacks (2), alternating;
     - then 2 slime stacks (2) ("ranged_basic" = the Slime, per the user);
     - then 1 husk, from the north and south boxes only.

     That makes 3 x 6 + 2 = **20 tokens**.
   - Objective: **"Survive the onslaught (n/20)"**, which counts onslaught tokens killed.
3. **Leave.** Once all 20 are dead, the exit objective appears: reach the new **gap in the north wall above the north transept**.

**Map changes (two segments, used by this mission only)**
- **South side:**
  - The dirt road along the bottom becomes a pond.
  - The south outer wall (row 21, Rock) becomes Brick.
- **Chapel stone:**
  - The chapel's walls and pews become Rock (stone).
  - The altar block stays Brick, with an Altar doodad on it.
- **Pews:**
  - Pews grow one tile toward the outer walls: rows 6-8 and 12-14. The 3-wide aisle stays.
  - They wear Pew doodads.
- **Carpet:**
  - A HallRunner carpet runs up the aisle and the transept.
  - The grass dais round the altar becomes Dirt with carpet.
  - The carpet has gaps where it has worn away.
  - Decorations mark the centre of the cross.
- **Crystals:**
  - No auto-spread wall crystals.
  - Two crystals at the entry start lit: today's crystal nearest the entry plus its mirror to the north.
  - Dormant crystals sit on the chapel's own walls, placed symmetrically.
- **Exit:** a 2-wide gap in the north outer wall straight above the north transept door becomes the exit.

**Coordinates.** The mission map is 44 x 22. The nave (`62_46`) is the left room, so its local = global. The altar room (`63_46`) is the right room: global col = local col + 22, same row.

| Thing | Altar-room local | Mission-global |
|---|---|---|
| Corrupted crystal (then DayLight Crystal) | (15, 10) | (37, 10) |
| Altar block (Brick, Altar doodad 3x3 from top-left) | cols 16-18, rows 9-11 | cols 38-40, rows 9-11 |
| Altar flank crystals (FireLight) | (17, 8), (17, 12) | (39, 8), (39, 12) |
| North exit gap (row 0) | cols 7-8 | cols 29-30 |
| Spawn box north (outside the north transept door) | cols 5-10, rows 1-2 | cols 27-32, rows 1-2 |
| Spawn box south (outside the south transept door) | cols 5-10, rows 18-20 | cols 27-32, rows 18-20 |
| Spawn box west (west arm of the dirt cross) | cols 0-4, rows 9-11 | cols 22-26, rows 9-11 |
| Centre of the cross (decorations) | cols 7-8, rows 9-11 | cols 29-30, rows 9-11 |

## Steps

**Step 6 result:** all 8 test files pass (97 tests). The one fix was that `021_chapel_wing.test.ts`'s `startBattle()` now calls `engine.applyInstantLightingPass()`, as `sessionLoad` does; until then the light grid did not exist in the test.

### Step 1: Extinguish-and-lock special tiles (trigger action)
Depends on: none
Model: opus (trigger state serialization, flicker scheduling shared with `wakeSpecialTiles`, and a new tile field that must survive checkpoints)
Files: `game/triggers/triggerTypes.ts`, `game/triggers/TriggerManager.ts`, `game/triggers/AGENTS.md`, `game/specialTiles/SpecialTile.ts`, `game/managers/SpecialTileManager.ts`, `game/managers/LevelEventManager.ts`, `storylines/types.ts`, `storylines/missionOverview/missionStoryOverview.ts`, `storylines/missionOverview/missionSpawnSummary.ts`, `storylines/missionOverview/missionOverlayShapes.ts`, `game/triggers/extinguishSpecialTiles.test.ts` (new)

The contract other steps code against:

```ts
// storylines/types.ts, on SpecialTilePlacement
/** Proximity activation never runs for this tile (it stays dormant until a trigger wakes it). */
activationLocked?: boolean;

// game/triggers/triggerTypes.ts
export interface TriggerActionExtinguishSpecialTiles {
    type: 'extinguishSpecialTiles';
    defId: string;
    region?: Extract<TriggerRegion, { type: 'rect' }>;
    /** Spread over this many seconds, each awake tile stuttering off. Omit or 0: all at once. */
    flickerSeconds?: number;
    /** Also lock every matched tile (awake or dormant) against proximity activation for good. */
    lock?: boolean;
}
```

- [x] Add `activationLocked` to `SpecialTilePlacement` and to `SpecialTile` (serialized in `toJSON`/`fromJSON` like `dormant`). Wire it from placement to tile wherever placements become tiles. `SpecialTileManager`'s proximity tick must skip locked tiles: no progress and no ring.
- [x] Add `TriggerActionExtinguishSpecialTiles` to the `TriggerAction` union and handle it in `TriggerManager`:
  - Matching is like `wakeSpecialTiles`: `defId`, standing (`hp > 0`), inside `region`.
  - With `lock`, every matched tile is locked at once (dormant ones too), so none can be relit while the flicker plays.
  - Awake tiles go out over `flickerSeconds` in the same scattered, deterministic order as the wake. Use the reverse of `TILE_FLICKER_PATTERN` (lit, dark, lit, dark… ending dark).
  - The final step puts the tile back to `dormant: true` and clears `activationProgress`.
  - Extend `PendingTileFlicker` with a final-step kind (`'wake' | 'extinguish'`; a missing kind means `'wake'` so old checkpoints load). Add a host method `extinguishSpecialTile(tileId: string, lock: boolean)`, implemented in `LevelEventManager` next to `wakeSpecialTile`.
- [x] `wakeSpecialTiles` must still wake locked tiles: the lock only blocks proximity. Note this in the action's doc comment.
- [x] Teach the mission overview switches (`missionStoryOverview.ts`, `missionSpawnSummary.ts`, `missionOverlayShapes.ts`) about the new action if they switch over trigger actions. A no-op or short summary line is fine.
- [x] Document the action and `activationLocked` in `game/triggers/AGENTS.md`.
- [x] Tests in `game/triggers/extinguishSpecialTiles.test.ts`:
  - awake tiles flicker off and end dormant;
  - locked tiles never wake by proximity, even with heroes beside them for many seconds;
  - `wakeSpecialTiles` still wakes a locked tile;
  - a checkpoint round-trip mid-flicker finishes the same.

**Step 1 report:**
- Done: the field, the action (`TILE_EXTINGUISH_PATTERN`, a lock taken up front, a final-step kind that defaults to wake for old checkpoints), and the host methods `extinguishSpecialTile(tileId, lock)` and `lockSpecialTileActivation(tileId)` in `LevelEventManager`.
- A wake and a put-out cancel each other's pending flickers: the later action wins.
- Only `missionSpawnSummary.ts` needed an overview line.
- The orchestrator added the two one-line edits outside the step's files: the `BaseMissionDef.ts` placement wiring for `activationLocked`, and two mock-host methods in `TriggerManager.test.ts`.
- Tests are written but not yet run.
Verify: `game/triggers/extinguishSpecialTiles.test.ts`, `game/triggers/TriggerManager.test.ts`

### Step 2: Chapel doodads and placement rotation / offset
Depends on: none
Model: sonnet
Files: `game/doodads/doodadDefs.ts`, `game/doodads/chapelFurnishingsSvg.ts` (new), `game/managers/DoodadManager.ts`, `game/GameRenderer/renderers/DoodadRenderer.ts`, `game/doodads/AGENTS.md`, `game/doodads/doodadPlacementTransform.test.ts` (new)

- [x] Add reusable placement transforms to `DoodadPlacement`.
  - Done: `rotation` and `offset` are on `DoodadPlacement` and `Doodad`, with exported helpers `normalizeDoodadRotation`, `doodadFootprintSize` and `doodadCells`. Both are serialized and drawn by `DoodadRenderer`.
  - Note for step 5: `HallRunner` at `rotation: 90` covers 1 col x 2 rows. To centre it on row 10, place it at row 9 with `offset: { cols: 0, rows: 0.5 }`. These are render-only and serialized if placements are serialized.
  - `rotation?: 0 | 90 | 180 | 270` (clockwise). The covered footprint swaps `cols`/`rows` at 90 and 270, and the tied-terrain cells follow the rotated footprint.
  - `offset?: { cols: number; rows: number }`: a fractional shift in cells for the drawing only. Tied cells stay whole cells. It lets a 2-wide runner sit centred on a 3-wide aisle.
  - `DoodadRenderer` draws both.
- [x] Add doodad defs, art in `chapelFurnishingsSvg.ts` in the hall furnishings' style (`hallFurnishingsSvg.ts`), exported `*_DOODAD_ID` constants, `tiedToTerrain: true`:
  - `Pew` (1x1): a dark wooden bench seen from above, made to tile in a column (a pew 3 cells tall is three Pew doodads).
  - `Altar` (3x3): a stone altar with a cloth and candles, laid on the 3x3 Brick altar block.
  - `ChapelEmblem` (2x2): a worn floor inlay or rose motif for the centre of the cross.
  - `CandleStand` (1x1): a standing candelabrum for either side of the cross centre and the dais.
  - Done: `PEW_DOODAD_ID`, `ALTAR_DOODAD_ID`, `CHAPEL_EMBLEM_DOODAD_ID` and `CANDLE_STAND_DOODAD_ID`.
- [x] Document the transforms and new defs in `game/doodads/AGENTS.md`.
- [x] Tests in `game/doodads/doodadPlacementTransform.test.ts`: the rotated footprint and tied cells for a 2x1 runner at 90°; an offset leaves tied cells unchanged; unknown rotation values are rejected or normalised.
  - Done: also covers a checkpoint round-trip. Not yet run.

Verify: `game/doodads/doodadPlacementTransform.test.ts`, plus any existing `DoodadManager` test

### Step 3: Castle mission contracts: gated exit and an objective-target tag
Depends on: none
Model: sonnet
Files: `storylines/WorldOfDarkness/missions/castle/castleMission.ts`, `game/units/unitTag.ts`, `storylines/WorldOfDarkness/missions/castle/castleMission.exitGate.test.ts` (new)

The contract other steps code against:

```ts
// castleMission.ts, CastleMissionConfig
/** The exit objective stays hidden and cannot complete until this objective completes (e.g. a hold-the-altar beat). */
exitAfterObjective?: string;

// unitTag.ts
/** Units an objective counts, e.g. the tokens of a kill-count onslaught (`unitsWithTagKilled`). */
ObjectiveTarget = 'objectiveTarget',
```

- [x] Add `exitAfterObjective` to `CastleMissionConfig`. It sets `requiresCompletedId` on the reach-exit objective. Check in `ObjectiveManager` (read only) that a `requiresCompletedId` objective cannot complete before its prerequisite. If it can, gate it in `castleMission.ts` instead: e.g. make the exit `toComplete` an `and`, or a trigger-revealed `revealedInitially: false` objective. Keep the change inside `castleMission.ts`.
  - Done: it sets `requiresCompletedId`. `ObjectiveManager` only evaluates revealed objectives, so no extra gate was needed.
- [x] Add `UnitTag.ObjectiveTarget`, documented like its neighbours.
  - Done: `ObjectiveTarget = 'objectiveTarget'`.
- [x] Tests in `castleMission.exitGate.test.ts`, on a small `defineCastleMission` built in the test (any existing castle room):
  - Standing on the exit before the gate objective completes does not complete it; afterwards it does.
  - An objective with `progress: { type: 'unitsWithTagKilled', tag: UnitTag.ObjectiveTarget, total: N }` and `toComplete: { type: 'objectiveProgressAtLeast', objectiveId: <its own id>, fraction: 1 }` completes once N tagged units die. This self-reference is what step 5 uses. If it does not work, add the smallest fix in `castleMission.ts` or report it for step 5.
  - `SpawnWaveEntry.unitTags` is applied to spawned units.
  - Done: 4 tests (exit gating, no early completion or victory, unitTags applied, self-referencing kill-count objective). Not yet run.

Verify: `storylines/WorldOfDarkness/missions/castle/castleMission.exitGate.test.ts`, `storylines/WorldOfDarkness/missions/castle/castleMission.test.ts`

### Step 4: Repaint the chapel rooms
Depends on: none
Model: opus (map design judgement: symmetric layout, pond shape, keeping every area reachable, and rewriting the castle tests' chapel expectations)
Files: `storylines/WorldOfDarkness/MapSegments/castle/62_46_chapel_nave.ts`, `storylines/WorldOfDarkness/MapSegments/castle/63_46_chapel_altar.ts`, `storylines/WorldOfDarkness/MapSegments/castle/castle.test.ts`

Read the `map-design` and `map-segments` skills first. Coordinates are segment-local; see the table above for the altar room.

- [x] **South:** replace the dirt road along the bottom (rows 18-19 in both rooms) with one pond, not a straight strip:
  - Give it an organic shape with a `Water` core and a `ShallowWater` rim, in the nave's south churchyard. Other road cells become Grass.
  - Keep a dry apron of Grass or Dirt outside the south transept door (altar cols 5-10, rows 18-20) for the south spawn box. It should mirror the north side's rows 1-2.
  - The nave's west path (cols 2-3) may end at the pond shore.
  - The east path (altar cols 19-20) still reaches the east door.
  - Change the south outer wall (row 21, both rooms) from Rock to Brick.
- [x] **North exit:** open altar row 0 at cols 7-8 (Dirt) straight above the north transept door. Add a POI `{ id: '63_46_exit_north', label: 'Exit: North', col: 7, row: 1, type: 'generic', tags: ['exit'] }`. Keep `63_46_exit_east` (tests and the east door stay).
- [x] **Chapel stone:**
  - Every Brick cell of the chapel building becomes Rock: nave walls, transept walls, chancel walls and pews.
  - Exception: the altar block (altar cols 16-18, rows 9-11) stays Brick.
  - The outer castle walls (row 0, col 0 of the nave, col 21 of the altar room) stay Brick.
- [x] **Pews:** extend every pew one tile toward the outer walls, to rows 6-8 (north) and 12-14 (south), in both rooms. The 3-wide aisle (rows 9-11) stays clear.
- [x] **Dais:** the Grass round the altar inside the chancel (altar cols 13-17, rows 7-13) becomes Dirt.
- [x] Update the header comment of both segments to describe the new layout.
- [x] **Tests (`castle.test.ts`):**
  - Exempt the chapel's own changes from the seam and outer-ring checks with a short, named, commented allow-list: its north row against 63_45 and its south row against 62_47 / 63_47. Do not touch 63_45 or other rooms; other missions use them.
  - Update the row-46 wing test so the chapel yard opens to the great hall, the breach and its new north gap.
  - Keep "some natural Rock in every quarter" and the Brick ratio passing; adjust only chapel-specific expectations.
  - Every open cell, POI and network node must stay reachable from the entry. Move POIs or network nodes that land in water or rock.

**Step 4 report:**
- **Pond:** about 11x5 at nave cols 5-15, rows 16-20. Its shallow rim on row 16 is passable, so the south yard stays connected. Three headstones were added on row 18.
- **North exit:** POI `63_46_exit_north` at (7,1), with a Dirt path from the transept door through the gap. Pews fill rows 6-8 and 12-14. The dais is Dirt. All chapel Brick is now Rock except the altar block.
- **castle.test.ts:** the `SEAM_EXCEPTIONS` allow-list covers `'63_45 south': [7, 8]`. The wing test checks the north gap. POI `62_46_churchyard` moved to (18,17), out of the pond. A scratch check passed reachability, seams and the Brick ratio (0.866).
- **Notes:** the flank crystals (39,8) and (39,12) sit on Dirt floor, not wall. The segment `.svg` previews beside both files are stale.
Verify: `storylines/WorldOfDarkness/MapSegments/castle/castle.test.ts`

### Step 5: Wire the chapel wing mission and enable it
Depends on: Step 1, Step 2, Step 3, Step 4
Model: opus (pulls the four contracts together; trigger ordering for the ambush and the onslaught's counted total)
Files: `storylines/WorldOfDarkness/missions/021_chapel_wing.ts`, `app/js/storylines/worldOfDarkness/chapter3.script.ts`, `storylines/WorldOfDarkness/missions/021_chapel_wing.test.ts` (new), `storylines/WorldOfDarkness/missions/castlePath.test.ts`

Read the `missions` and `modifying-spawn-definitions` skills, and use `014_castle_crossroads.ts` and `018_kennels_and_range.ts` as models. Export every tunable as a named constant.

- [x] **Basics:**
  - `spawnPreset: 'castle_garden'`: no Thornbinders, no recurring swarmlings; the waves stop at the exit objective.
  - `wallCrystals: false`.
  - `exit: castlePoi(SEGMENT_63_46_CHAPEL_ALTAR, '63_46_exit_north')`.
  - `exitAfterObjective: CHAPEL_ONSLAUGHT_OBJECTIVE_ID`.
  - Remove `disabled: MISSION_MAP_DISABLED`.
- [x] **Crystals (`specialTiles`):**
  - Two entry crystals, `WALL_CRYSTAL_TILE_DEFAULTS` and `dormant: false`:
    - Find where `castleWallCrystals` puts the crystal nearest the entry on the new terrain, or failing that a west-wall cell at col 0, 3 rows from row 10.
    - Place it and its mirror across row 10.
  - Dormant chapel-wall crystals on the chapel's own Rock walls (not pews). Mirror them across row 10, about 8-10 in all, spread along the nave and chancel walls.
  - The Corrupted Crystal at global (37, 10).
  - The two altar flank crystals at global (39, 8) and (39, 12): `WALL_CRYSTAL_TILE_DEFAULTS` with a larger FireLight radius (about 5), `dormant: true`, `activationLocked: true`.
- [x] **Objectives**, with copy in `chapter3.script.ts` under `chapel_wing.objectives`:
  1. `purify_altar`, "Purify the altar": `ObjectiveType.Activate`, `allSpecialTilesActive` on `CorruptedCrystal`, as in the kennels.
  2. `survive_onslaught`, "Survive the onslaught":
     - `requiresCompletedId: purify_altar`;
     - `progress: { type: 'unitsWithTagKilled', tag: UnitTag.ObjectiveTarget, total: CHAPEL_ONSLAUGHT_TOTAL }`;
     - `toComplete: objectiveProgressAtLeast` on itself, fraction 1 (the approach step 3 verified).
  3. The exit (`reach_exit`): relabel it to suit the north gap.

  Also update the mission `description` and `preMissionStory` lightly so they no longer promise the east breach.
- [x] **Ambush trigger** (fires once, the first tick `purify_altar` is complete), with actions in this order:
  1. `extinguishSpecialTiles` on `WallCrystal`, whole map, `flickerSeconds` about 1.5, `lock: true`;
  2. `wakeSpecialTiles` on `WallCrystal` with a `region` round only the two flank crystals, `flickerSeconds` about 0.5.
- [x] **Crystal conversion:** a `convertSpecialTile` level event at (37, 10) with `trigger: { atRound: 1 }` and `afterObjective: purify_altar` (it fires as the gate opens).
  - `replacementDefId: 'Crystal'`.
  - `emitsLight` is `DayLight` with `lightAmount` and `radius` chosen so DayLight intensity is above 0 only within the 5x5 round the crystal. Check this in the test with `engine.getLightIntensity(col, row, 'DayLight')`.
- [x] **Onslaught:**
  - Build it with `spawnSequence` / `spawnLanes` (`storylines/spawnSequence.ts`), started by `objectiveCompleted: purify_altar`.
  - Three lanes on the spawn-box rects from the table, with offsets 0 / 0.2 / 0.4 s and a cluster gap of 0.6 s.
  - Clusters, one token each: wolf stack 2, swarmling stack 2, wolf stack 2, swarmling stack 2, slime stack 2, slime stack 2, then husk.
  - The west lane gets no husk. Build its beats separately, or drop the husk beat for it.
  - Every entry carries `unitTags: [UnitTag.ObjectiveTarget]`.
  - Derive `CHAPEL_ONSLAUGHT_TOTAL` (20) from the cluster data, not a literal.
  - Add the sequence's triggers to `triggers`.
- [x] **Decoration (`doodads`, from step 2's defs):**
  - A `Pew` on every pew cell.
  - The `Altar` at the altar block's top-left (global 38, 9).
  - **Aisle carpet:** `HallRunner` rotated 90° with offset to sit centred on row 10. Cover the nave and the altar room's aisle up to the dais. Leave out a deterministic handful of tiles for gaps and torn ends (a fixed list, not random).
  - **Transept carpet:** an unrotated `HallRunner` up cols 29-30, also with gaps.
  - **Dais:** carpet laid on the new Dirt.
  - **Cross centre:** a `ChapelEmblem` at (29, 10), give or take, with `CandleStand`s mirrored either side of it and on the dais.
- [x] **Placed enemies:** none beyond the preset's opening.
- [x] Update the file header comment to describe the mission.
- [x] **Tests in `021_chapel_wing.test.ts`** (engine-level, like `014_castle_crossroads.test.ts`); test mechanics, not copy:
  - The mission is enabled and builds its terrain.
  - The entry crystals start lit, and no others are lit.
  - Holding the crystal for a round completes `purify_altar`.
  - The ambush happens:
    - every wall crystal ends dormant and locked, except the two flank crystals, which end lit;
    - the purified crystal is a `Crystal` with DayLight only near the altar;
    - all 20 tagged tokens spawn inside the three boxes, the north and south boxes each producing a husk.
  - Killing them completes the onslaught and reveals the exit.
  - Reaching the north gap wins.
- [x] **`castlePath.test.ts`:** update chapel expectations only where the new exit or enabled state breaks them. Add `CHAPEL_WING` to the "playable from the Mission Map" check if it fits there.

**Step 5 report:**
- **Crystals:** the entry crystals sit at (0,7) and (0,13), the fallback spots. 10 dormant crystals are mirrored on the chapel's Rock walls. The flank crystals use FireLight radius 5.
- **Conversion:** the DayLight crystal has amount 6 and radius 2. The rounded Euclidean falloff keeps it within Chebyshev 2.
- **Onslaught:** six clusters on all three lanes, plus a husk lane for north and south only. The total of 20 is derived from the beats.
- **Carpet:** a rotated HallRunner runs up the aisle (row 9, offset +0.5). The transept and dais carpets have fixed gaps. The ChapelEmblem is at (29,9), with mirrored CandleStands.
- **castlePath.test.ts:** `CHAPEL_WING` moved out of `WALKS` (that list assumes `castle_standard`) and into the "playable" check.
- **Possible failures for step 6:** DayLight easing toward its target over ticks, tokens' spawn cells landing inside their boxes, and victory after the kills.
- Tests are written but not yet run.
Verify: `storylines/WorldOfDarkness/missions/021_chapel_wing.test.ts`, `storylines/WorldOfDarkness/missions/castlePath.test.ts`

### Step 6: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5
Model: sonnet
Files: none planned (fixes go in the files of the step that owns the failure)

- [x] Run `npx tsc --noEmit` and `npm run lint:changed`.
  - Done: tsc is clean. Lint has 0 errors and 1 warning, an unused import in `castlePath.test.ts` that was already there.
- [x] Run every listed test file once: `npx vitest run --project unit` with:
  - `game/triggers/extinguishSpecialTiles.test.ts`
  - `game/triggers/TriggerManager.test.ts`
  - `game/doodads/doodadPlacementTransform.test.ts`
  - `storylines/WorldOfDarkness/missions/castle/castleMission.exitGate.test.ts`
  - `storylines/WorldOfDarkness/missions/castle/castleMission.test.ts`
  - `storylines/WorldOfDarkness/MapSegments/castle/castle.test.ts`
  - `storylines/WorldOfDarkness/missions/021_chapel_wing.test.ts`
  - `storylines/WorldOfDarkness/missions/castlePath.test.ts`

  Paths are under `app/js/games/minion_battles/`. Fix failures.
- [x] No `npm run test:sim` is needed: no AbilityTest scenario changes. The mission test in step 5 is the high-level coverage.
- [x] **Manual browser checklist for the user** (not run by agents), on the Vite dev server as admin, starting the Chapel Wing from the Mission Map:
  - pews, altar, carpet gaps and cross decorations look right;
  - the pond sits in the south churchyard;
  - the crystals flicker off and the altar lights come on at purification;
  - the onslaught pours from the three boxes;
  - the north gap is reachable.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 2, 3, 4 | Independent; disjoint files (engine trigger action, doodads, castle mission contracts, terrain) |
| 2 | Step 5 | Mission wiring; needs all four contracts |
| 3 | Step 6 | Final verification |

## Agent Instructions

This plan is executed by `/jp-implement-plan` (see `.claude/skills/jp-implement-plan/SKILL.md`; don't restate it here). The **invoking agent is the orchestrator only**:
- It runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`).
- It owns this plan file and checks items off from the workers' reports.
- It checks each wave and reports completion to the user.

Each **worker**:
- implements exactly one step, editing only that step's files;
- **does not edit this plan file**;
- reports a one-line summary per checklist item;
- **stops without spawning agents**.

Follow `CLAUDE.md`. Commit nothing unless the orchestrator is asked to; when committing, commit by path.

**Verification cadence:**
- **Per step:** write the step's test files but **do not run Vitest**. Run ESLint on the step's own files. Run `npx tsc --noEmit` when the step crosses interface boundaries, judging only errors in the step's own files, since other workers may be mid-edit.
- **Between waves:** the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit` once all workers have stopped.
- **Final:** step 6 runs the listed test files once. Never `npm run test:all`.

Relevant skills:
- `missions`
- `map-design`
- `map-segments`
- `modifying-spawn-definitions`
- `game-object-def-pattern` (for `activationLocked`)
- `game-engine` (trigger state serialization)
- `scoped-testing`
- the "Build the engine, not the feature" section of `app/js/games/minion_battles/AGENTS.md`
