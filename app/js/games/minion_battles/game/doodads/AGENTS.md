# Map doodads

Small pictures that give an area flavour (a kennel cage, later carts, crates, bones). Pure decoration: they never block movement, light, vision or targeting, and units ignore them.

| File | Owns |
|------|------|
| `doodadDefs.ts` | `DOODAD_DEFS`: each doodad's SVG (as a data URL), footprint (`cols` x `rows` cells from its top-left cell) and default `tiedToTerrain`. |
| `kennelCageSvg.ts` | The kennel cage art (2x2, iron bars over a brick floor). One file per larger SVG. |
| `chessSquareSvg.ts` | Chessboard square art (1x1): `ChessSquareLight` (ivory marble) and `ChessSquareDark` (violet-sheened obsidian). Each fills its whole cell with an inset bevel, so squares tile seamlessly. |
| `ironBarsSvg.ts` | Iron bars art (1x1): `IronBars`, a barred gate over a dark opening, laid on a wall cell (Brick) so the wall reads as a gate. Bars every 10 px and edge-to-edge bands, so a row tiles into one wide gate. The Great Hall bars its two doors with it. |
| `hallFurnishingsSvg.ts` | Hall furnishings (each tiles along its run): `FeastTable` (1x1, north-south, plate and goblet, on Brick table cells), `HighTable` (1x1, east-west, gold runner and candle), `HallRunner` (2x1 crimson carpet, north-south) and `WallBanner` (1x1, on a wall cell). The Crossroads (`014`) furnishes the great hall with them. |
| `chapelFurnishingsSvg.ts` | Chapel furnishings: `Pew` (1x1, tiles in a column, full cell wide) with end slices `PewEndNorth` / `PewEndSouth` that stop short of the cell edge (build a pew with `pewDoodads` in `pew.ts`, capping the ends that face open floor), `Altar` (3x3, on a 3x3 Brick block), `ChapelEmblem` (2x2 worn floor inlay for the cross centre) and `CandleStand` (1x1). |
| `studyFurnishingsSvg.ts` | Library and study: `BookshelfA`-`C` (1x1 double-sided stack slices, cycle `BOOKSHELF_DOODAD_IDS` along a run), `ScribeDesk` and `CurioShelf` (1x1 slices), `ReadingTable` (2x2), `WizardDesk` (3x2), `ArcaneRug` (5x4), `FallenBooks`, `LoosePages`, `ArcaneBanner` (1x1, wall cell). |
| `alchemyFurnishingsSvg.ts` | Alchemy lab: `DistillingBench` (2x3), `AlchemyTable` (2x1), `Furnace`, `BottleShelf` and `CopperPipe` (1x1 slices), `GreenVat` / `AmberVat` (3x3, over a pool with a deep middle cell), `CrucibleRim` (5x5), `ScorchMark` (2x2), `BrokenGlass`. |
| `ritualFurnishingsSvg.ts` | Ritual rooms: `GreatCircle` (14x14), `BindingCircle` (7x7, chains to a `BindingPost` in the middle of each side), `ChalkCircle` and `OrreryInlay` (4x4), `ScryingRim` (5x5), `OfferingSlab` (1x1 slice), `CandleCluster`, `WallShackles`, `ClawMarks` (2x1). The Wizard's Tower places all three sets (`missions/castle/wizardsTowerDoodads.ts`). |
| `svgShapes.ts` | Helpers for repeated shapes in the art: `cellSvg` (sized to its cells), `polar`, `aroundCircle`, `starPath`. |
| `doodadLine.ts` | `doodadLine(defIds, from, to, step = 1, rotation = 0)`: one doodad per step along a straight line of cells (a table along its Brick, a runner down an aisle, banners along a wall). Several ids are cycled through; slices drawn east-west take `rotation` 90 for a north-south run. |
| `checkerboard.ts` | `checkerboardDoodads(topLeft, files = 8, ranks = 8)`: one square doodad per board cell, top-left square light (chess convention). The Great Hall (`015`) lays its board with it. |
| `../managers/DoodadManager.ts` | The doodads in play (`engine.state.doodadManager`, `engine.doodads`): placing, the per-tick terrain check, checkpoints (`doodads` on the serialized state, omitted when empty). |
| `../GameRenderer/renderers/DoodadRenderer.ts` | One sprite per doodad, stretched over its cells, at z 3 (above terrain, under darkness and special tiles). Textures load in `AssetRegistry` from every def. Render-layer toggle `doodads`. |

**Tied to its tiles:** a tied doodad records the effective terrain of every covered cell when placed (`anchors`). Each tick, if any of those cells differs, it is removed for good (it does not return if the terrain is later restored). Damaged-but-standing Brick keeps its type, so only breaking or changing a cell removes the doodad. A placement can override the def with `tiedToTerrain`.

**Placing:** `doodads: DoodadPlacement[]` on a mission (`BaseMissionDef`, placed in `initializeGameState` after special tiles) or on a castle mission config. Cells are mission-global.

**Looks solid, is solid:** doodads never block, so put solid-looking pieces on blocked cells (Brick, walls) and only flat things on open floor. Doodads draw in placement order: a rug goes before the desk on it. Large floor markings default to not tied, so one changed cell does not remove the whole piece.

**Checking placement:** `/campaign/ideas/storybook/mission-furnishings?mission=wizards_tower&zoom=1&col=22&row=0&span=22` shows any furnished mission's map fully lit.

**Adding one:** add the SVG (its own file if it is more than a few lines), add a `DOODAD_DEFS` entry, and place it. Size the SVG's viewBox to its footprint (40 px per cell, `CELL_SIZE`).

**Rotation and offset:** a placement may carry `rotation` (`0 | 90 | 180 | 270`, clockwise; other values become 0) and `offset` (`{ cols, rows }`, a fractional shift of the drawing in cells). Rotation turns the sprite about the middle of its footprint, and at 90 and 270 the footprint swaps `cols` and `rows` (`doodadCells`), so a tied doodad's anchors follow the rotated cells. Offset is render only: tied cells stay whole cells, so a 2-wide runner can sit centred on a 3-wide aisle. Both are stored on the `Doodad` and serialized with it.
