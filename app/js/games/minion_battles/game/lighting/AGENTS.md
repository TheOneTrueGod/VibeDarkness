# Lighting Engine

Darkness is a core mechanic. The lighting engine tracks per-tile **typed light channels** plus void darkness, exposes **visibility** to the darkness overlay / corruption / Light Hate / AI, and applies typed gameplay (e.g. DayLight damage to dark creatures).

Light transitions are gradual (proportional: 10% of remaining delta each light tick, snapping when the step drops below 0.01) **per channel and void**. An instant-fill pass is applied at mission start so the initial state is correct before tick 0.

## Light types

| Type | Default emitters | Notes |
|------|------------------|-------|
| `FireLight` | Campfires, torches, Bright defaults, rock explosions | Default when type omitted |
| `DayLight` | Crystals, Light Core tile lights | Damages `dark_creature` units |
| `DarkLight` | Dark crystals, seals | Purple appearance; more effects later |
| `LanternLight` | Lanternites / nests | Green appearance; more effects later |

**UI display:** `LIGHT_TYPE_DISPLAY` / `lightTypeDisplay(type)` in `lightTypes.ts` give each type a plain-words label and an icon id. FireLight (and unlit/untyped light) is the default `sun`; DayLight (`sparkles`), DarkLight (`eclipse`) and LanternLight (`lamp`) are `special` and get their own icon. A new light type adds its row there; UIs map icon ids to icons, never switch on the type.

**Void darkness** (negative `emission`, e.g. Dark Swarm) is **not** `DarkLight`. It only reduces visibility.

### Emission shape

Within `radius`: contribution goes to the source’s `lightType`.
Beyond `radius`: linear falloff contributes to **FireLight** only (same falloff math as before), unless the source sets `typedFalloff`, which keeps its own type to the edge (seals).

### Visibility vs gameplay vs render

| Concern | Rule |
|---------|------|
| Visibility (`getLightAt` / corruption / hide-in-dark / AI) | `globalLightLevel + max(typed channels) + voidDarkness` |
| Typed effects (DayLight DoT, etc.) | Read that channel via `getLightIntensity` — effects stack independently of the render winner |
| Render tint / dominant color | Priority `DayLight > LanternLight ≈ DarkLight > FireLight`; Lantern vs Dark: higher intensity, tie → LanternLight (`pickRenderLightType`) |

## Tile darkness

A per-tile light-absorption field (`tileDarkness.ts`, `GameState.tileDarkness`). Darkness N on a tile means light entering it is N dimmer. It is additive, stays until DayLight clears it, and is serialized (`tileDarkness` on the checkpoint, omitted when empty).

- **Rule:** each positive source's contribution to a tile drops by the total darkness on the tile line from the source to that tile (source tile skipped, destination counted), never below 0. Ambient light (`globalLightLevel` above 0) at a tile drops by that tile's own darkness, never below 0. Void darkness (negative sources) is unaffected.
- **Where it applies:** through `LightOcclusionCache` (`getAttenuation`, cached on the darkness epoch; masks stay valid), so every caller that passes `engine.getLightOcclusion()` to `computeLightChannelGrid` sees it, including the animated grid. No occlusion object means no darkness, as with walls.
- **One entry point:** `engine.addTileDarkness(col, row, amount, { unitId?, abilityId? })` (also on `EngineContext`). It skips out-of-bounds tiles and `amount <= 0`, and emits `tile_darkness_changed` `{ col, row, amount, total, unitId?, abilityId? }`. Take it away with `engine.removeTileDarkness` (same event, negative `amount`). Read with `engine.getTileDarkness(col, row)`. Never mutate the field directly.
- **DayLight clears it** (`dayLightClearsDarkness.ts`, every DoT milestone): a darkened tile DayLight reaches is clear after one round of it, however dark it was. FireLight, LanternLight and DarkLight never clear it. Reach is measured at the tile's edge from the current sources (not the animated grid, which can only show what gets past the darkness), so a tile too dark to show any DayLight still clears, and a deep patch is eaten from the lit side inwards.

## Pitch dark

Floor where no light reaches, whatever shines on it, DayLight included (`pitchDark.ts`, `GameState.pitchDark`). Every light query answers 0 there; it is not a wall, so light passes over it. Two kinds: cells for some seconds (`engine.addPitchDark`), and everything behind a straight line, the dark edge (`engine.setDarkEdge`, moved by the `nightfall` director). Unlike tile darkness it ends by itself and does not dim light.

## Timed light fades

A `LightSource` with `decay.holdThenFade` (`{ startTime, holdSeconds, fadeSeconds }`, world time) holds `initialLightAmount`, then fades linearly to 0 and goes out; `LightSourceManager.processDecays` drives it every tick and round ends ignore it. Bright lights use it (`abilities/brightKeyword.ts`): Bright N is brightness N at radius 2, full for 1 round, fading over the next.

## Light emitters are deployables

A "light emitter" that abilities can target (Devour Light, Lay Hands) is a deployable tagged `lightEmitter`, found via `findDeployables` (see `game/deployables/AGENTS.md`). Light sources carry owner/team; only the caster's team can consume them. Campfires and crystals are listed by `SpecialTileManager` but are ownerless story objects, so abilities never find them. World-modifier lights are likewise ownerless.

## Proximity-activated tiles (wall crystals)

A special tile def with `proximityActivation` (`storylines/specialTileDefs.ts`) starts `dormant`: it emits no light, is not an AI light, defend point or active emitter. `SpecialTileManager.tickProximityActivations` fills `activationProgress` (world time) while a living player-controlled unit is within `radiusTiles` (Chebyshev) and drains it otherwise; at full the tile wakes for good, its `emitsLight` takes over and `special_tile_activated` fires. `SpecialTileRenderer` draws the progress ring for any such tile. A def with `visibleInDarkness` (wall crystals) is drawn above the darkness and fog overlays, so unlit crystals still show in the dark. A def with `litWhileDormant` (seals) is a beacon: its `emitsLight` shines while dormant too. Ask `isSpecialTileShining` whether a tile gives light, never `dormant`. Rune glyphs show only in FireLight (`runeRevealingLight`).

`WallCrystal` is the first user (`CourtCrystal` is the same in a grander look): FireLight (lights the way, no DayLight damage), 2 s within 2 tiles. Castle missions spread them along walls with `terrain/mapTools/wallLightSpots.ts` (see `missions/castle/AGENTS.md`).

## Lifted dark

`engine.liftDarkFloor(sourceId, cells)`: tile darkness and timed pitch dark on those cells do nothing and are not drawn, until the source holds other cells (`liftedDark.ts`, `GameState.liftedDark`). Nothing is removed and its time runs on, so what is left comes back. The dark behind the edge cannot be lifted. A moving light with `liftsDark` does it (`directors/lightPath`).

`getTileDarkness` still answers the darkness that is there; what dims light is `TileDarknessField.dimmingAt`. Draw from `timedCells()` and `shownEntries()`, which leave lifted cells out.

## Two-grid design — critical distinction

There are **two separate light grids** with different semantics:

| Grid | How to read | What it represents |
|------|-------------|-------------------|
| `lightTileGrid` (animated) | `ctx.getLightAt(col, row)` / `getLightIntensity` | What the **player currently sees** — smoothly animated, lags behind source changes by up to several seconds |
| Fresh target grid | `computeLightChannelGrid(ctx.getAllLightSources())` | The **instantaneous target** — reflects current sources immediately, before any animation catch-up |

**Always use `ctx.getLightAt()` / `getLightIntensity()` for gameplay decisions that must match the visual** (spawn darkness checks, corruption triggers, DayLight damage, etc.). Using a fresh `computeLightChannelGrid` for these checks causes entities to react to light states the player cannot yet see.

The code currently lives in `GameEngine.ts` and related files; this folder is the intended home for a future `LightingEngine` extraction.

## Key files

| File | Owns |
|------|------|
| `game/lighting/lightTypes.ts` | `LightType`, render priority, tints, visibility helper |
| `game/lighting/pitchDark.ts` | Floor no light reaches: timed cells and the dark edge |
| `game/lighting/liftedDark.ts` | Cells whose dark does nothing for now |
| `game/lighting/dayLightDamage.ts` | DayLight DoT constants + tick |
| `game/lighting/dayLightClearsDarkness.ts` | DayLight wearing tile darkness away |
| `game/lighting/dayLightVfx.ts` | DayLight combat VFX constants, disk-pulse envelope, tile collect |
| `game/LightGrid.ts` | Stateless multi-channel math: flat zone + FireLight falloff, overlap methods, void pool |
| `game/lightTileGrid/LightTileGrid.ts` | Persistent animated channels + void; checkpoint migrate from legacy single-channel |
| `game/lightSources/LightSource.ts` | Runtime emitter: amount, radius, `lightType`, decay |
| `game/lightSources/LightSourceManager.ts` | Follow-unit, decays, grid inputs; deployable provider for lights |
| `game/darknessLevels.ts` | Threshold constants (FULL_DARKNESS, BRIGHT_LIGHT, SUNLIGHT, etc.) |
| `game/lightHate.ts` | Light Hate keyword: enemies weakened when tile reaches bright light threshold |
| `game/managers/SpecialTileManager.ts` | Campfire/crystal light decay; builds typed grid inputs |
| `game/GameEngine.ts` | `setMissionLightConfig`, `applyInstantLightingPass`, `initLightGrid`, `runLightGameTick`, `getLightAt`, `getLightIntensity`, `getDominantLightType`, `getAllLightSources` |
