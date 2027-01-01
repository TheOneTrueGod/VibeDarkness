# Map doodads

Small pictures that give an area flavour (a kennel cage, later carts, crates, bones). Pure decoration: they never block movement, light, vision or targeting, and units ignore them.

| File | Owns |
|------|------|
| `doodadDefs.ts` | `DOODAD_DEFS`: each doodad's SVG (as a data URL), footprint (`cols` x `rows` cells from its top-left cell) and default `tiedToTerrain`. |
| `kennelCageSvg.ts` | The kennel cage art (2x2, iron bars over a brick floor). One file per larger SVG. |
| `chessSquareSvg.ts` | Chessboard square art (1x1): `ChessSquareLight` (ivory marble) and `ChessSquareDark` (violet-sheened obsidian). Each fills its whole cell with an inset bevel, so squares tile seamlessly. |
| `ironBarsSvg.ts` | Iron bars art (1x1): `IronBars`, a barred gate over a dark opening, laid on a wall cell (Brick) so the wall reads as a gate. Bars every 10 px and edge-to-edge bands, so a row tiles into one wide gate. The Great Hall bars its two doors with it. |
| `hallFurnishingsSvg.ts` | Hall furnishings (each tiles along its run): `FeastTable` (1x1 run with caps, drawn north-south, plate and goblet, on Brick table cells), `HighTable` (1x1 run with caps, gold runner and candle), `HallRunner` (2x1 crimson carpet, north-south) and `WallBanner` (1x1, on a wall cell). The great hall is furnished with them by `greatHallDoodads` (`storylines/WorldOfDarkness/missions/castle/roomDoodads.ts`). |
| `chapelFurnishingsSvg.ts` | Chapel furnishings: `Pew` (1x1, tiles in a column, full cell wide) with end slices `PewEndNorth` / `PewEndSouth` that stop short of the cell edge (build a pew with `pewDoodads` in `pew.ts`, capping the ends that face open floor), `Altar` (3x3, on a 3x3 Brick block), `ChapelEmblem` (2x2 worn floor inlay for the cross centre) and `CandleStand` (1x1). |
| `throneRoomSvg.ts` | The throne room: `DarkThrone` (4x3, its two lower rows on 4x2 Brick), `CourtFloor` (20x20 flagstones, laid first), `CourtThreshold` (1x1, in its doorways), `Dais` (8x5, flat), `PillarTop` (1x1, on a Brick pillar), `WallStatue` (1x1, on a wall cell) and `CourtRing` (6x6, flat, under the carpet). Placed by `throneRoomDoodads` (`missions/castle/roomDoodads.ts`). |
| `studyFurnishingsSvg.ts` | Library and study: `BookshelfA`-`C` (double-sided stack), `ScribeDesk` and `CurioShelf` (1x1 runs with caps, see `doodadRun.ts`), `ReadingTable` (2x2), `WizardDesk` (3x2), `ArcaneRug` (5x4), `FallenBooks`, `LoosePages`, `ArcaneBanner` (1x1, wall cell). |
| `alchemyFurnishingsSvg.ts` | Alchemy lab: `DistillingBench` (2x3), `AlchemyTable` (2x1), `Furnace` (1x1), `BottleShelf` (1x1 run with caps), `CopperPipe` (1x1 slice), `GreenVat` / `AmberVat` (3x3, over a pool with a deep middle cell), `CrucibleRim` (5x5), `ScorchMark` (2x2), `BrokenGlass`. |
| `ritualFurnishingsSvg.ts` | Ritual rooms: `GreatCircle` (14x14), `BindingCircle` (7x7, chains to a `BindingPost` in the middle of each side), `ChalkCircle` and `OrreryInlay` (4x4), `ScryingRim` (5x5), `OfferingSlab` (1x1 run with caps), `CandleCluster`, `WallShackles`, `ClawMarks` (2x1). The Wizard's Tower places all three sets (`missions/castle/wizardsTowerDoodads.ts`). |
| `gaolFurnishingsSvg.ts` | The Jailor's yard: `GaolCellBars` (1x1 run with caps, plus `GaolCellBarsPlain` between the lock plates), `ListeningPipe` (1x1 run whose caps are horns; leave an end open where it runs into the desk), `StrawBed` and `LedgerDesk` (2x1), `GaolGate` (4x1), `YardPost` and `YardLamp` (1x1; the lamp hangs south, turn it for other walls), and the floor or wall inlays `RatGrate` (2x1), `ChainRing` (1x1), `YardDrain` (2x2) and `TallyScratches` (2x1, on wall cells). The Intake (the prison's first mission) adds `PortcullisWinch` (3x3, flat), `WinchChain` (1x1 run with caps, flat), `PenStraw` and `StandingMarksA` / `StandingMarksB` (flat), and `WallBench` (on wall cells). The Long Walk and Lights Out add the flat `WornTrack` pieces and `DrainChannel`, `WallHooks`, `ToolRack` and `KeyRack`, the small things that tell one cell from the next, `ListeningChair` (3x3) and `YardBell` (2x2). |
| `svgShapes.ts` | Helpers for repeated shapes in the art: `cellSvg` (sized to its cells), `polar`, `aroundCircle`, `starPath`, `endCaps` (both cap pieces of a run). |
| `doodadLine.ts` | `doodadLine(defIds, from, to, step = 1, rotation = 0)`: one doodad per step along a straight line of cells (a table along its Brick, a runner down an aisle, banners along a wall). Several ids are cycled through; slices drawn east-west take `rotation` 90 for a north-south run. |
| `doodadRun.ts` | `doodadRun(DOODAD_RUNS.bookshelf, from, to, { start, end })`: long furniture from center pieces with a cap at each end, east or south, turned for a column. |
| `checkerboard.ts` | `checkerboardDoodads(topLeft, files = 8, ranks = 8)`: one square doodad per board cell, top-left square light (chess convention). The Great Hall (`015`) lays its board with it. |
| `../managers/DoodadManager.ts` | The doodads in play (`engine.state.doodadManager`, `engine.doodads`): placing, the per-tick terrain check, checkpoints (`doodads` on the serialized state, omitted when empty). |
| `../GameRenderer/renderers/DoodadRenderer.ts` | One sprite per doodad, stretched over its cells, at z 3 (above terrain, under darkness and special tiles). Textures load in `AssetRegistry` from every def. Render-layer toggle `doodads`. |

**Tied to its tiles:** a tied doodad records the effective terrain of every covered cell when placed (`anchors`). Each tick, if any of those cells differs, it is removed for good (it does not return if the terrain is later restored). Damaged-but-standing Brick keeps its type, so only breaking or changing a cell removes the doodad. A placement can override the def with `tiedToTerrain`.

**Placing:** `doodads: DoodadPlacement[]` on a mission (`BaseMissionDef`, placed in `initializeGameState` after special tiles) or on a castle mission config. Cells are mission-global.

**Looks solid, is solid:** doodads never block, so put solid-looking pieces on blocked cells (Brick, walls) and only flat things on open floor. Doodads draw in placement order: a rug goes before the desk on it. Large floor markings default to not tied, so one changed cell does not remove the whole piece.

**Checking placement:** `/campaign/ideas/storybook/mission-furnishings?mission=wizards_tower&zoom=1&col=22&row=0&span=22` shows any furnished mission's map fully lit.

**Repeating pieces: a cap and a center.** Anything laid as a run of the same piece (shelves, tables, desks, racks, pews, counters, rails) is made of two kinds of piece, never just one:
- **Center:** tiles with itself, so it has no edge on the sides where it repeats. Draw a few and cycle them if the repeat shows.
- **Cap:** closes the run off (an end board, the table's edge turning the corner). One per end, drawn separately: turning one cap 180 would flip its light and props. `endCaps` (`svgShapes.ts`) makes both from the center's art.
- A run of bare centers looks sawn off, so add the caps together with the center. Register them in `DOODAD_RUNS` (`drawn: 'northSouth'` when the art runs that way) and lay the run with `doodadRun`, which caps both ends by default. At a corner, where two runs meet end to end, cap both. Leave an end open only where it branches off the middle of another run.
- No cap needed: pieces that fill to the edge on purpose (chess squares, iron bars across a gate) or run on into something else (a pipe into a wall or vat).

**Adding one:** add the SVG (its own file if it is more than a few lines), add a `DOODAD_DEFS` entry, and place it. Size the SVG's viewBox to its footprint (40 px per cell, `CELL_SIZE`).

**Rotation and offset:** a placement may carry `rotation` (`0 | 90 | 180 | 270`, clockwise; other values become 0) and `offset` (`{ cols, rows }`, a fractional shift of the drawing in cells). Rotation turns the sprite about the middle of its footprint, and at 90 and 270 the footprint swaps `cols` and `rows` (`doodadCells`), so a tied doodad's anchors follow the rotated cells. Offset is render only: tied cells stay whole cells, so a 2-wide runner can sit centred on a 3-wide aisle. Both are stored on the `Doodad` and serialized with it.
