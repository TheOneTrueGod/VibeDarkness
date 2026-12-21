# Earth Core (Ability group **05**)

This folder is **`05_earth_core`**: all player-facing Earth skill cards use **4-digit ids starting with `05`** (`AbilityGroupId.Earth` in `card_defs/AbilityGroupId.ts`). The narrative name is “Earth Core” or “earth skills.”

For long-form design history and future slices, see `Plans/plan.md` (Earth Core Skill Tree).

## Player profile

Earth Core is for players who want to **own space through terrain** and **convert defense into pressure or support**. The fantasy is reading the battlefield through stone, shaping rock, and riding a separate pacing layer (Resonance) that rewards fighting *on* and *through* stone. It fits both **ranged control** and **melee bruiser / ally support** without forcing a single playstyle: you can lean artillery and zone denial, or brawl and prop up the team with armour and strips.

## Two build lanes + shared spine

The tree is intentionally **split** so both fantasies share one identity:

1. **Shared / core lane** (both builds): baseline **Tremorsense**-style awareness, the **Resonance** rules, and **Rock Armour**-style defense—so every Earth user “speaks stone” the same way.
2. **Ranged / Tremors lane**: **Fault Harvest**, **Stone Tomb**, **Knock** (with **Stonephase**), **Seismic Guard**, **Anchored Tremor**, **Stoney Punch**—terrain creation, line play through rock, and area pressure.
3. **Melee / bruiser–support lane**: **Impact Conversion**, **Bedrock Scavenger**, **Deep Resonance**, **Shaking Ground**, **Earthern Punch**, **Shatter**—sustain, resonance from contact and armour events, and burst that cares about stone.

Abilities are generally **usable off stone** but **stronger on or through stone**; that is the main expression of the “stone synergy” rule in card text and implementation.

## Mechanics in play

| Theme | Role in Earth Core |
|--------|-------------------|
| **Tremorsense** | Reveal and interact with enemies in a **shared diameter** (tuning: `EARTH_CORE_SHARED_DIAMETER` in `earthCoreConstants.ts`). Helpers in `abilities/earthCoreHelpers.ts` centralize “on stone” and distance checks. |
| **Stone / terrain** | Earth uses a **sparse floor tile layer** (`FloorTile`: `terrainType` + optional `destructible` with health). Intact **Rock** counts as “on stone”; destroyed rock becomes **`TerrainType.Gravel`** (passable, not stone; segments can also be painted with it). **Stone durability** and damage per instance are tuned in `earthCoreConstants.ts` and applied via `TerrainManager` / `TerrainLayerManager`. Sprite damage tiers are render-only (derived from `health / maxHealth`). |
| **Stonephase** | **Projectiles** can be granted rules so travel **inside rock** does not eat range / durability the same way as in air (see **Knock** and projectile pipeline). |
| **Armour (Rock / Earth)** | Multiple abilities grant or spend armour; some paths use **per-source caps and diminishing returns** (see below). **Armour break** and **armour lost to damage** feed **Resonance** in some passives. |
| **Tremor / pulse effects** | Field and pulse skills (e.g. **Anchored Tremor**, **Shaking Ground**) build on the same “stone matters” and shared-radius vocabulary. |

## Abilities on the shared systems

These two were ported off one-off code onto the shared cast pipeline. Timings and numbers live in `earthCoreConstants.ts`. Tests are `0530Ability.test.ts` and `0537Ability.test.ts` beside each ability, and `abilities/validatePick.test.ts`. AbilityTest scenarios are in `testing/scenarios/abilities/earthCoreScenarios.ts`.

- **Stone Tomb (0530)**: costs rock. A windup shakes the caster while the Earth spell circle (`style: 'earth'`, `game/spellCircles/`) lifts a ring of stones that slam down as stage 1 lands. Then, as late as possible (when the punch starts sliding in), a gated select for a plus-shaped tile area (`TileAreaHitboxSpec`, chebyshev anchor). The marked tiles rumble until stage 1 lands. Stage 1 is a punch: a `CasterSlide` slide-in interval, then the stage interval, whose Instant on entry is the impact and whose second `CasterSlide` slides back out. Stage 2 has no punch; its Instant fires while the caster stays still. Stage 1 deals damage to enemies in the centre tile, knocks back every unit there (allies undamaged), then raises rock on the centre. The knockback is applied before the rock. A unit standing in the centre is pushed out through the new rock by the knockback escape (see `abilities/AGENTS.md`). Stage 2 lands a fixed gap later. It deals damage across the plus, skipping any unit stage 1 already struck (each unit takes the tomb's damage once per cast, via `abilities/castHitMemory.ts`), and lays gravel (Rubble, `TerrainManager.createRubble`) on the four outer tiles, so only the centre becomes rock. Movement is locked until the end of the stage 2 window. Both stages scour the ground layer (any team) on the tiles they affect: ground effects such as bramble are erased from the centre at stage 1 and from the whole plus at stage 2. The air layer is untouched.
- **Rock Spike (0537)**: costs rock (`ROCK_SPIKE_ROCK_COST`) and banks none from the rock it rips up. A select for an intact rock (validated with `TerrainManager.isIntactRockAt`), a windup that shakes the caster, and the rock is destroyed at the end of the windup (`destroyRock`). A light Earth spell circle (`style: 'earth_light'`) plays twice: over the windup, landing as the rock breaks, and over the charge beat after the direction pick, landing as the rock appears. Then a select for a cardinal direction from a spawn tile next to the caster (validated as a spawn tile). The punch slides the caster, and a held projectile carries the rock. It is released at the end of the punch's launch window and flies with `stopsAtWalls` and a `hitPolicy` with a fixed number of damaging hits, a side knockback on every hit, and knockback-only overflow after the damaging hits run out. On expiry it raises rock on its resting tile. If the cast is interrupted during the punch, the held rock settles on the spawn tile instead. An interrupt that lands during the cooldown ends the cooldown. The flying rock scours the ground layer (any team) along its path, using its radius as the sweep width. Ground effects such as bramble disappear from the tiles it passes over, and the air layer is untouched.
- **Shared terrain helpers**: `TerrainManager` gained `isInBounds`, `isIntactRockAt`, `destroyRock` and a projectile obstruction query (floor layer included). Earth abilities should use these instead of local bounds or rock checks. `getUnitsInTiles` is the tile-area occupancy query. Do not use `CellOccupancyManager` for it.
- **Rock and water**: stone placed on water raises the ground by water levels instead (see `terrain/AGENTS.md`): rock by 2, gravel by 1, applied in `createOrMarkRock` / `createRubble`. Stone Tomb on regular water leaves a gravel centre and shallow-water arms. Rock Spike collides with any water (`WATER_TERRAIN_TYPES`); the rock is lost and the first water tile it reaches is raised by 2 (`Projectile.stoppedAtTerrain`).
- **Breaking rock pays out**: Digging Claws bores through rock it may break (`Dash.withBoreThroughTerrain`), breaking each tile it enters, and stops at any other wall (Brick without access included). Rock Spike may pick a Brick tile (access or not) as its source and leaves it standing (`isUnbrokenSlideSource`). Gather Stone breaks every rock tile in its patch (`TerrainStrike.breakRock`); Brick in the patch is never damaged but banks `GATHER_STONE_BRICK_ROCK_RESOURCE` rock, and Gravel banks `GATHER_STONE_GRAVEL_ROCK_RESOURCE` rock and is scraped to Dirt (`TerrainStrike.siphon`, `TerrainManager.convertFloorTile`). Both reward the break through `ON_ROCK_BROKEN` rules: Digging Claws banks rock and restores a use of each rock throw per tile; Gather Stone restores a use of each rock throw per 2 tiles (`everyNthEvent`). The rock-throw family is `ROCK_THROW_ABILITY_IDS` (`card_defs/rockThrowFamily.ts`). While aiming, Gather Stone labels the rock the patch will bank in its centre ("+N" and the rock icon, through the `resourceIcon` label option; `TerrainStrike.preview`, capped at the room left in the caster's rock) and, with Grinding Debris, rings the enemies the rubble strike will hit in red (`SelectTargetDef.renderPreviewExtras`).
- **Stuck units**: the rock raised under a unit is handled by the existing Entombed and wall-unstick systems (`game/units/unitWallUnstick.ts`). Earth abilities do not add their own escape logic.
- **Chapter 3 upgrades** (rank 12, so the chapter 3 research campsites can offer them; the training campsite offers Training upgrades instead): **Grinding Debris** turns on Gather Stone's rubble strike. **Rock Wall** and **Impact Wall** do not modify their base abilities: each research replaces the base card with a new card of the same name (`replaceCard`), built from the base ability's builder with `wall: true` (`buildStoneTombAbility`, `buildRockSpikeAbility`). The new card has a mode strip that swaps the slot back to the base card (`abilityModes.modeAbilityIds`, like Ice Claws / Bloody Claws), falls back to it when the wall can't be paid for (`fallbackMode`), and each card keeps its own uses. **Rock Wall (0539)** raises a 3x1 stone line across the caster's front (aimed within 22.5° of a diagonal, the same 3 stones run diagonally: `wallAxisAcrossWithDiagonals`, `tileShapes.wall` diagonal axes), with gravel on every tile that touches that line (15 damage on the stone, 9 on the gravel), for 5 rock (`ROCK_WALL_ROCK_COST`). **Impact Wall (0538)** punches three rocks side by side (the picked tile and the two beside it), each with the full effect but striking each unit once between them (`ProjectileLaunch.withLanes`, a shared projectile hit group); each rests as its own rock tile and hits for 10 instead of 12, for 2 rock, with 3 uses per round (`IMPACT_WALL_*`). **Hurling Claws** makes every rock tile Digging Claws breaks fly at the nearest enemy within throw range of that tile, as an ordinary Throw Rock rock (an `ON_ROCK_BROKEN` rule with the `launchProjectileAtNearestEnemy` effect, gated by `casterHasResearchNode`). The wall footprint is `stoneWall.ts` (`tileShapes.wall` / `surround`, `wallAxisAcross`).

## Resources

### Resonance (`resourceId: 'resonance'`)

- **Role**: Earth’s **combat resource** (separate from campaign “elements” in the lobby). Spent on some actives; generated by passives and events.
- **Numbers**: **Max** and **gain chunk sizes** live in `earthCoreConstants.ts` (single source of truth for cards and `Resonance` resource class).
- **How it works in code**: `resources/Resonance.ts` subscribes to engine events, e.g. **round start** (first round onwards), **nearby stone damaged** (only when **self or ally** caused the damage), and **Impact Conversion**’s hook when **armour is removed by incoming damage**. **Fault Harvest** adds Resonance on **your armour breaking** via its passive wiring.
- **Design vs implementation**: Constants also describe **per-second gain while standing on stone** and other pacing knobs; not every constant may be wired into ticks yet—check `Resonance` and engine hooks before assuming a trigger exists.

### Stone (terrain as positioning + triggers)

Stone is not a numeric UI resource, but it **gates strength** and **feeds Resonance** through **damage to nearby stone** events. Creating, cracking, and consuming rock is part of the kit’s **economy of space**.

## How to create or change Earth Core skills

1. **Read this file** when touching any **`05xx`** card, shared Earth constants, or Earth-related engine hooks.
2. **Ids**: New cards use `05` + two-digit index; register the ability in `abilities/AbilityRegistry.ts` and the card in `card_defs/index.ts` (see `card_defs/SKILL.md`).
3. **Tuning shared by the whole tree**: prefer adding or reusing entries in `05_earth_core/earthCoreConstants.ts` instead of magic numbers in a single ability file.
4. **Shared behaviour**: put reusable logic in `abilities/earthCoreHelpers.ts`, `abilities/earthCoreArmour.ts`, `abilities/earthCoreMeleePassives.ts`, or the engine/terrain layer—not copy-pasted across `05_earth_core` folders.
5. **Co-locate** the card under `05_earth_core/####_Name/####Ability.ts`. Optional shared snippets used only by Earth cards can live under e.g. `05_earth_core/0527_EarthCoreShared/`.
6. **Tests**: add or extend tests next to the ability or under existing Earth test files; use the **ability-tests** skill when adding scenario coverage.

## Where Earth Core diverges from common patterns

Document new quirks here as they appear.

- **Two armour helper surfaces**: `abilities/earthCoreArmour.ts` implements **per-source** `sourceMax` and **diminishing** gains for the design in `Plans/plan.md`. `05_earth_core/0527_EarthCoreShared/earthCoreArmour.ts` is a **simpler pool** (`get` / `add` / `spend`) used by some cards (e.g. **Seismic Guard**, **Stoney Punch**, **Fault Harvest** reads). **Do not mix** the two on the same unit for the same effect without checking stack rules—pick the helper that matches the design of the source.
- **Resonance is event-driven**: gains are not always visible in the ability’s `doCardEffect`; they may live in `Resonance`, `GameEngine`, or `abilityEvents` / passives.
- **Stonephase and terrain** need changes in **projectile** and **terrain** code, not only in the card def.
- **Utility group `06`**: cross-theme tools live under `card_defs/utility/`, not in this folder—only **05** Earth kit belongs here.

## Pattern for other skill trees

When adding a new `AbilityGroupId` line:

- Use folder name **`NN_short_name/`** (two-digit group + short slug).
- Add **`ShortNameCore.md`** inside that folder (this file is the template for **05** / Earth).
- Link the doc from `card_defs/SKILL.md` under **Skill trees and `AbilityGroupId`**.
