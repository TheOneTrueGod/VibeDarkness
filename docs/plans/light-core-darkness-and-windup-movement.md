> **Completed 2026-11-28.** Windup movement presets (stopped / heavy / medium default / light / swift, with an auto `{Swift}` keyword) read in `getUnitEffectiveSpeed`, and every ability migrated to keep its feel (only the Decision 9 snaps changed). A per-tile darkness field in the lighting engine attenuates light through darkened tiles and dims ambient there, with subtle darkness puffs. Gather Light marks a 3x3 within 3 tiles (13-tile diamond with the single-rank `gather_light` node) for 0.5 Light per lit tile. Light Core carries a brightness 2 follow-light. Shield of Light blocks a chosen arc with Create Shield's break-off, plus its HP shield. Lint, tsc, 269 unit tests and 204 sim tests pass; nothing committed. Follow-ups: the Light max of 5 caps the 13-tile diamond (6.5) at 5; `npm run lint:changed` overflows the Windows command line on big change sets.

# Light Core rework (tile darkness, carried light, Shield of Light block) + windup movement presets

## Goal

1. **Gather Light (0804)** targets a 3x3 patch up to 3 tiles away (like Gather Stone 0536). Every tile in the patch with brightness above 0 gets **Darkness 1**: light entering that tile loses 1 more, so lights shining through it reach less far and the tile itself goes dark sooner. Each darkened tile gives the caster **0.5 Light** (a full 3x3 = 4.5). The patch can only be picked if at least one of its tiles is lit. Darkened tiles show faint dark puffs; more darkness, more puffs, always subtle.
2. **Gather Light research node (`gather_light`, tier 12)** becomes one rank: the patch also takes the tile 2 steps out in each cardinal direction (a 13-tile diamond, `tileShapes.disc(2)`).
3. **Light Core** makes its wearer give off a brightness 2 light at all times.
4. **Shield of Light (0805)** also blocks an arc in a chosen direction (picked when you cast), tinted yellow, with Create Shield's (1008) early break-off: halfway through you can use another ability or pass to keep blocking. The HP shield stays.
5. **Windup movement presets**, a reusable system replacing ad-hoc movement penalty numbers:

| Preset | Speed during windup | Shown to players |
|--------|---------------------|------------------|
| `stopped` | 0% | hidden (felt) |
| `heavy` | 25% | hidden |
| `medium` | 50% (**default for abilities**) | hidden |
| `light` | 75% | hidden |
| `swift` | 100% | `{Swift}` keyword on the card |

   Existing abilities keep their feel (see the audit in Appendix A). Shield of Light is `stopped`, Gather Light `medium`, Light Blast `light`.

## Engine framing (build the engine, not the feature)

- **Windup movement** is a def property (`windupMovement`, `windupMovementUntil`) read in one place (`getUnitEffectiveSpeed`), not code in each ability. The `Swift` keyword comes from the def, through `getDerivedAbilityTooltipLines`, so no card writes it by hand.
- **Tile darkness** is a general per-tile light-absorption field on the lighting engine (`TileDarknessField`), not a Gather Light special case. Any later ability (a dark creature's shroud, a smoke cloud, a "dim" research) can add darkness through one entry point, `engine.addTileDarkness`, which fires an EventBus event. It works through the existing light-occlusion line tracing, so every reader of the light grid (corruption, DayLight damage, darkness spawns, Light Hate, AI) sees it.
- **Carried light** is an item property (`ItemDef.carriedLight`), like `roundStartRecoveryCharges`, so any future item (a lantern, a torch core) can use it. The follow-light goes out when its unit dies (`LightSource.extinguishWithFollowedUnit`), which lanternite-style lights can reuse.
- **Directional shield with a windup**: `defineDirectionalShield` gains an optional windup and a block-start behaviour, so any shield can have a cast-in time and an on-raise effect. Shield of Light is the first user.

## Decisions (defaults; change before running if wanted)

1. **Darkness lasts the whole battle and stacks.** Gathering the same lit tile again adds another 1. No cap.
2. **What darkness affects:** each positive light source's contribution to a tile drops by the total darkness on the tile line from the source to that tile (the source's own tile is skipped, the destination tile is counted), never below 0. Ambient light (`globalLightLevel`, when above 0) at a tile drops by that tile's own darkness, never below 0. Void darkness (negative sources) is unaffected.
3. **Eligible tile = `engine.getLightAt(col, row) > 0`** (the animated grid players see), checked when the patch is picked (`validatePick`) and again when the cast resolves. A patch that has no lit tiles left at resolve does nothing and grants nothing.
4. **Gather Light keeps** Devour Light (+1), Light Imbuement, the bright light it drops at the caster and the homing orbs (now flying from each darkened tile). The old random-10-tiles-in-5x5 permanent negative light sources are removed.
5. **Gather Light amount:** `GATHER_LIGHT_LIGHT_PER_TILE = 0.5`, `GATHER_LIGHT_TILE_DARKNESS = 1`. The old flat 2 Light and the `resourceGainFlat` research bonus go away. Range `GATHER_LIGHT_MAX_TILE_OFFSET = 3` (Chebyshev, patch centre to caster tile).
6. **Research node:** `gather_light` keeps its tier, cost and position; `levels` is removed (single rank). Its modifier becomes `addTags: [GATHER_LIGHT_WIDE_TAG]` (same pattern as Shield of Light's flare tag). Characters that bought rank 2 just keep the node.
7. **Carried light:** brightness (`lightAmount`) 2, radius 1, FireLight, ownerless (so Devour Light can never eat it), follows the unit, goes out when the unit dies. Constants in `017_core_light.ts`.
8. **Shield of Light timing:** windup 0.3s (unchanged; the direction is picked at cast start), then a 3s block with the break-off at 1.5s (Create Shield's numbers). The HP shield (20, holds half a round then drains) and Blinding Flare fire when the block starts. Block colours: `LIGHT_SHIELD_COLOR` fill / `LIGHT_SHIELD_COLOR_INNER` stroke, yellow block sparks. Movement is `stopped` for the windup and the block.
9. **Migration snapping** (windup-only and whole-cast values become presets; see Appendix A): `0.3 → heavy (0.25)`, Bulwark `0.4 → medium (0.5)`, Light Blast `0.4 → light (0.75)`, `0.5 → medium`, `0 → stopped`, full speed with a windup → `swift`. **Not snapped:** the directional-shield block-hold penalty (`DIRECTIONAL_SHIELD_MOVEMENT_PENALTY = 0.1`, it is a "while blocking" rule, not a windup) and Collapse's combo-cooldown `0.8`.
10. **The windup window** is `[0, windupMovementUntil ?? prefireTime)` of cast elapsed time (the local clock `getUnitEffectiveSpeed` already uses). Abilities with no window (`prefireTime` 0 and no `windupMovementUntil`) never show Swift.
11. **No commits.** Workers leave changes in the working tree; the user commits.

## Steps

### Step 1: Windup movement presets (contracts + engine wiring + archetypes)
Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/abilities/windupMovement.ts` (new), `app/js/games/minion_battles/abilities/windupMovement.test.ts` (new), `app/js/games/minion_battles/abilities/Ability.ts`, `app/js/games/minion_battles/game/units/unitAbilityQueries.ts`, `app/js/games/minion_battles/abilities/defineAbility.ts`, `app/js/games/minion_battles/abilities/AbilityBase.ts`, `app/js/games/minion_battles/abilities/templates/ChargeAttack.ts`, `app/js/games/minion_battles/abilities/templates/MultiChargeAttack.ts`, every file in `app/js/games/minion_battles/abilities/archetypes/` that builds an `AbilityStatic` from a config (config passthrough only), `app/js/games/minion_battles/abilities/abilityTooltipLines.ts`, `app/js/games/minion_battles/abilities/keywords/keywordRegistry.ts`, `app/js/games/minion_battles/abilities/AGENTS.md`, `.claude/skills/creating-an-ability/SKILL.md`

- [x] Create `abilities/windupMovement.ts` with exactly this contract (keep it import-light: type imports only, tooltips load it):
  ```ts
  export type WindupMovementPreset = 'stopped' | 'heavy' | 'medium' | 'light' | 'swift';
  export const WINDUP_MOVEMENT_MULTIPLIERS: Readonly<Record<WindupMovementPreset, number>> =
      { stopped: 0, heavy: 0.25, medium: 0.5, light: 0.75, swift: 1 };
  export const DEFAULT_WINDUP_MOVEMENT: WindupMovementPreset = 'medium';
  type WindupMovementDef = Pick<AbilityStatic, 'prefireTime' | 'windupMovement' | 'windupMovementUntil'>;
  export function resolveWindupMovement(ability: WindupMovementDef): WindupMovementPreset;      // ?? DEFAULT
  export function getWindupMovementWindowEnd(ability: WindupMovementDef): number;            // windupMovementUntil ?? prefireTime ?? 0
  /** Speed multiplier from the preset at this cast elapsed time; 1 outside [0, windowEnd). */
  export function getWindupMovementMultiplier(ability: WindupMovementDef, castElapsed: number): number;
  /** True when the preset is swift and the window is longer than 0. */
  export function isSwiftAbility(ability: WindupMovementDef): boolean;
  export const SWIFT_KEYWORD_TOOLTIP_LINE = '{Swift}';
  ```
- [x] Add to `AbilityStatic` in `abilities/Ability.ts`, with doc comments: `windupMovement?: WindupMovementPreset` ("how fast the caster may walk during the windup; omitted = medium") and `windupMovementUntil?: number` ("end of the window in cast seconds; omitted = prefireTime").
- [x] In `getUnitEffectiveSpeed` (`game/units/unitAbilityQueries.ts`), fold `getWindupMovementMultiplier(ability, currentTime)` into `lowestPenalty` with `Math.min`, alongside the existing `MOVEMENT_PENALTY` states (both stay: custom states still work and the lowest wins). This is the only place the preset is read.
- [x] Replace the old implicit defaults so behaviour does not change by accident:
  - `defineAbility`: the deprecated `movementLock: { until }` now maps to `windupMovement: 'stopped', windupMovementUntil: until` (unless the input sets its own); the default `getAbilityStates` stays `[]`. Pass `windupMovement` / `windupMovementUntil` through.
  - `AbilityBase`: the default `getAbilityStates` returns `[]`, and the class declares `windupMovement: WindupMovementPreset = 'stopped'` (same feel as the old "amount 0 before prefire" default). Check `ChargeAttack` / `MultiChargeAttack` keep their current speeds.
  - Every archetype in `abilities/archetypes/` that builds an `AbilityStatic` from a config (`defineDirectionalShield`, `defineConjure`, `defineLobbedBlast`, `defineThrownWeapon`, and any other there): add optional `windupMovement` / `windupMovementUntil` config fields and pass them through. Do **not** change any archetype's movement numbers or the directional-shield `movementPenalty` default here; the migration steps set values per card. (Step 9 extends `defineDirectionalShield` further; keep this edit to the passthrough.)
- [x] Swift keyword: register a glossary term in `keywords/keywordRegistry.ts` (`title: 'Swift'`, `matches: ['swift']`, `description: 'You can move at full speed while you prepare this.'`; check `.claude/skills/narrative/writing-style-abilities/STYLE.md`). Also register a `Darkness` glossary term for Step 8's tooltip (`title: 'Darkness'`, matches so that `{Darkness 1}` / `{Darkness N}` gets the card — check how `Bright X` / `Combo` match numbered text; description: `Light entering this tile is that much dimmer.`). In `getDerivedAbilityTooltipLines` (`abilityTooltipLines.ts`) push `SWIFT_KEYWORD_TOOLTIP_LINE` when `isSwiftAbility(ability)` (widen the `Pick` type to include the three fields).
- [x] Tests in `abilities/windupMovement.test.ts`: the multiplier per preset inside / outside the window; default is medium; `windupMovementUntil` overrides `prefireTime`; `getUnitEffectiveSpeed` gives `speed * 0.5` mid-windup for an ability with no preset, `speed * 1` for swift, and the lower of preset and a custom `MOVEMENT_PENALTY` state; Swift line appears in `getAbilityTooltipLines` only for swift abilities with a window. Register throwaway abilities with `registerAbilityForTest`.
- [x] Docs: a short "Windup movement" section in `abilities/AGENTS.md` (presets table, window rule, Swift is the only visible one, prefer the def field over custom `getAbilityStates`), and one line in the creating-an-ability skill telling authors to pick a preset.
- Worker report:
  - All items done: `windupMovement.ts` per contract (type imports only); `AbilityStatic.windupMovement` / `windupMovementUntil`; `getUnitEffectiveSpeed` folds the preset in with `Math.min`; `defineAbility` maps `movementLock` to stopped + until; `AbilityBase` defaults to `windupMovement = 'stopped'` with `[]` states (ChargeAttack / MultiChargeAttack unchanged); passthrough added to `defineConjure`, `defineDirectionalShield`, `defineLobbedBlast`, `defineThrownWeapon`, `defineDashStrikeAttack`, `defineMeleeStrike`, `defineConeStrike`, `defineGunAbility`, `BasicAttackBuilder`; `Swift` and `Darkness` glossary terms (trailing number stripped when matching); `{Swift}` derived tooltip line; tests written (not run); AGENTS + skill docs.
  - Note for migrations: every ability without a preset now gets medium before `prefireTime`, so each 1.00 row in Appendix A needs an explicit `swift`. `defineConjure` (Create Sword / Mace) should set the preset to match its `moveMult`.
- Verify: `abilities/windupMovement.test.ts`

### Step 2: Tile darkness field in the lighting engine
Depends on: none
Model: sonnet (careful: determinism, serialization and the light hot path; read `game/lighting/AGENTS.md` first)
Files: `app/js/games/minion_battles/game/lighting/tileDarkness.ts` (new), `app/js/games/minion_battles/game/lighting/tileDarkness.test.ts` (new), `app/js/games/minion_battles/game/lighting/lightOcclusion.ts`, `app/js/games/minion_battles/game/LightGrid.ts`, `app/js/games/minion_battles/game/lighting/LightingSystem.ts`, `app/js/games/minion_battles/game/GameState.ts`, `app/js/games/minion_battles/game/engineSerialization.ts`, `app/js/games/minion_battles/game/GameEngine.ts`, `app/js/games/minion_battles/game/EngineContext.ts`, `app/js/games/minion_battles/abilities/AbilityEngineContext.ts` (only if it does not already extend `EngineContext`), the EventBus event-type file (wherever `special_tile_activated` is declared), `app/js/games/minion_battles/game/Fingerprint.ts` (only if it hashes light sources), `app/js/games/minion_battles/game/lighting/AGENTS.md`

- [x] `game/lighting/tileDarkness.ts`: `export class TileDarknessField` holding per-tile darkness (≥ 0, additive). Contract:
  ```ts
  export interface SerializedTileDarknessEntry { col: number; row: number; amount: number }
  export class TileDarknessField {
      add(col: number, row: number, amount: number): number;   // returns the new total; ignores amount <= 0
      get(col: number, row: number): number;                   // 0 when none
      isEmpty(): boolean;
      /** Bumped on every change; caches key on it. */
      readonly epoch: number;
      entries(): SerializedTileDarknessEntry[];                // stable order (row, then col) for determinism
      toJSON(): SerializedTileDarknessEntry[];
      static fromJSON(data: SerializedTileDarknessEntry[] | undefined): TileDarknessField;
  }
  ```
- [x] Own it on `GameState` (`tileDarkness = new TileDarknessField()`), serialize as optional `tileDarkness` on `SerializedGameState` in `engineSerialization.ts` (omit when empty; missing = empty on load). Include it in `Fingerprint.ts` if that hashes lighting state.
- [x] One entry point on `GameEngine` (and declared on `EngineContext` so abilities can call it): `addTileDarkness(col: number, row: number, amount: number, source?: { unitId?: string; abilityId?: string }): void` and `getTileDarkness(col: number, row: number): number`. `addTileDarkness` skips out-of-bounds tiles and emits a `tile_darkness_changed` EventBus event `{ col, row, amount, total, unitId?, abilityId? }`.
- [x] Light attenuation through the occlusion cache (so every caller already passing `engine.getLightOcclusion()` gets it, no new call sites):
  - `LightOcclusionCache` takes an optional darkness reader (`darknessAt(col,row)`, `darknessEpoch()`, `hasDarkness()`). Add `getAttenuation(col, row, range): Float32Array | null` — null when there is no darkness anywhere (fast path); else per tile the sum of darkness on the tile line from the source to the tile, source tile excluded, destination included (walk with `forEachTileOnLine` from `terrain/tileLine.ts`; check its endpoint handling). Cache by the same key as masks and drop the attenuation cache when the darkness epoch changes (masks stay valid; they only depend on walls).
  - `computeLightChannelGrid` (`game/LightGrid.ts`): for positive contributions, `contrib = max(0, contrib - atten[idx])` before pushing; void contributions unchanged. Ambient: when `globalLightLevel > 0`, use `max(0, globalLightLevel - darknessAt(col,row))` for that tile's visibility. Without an occlusion object behaviour is exactly as today.
  - `LightingSystem.getLightOcclusion` wires the reader to `engine.state.tileDarkness`.
- [x] Measure the attenuation build with `tickPerformanceTracker` like `PERF_LIGHT_OCCLUSION` (reuse that key or add one).
- [x] Tests in `tileDarkness.test.ts`: field add/stack/serialize round trip; a source 3 tiles from a darkness-1 tile: the darkened tile and the tiles behind it on that line read 1 lower than without darkness, tiles off the line unchanged; a lit tile under ambient 3 with darkness 1 reads 2; darkness does not reduce void sources; a `GameEngine` checkpoint round trip (`toJSON`/`fromJSON`) keeps the darkness and the same light grid.
- [x] Docs: a "Tile darkness" section in `game/lighting/AGENTS.md` (what it is, the rule from Decision 2, `addTileDarkness` as the one entry point, the event).
- Worker report:
  - All items done: `TileDarknessField` per contract (epoch not bumped for amount <= 0); `GameState.tileDarkness`, serialized only when non-empty; `GameEngine.addTileDarkness` / `getTileDarkness` on `EngineContext`, emitting `tile_darkness_changed` (`TileDarknessChangedEvent` in `EventBus.ts`); `LightOcclusionCache` takes an optional `TileDarknessReader` (4th ctor arg) with `getAttenuation` / `darknessAt`; `computeLightChannelGrid` applies attenuation to positive contributions and dims ambient; perf reuses `PERF_LIGHT_OCCLUSION`; tests written (not run); AGENTS section added.
  - Outside the file list: `game/types.ts` got the optional `SerializedGameState.tileDarkness` field (that type lives there). No other step touches it. `Fingerprint.ts` and `AbilityEngineContext.ts` were left alone (no lighting hash; no `EngineContext` extension).
- Verify: `game/lighting/tileDarkness.test.ts`, `game/LightGrid.test.ts`, `game/lighting/lightOcclusion.test.ts`

### Step 3: Carried light item property (Light Core brightness 2)
Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/character_defs/items/types.ts`, `app/js/games/minion_battles/character_defs/items/core/017_core_light.ts`, `app/js/games/minion_battles/game/lightSources/carriedLight.ts` (new), `app/js/games/minion_battles/game/lightSources/carriedLight.test.ts` (new), `app/js/games/minion_battles/game/lightSources/LightSource.ts`, `app/js/games/minion_battles/game/lightSources/LightSourceManager.ts`, `app/js/games/minion_battles/storylines/BaseMissionDef.ts`, `app/js/games/minion_battles/testing/harness/buildTinyBattleEngine.ts`, `app/js/games/minion_battles/character_defs/AGENTS.md`

- [x] `ItemDef.carriedLight?: ItemCarriedLight` with `interface ItemCarriedLight { lightAmount: number; radius: number; lightType?: LightType }` (doc: "a light that follows the wearer for the whole battle and goes out when they die").
- [x] `LightSource` gets `extinguishWithFollowedUnit?: boolean` (serialized only when true). `LightSourceManager.update`: a follow-light with the flag whose unit is missing or dead becomes `active = false`.
- [x] `game/lightSources/carriedLight.ts`: `spawnCarriedLightsFromEquipment(engine: { addLightSource(ls: LightSource): void }, unit: Unit, equippedIds: string[]): LightSource[]` — one `LightSource` per equipped item with `carriedLight`, at the unit, `followUnitId: unit.id`, `extinguishWithFollowedUnit: true`, no decay, and **no owner/team fields** (so `findDeployables` / Devour Light never consume it; confirm in `game/deployables`).
- [x] Call it once when players are created: in `BaseMissionDef` right after `engine.addUnit(unit, 'initialGameSpawn')` (with `equippedIds`), and in `placePlayerFromLoadout` in the tiny harness (with `loadout.battleEquipmentIds`), mirroring `collectRoundStartRecoveryCharges`. Not on checkpoint load (the light source is serialized already).
- [x] `coreLightItem.carriedLight = { lightAmount: LIGHT_CORE_CARRIED_LIGHT_AMOUNT (2), radius: LIGHT_CORE_CARRIED_LIGHT_RADIUS (1) }` (constants exported from that file).
- [x] Tests in `carriedLight.test.ts`: `placePlayerFromLoadout` with the Light Core creates one active follow-light of brightness 2 on the player's tile; it moves with the player after a tick; it goes inactive when the player dies; a non-Light-Core loadout creates none; it survives an engine `toJSON`/`fromJSON` without doubling.
- [x] Docs: one line in `character_defs/AGENTS.md` about `carriedLight`.
- Worker report:
  - All items done: `ItemCarriedLight` + `ItemDef.carriedLight`; `LightSource.extinguishWithFollowedUnit` (serialized only when true) handled in `LightSourceManager.update`; `spawnCarriedLightsFromEquipment` (ownerless, `noDecay`, `roundsTotal: 9999` since `Infinity` serializes to null); called in `BaseMissionDef` after `addUnit` and in `placePlayerFromLoadout`; Light Core constants 2 / 1; 5 tests written (not run); AGENTS line added.
  - Note: `placePlayerAndDummy` does not spawn carried lights; Step 10's carried-light scenario must use `placePlayerFromLoadout`. Ownerless-means-not-devourable was checked only via `LightSourceManager.listDeployables`.
- Verify: `game/lightSources/carriedLight.test.ts`

### Step 4: Migrate basic weapons and shared families to presets
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/01*/**` (0101–0121 folders), `app/js/games/minion_battles/card_defs/0203_Pistol/**`, `app/js/games/minion_battles/card_defs/0204_SMG/**`, `app/js/games/minion_battles/card_defs/0205_Shotgun/**`, `app/js/games/minion_battles/card_defs/utility/**`, `app/js/games/minion_battles/card_defs/basicWeaponFamily.ts`, `app/js/games/minion_battles/card_defs/punchFamily.ts`, `app/js/games/minion_battles/card_defs/weaponSwingProfile.ts`, `app/js/games/minion_battles/card_defs/throwSharedTimings.ts`, `app/js/games/minion_battles/card_defs/throwNumbers.ts`, `app/js/games/minion_battles/abilities/WaitAbility.ts`, `app/js/games/minion_battles/card_defs/windupMigration.basic.test.ts` (new)

- [x] Using Appendix A and the rules in "Migration rules" below, give every ability in these files its preset: Dodge, Throw Torch, Pistol, SMG, Shotgun, Claw, Energy Blast, Cone of Light → `swift`; punches, swings, Laser Sword, Beast Claw → `stopped` (with `windupMovementUntil` where the current lock runs past `prefireTime`); Throw Knife / Rock / Charged Rock → `heavy` (`BASE_THROW_MOVEMENT_PENALTY = WINDUP_MOVEMENT_MULTIPLIERS.heavy`; keep the per-cast payload windows); Raise Shield, Laser Shield, Shining Block, Absorption Shield keep the directional-shield 0.1 block penalty (no change). Wait has no window: leave it.
- [x] Replace `return [{ state: AbilityState.MOVEMENT_PENALTY, data: { amount: 0 } }]`-style windup code with the def fields wherever the shape is "amount A until T"; keep a custom `getAbilityStates` only for other shapes, and use `WINDUP_MOVEMENT_MULTIPLIERS.*` there instead of literals.
- [x] Test `windupMigration.basic.test.ts`: for a handful of representative ids (Dodge, Punch, Swing Stick, Throw Rock, Pistol), the multiplier from `getUnitEffectiveSpeed` mid-windup equals the preset's (a functional check on the speed, not a list of every card).
- Worker report:
  - All items done: `swift` on 0101, 0111, 0114, 0121, 0203–0205, 0601; `stopped` replacing custom states on 0103, 0105, 0115 (they keep a `getAbilityStates(): []` stub since the field is required); `stopped` + until on 0112, 0116 (0.6), 0611 (`SWING2_END`), replacing `movementLock`; explicit `stopped` on the melee-strike punches 0117–0120; `heavy` on 0107, 0108, 0109 with `BASE_THROW_MOVEMENT_PENALTY = WINDUP_MOVEMENT_MULTIPLIERS.heavy`; shields unchanged; test written (not run).
  - Note: the rock throw profile still has a literal 0.15 windup penalty (not in Appendix A's snap list); the final audit diff will show whether it matters. `WaitAbility.ts`, `punchFamily.ts`, `basicWeaponFamily.ts`, `weaponSwingProfile.ts`, `throwNumbers.ts` needed no change.
- Verify: `card_defs/windupMigration.basic.test.ts`, `card_defs/throwComboCancel.test.ts`, `card_defs/throwRockProfile.test.ts`

### Step 5: Migrate player cores (not Light) to presets
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/03_blood_mage/**`, `app/js/games/minion_battles/card_defs/05_earth_core/**`, `app/js/games/minion_battles/card_defs/07_command_core/**`, `app/js/games/minion_battles/card_defs/09_gravity_core/**`, `app/js/games/minion_battles/card_defs/10_armory_core/**`, `app/js/games/minion_battles/card_defs/13_storm_core/**`, `app/js/games/minion_battles/card_defs/15_water/**`, `app/js/games/minion_battles/card_defs/windupMigration.cores.test.ts` (new)

- [x] Same rules as Step 4, from Appendix A. Highlights: Gravity Locus / Force Push / Lift / Gravity Shield / Thunderclap / Ice Shards / Blood Shard / Arc Bolt `0.3 → heavy` (whole-cast windows keep their `windupMovementUntil` or custom shape); Collapse's 0.8 combo cooldown stays a custom state; Create Sword / Create Mace `0.5 → medium`; Stone Tomb, Rock Slide, Gather Stone, Pounce, Dog Bite, Charge Sword/Mace, Whirl, Deploy Turret, Repair Post, Bloody Claws, Ice Claws `→ stopped`; full-speed abilities with a window (Earthern Punch, Shaking Ground, Shatter, Knock, Anchored Tremor, Stoney Punch, Digging Claws, Fling Thorns, Bramble Patch 0707, Spirit Storm, Displacement Strike 0716, Ease Burdens, Blood Mend, Burst, Blood Pact, Frozen Field, Throw Sword, Release Charge, Throw Shield, Static Step, Chain Lightning) `→ swift`. Create Shield (1008) keeps its 0.1 block penalty. Do not edit `abilities/archetypes/*` (Steps 1 and 9 own them).
- [x] Test `windupMigration.cores.test.ts`: representative ids (Gather Stone stopped, Force Push heavy, Create Sword medium, Earthern Punch swift + Swift tooltip line) checked through `getUnitEffectiveSpeed` / `getAbilityTooltipLines`.
- Worker report:
  - All items done: `swift` on 0301, 0302, 0305, 0524–0526, 0531–0534, 0705, 0707, 0713, 0716, 0905 (its 0.8 combo-cooldown state kept), 0906, 1302, 1303, 1503, 1003, 1009, 1010; `stopped` replacing `movementLock` on 0306, 0530, 0537, 1004, 1011, 1501 (with until) and 0706, 1002, 1006, 1007; `stopped` replacing custom code on 0536 and 0702 (stub `getAbilityStates(): []` kept); 0701 `stopped` (no runtime effect, `prefireTime` 0); `heavy` on 0901–0904 (until the old cast end, `GRAVITY_CAST_MOVE_MULT = WINDUP_MOVEMENT_MULTIPLIERS.heavy`), 1304 (until `COOLDOWN_END`), 0304, 1301, 1502 (custom throw states kept); `medium` on 1001, 1005; test written (not run).
  - Also updated existing tests that asserted the removed states: `0901`–`0904Ability.test.ts`, `0706Ability.test.ts` (add them to Step 11's run). `earth_core_throw_rock` is built by 0107's builder (Step 4). `GravityCore.md` still says "0.3" under Casting slow: Step 11 should fix that doc line.
- Verify: `card_defs/windupMigration.cores.test.ts`, `card_defs/05_earth_core/0536_GatherStone/0536Ability.test.ts`, `card_defs/10_armory_core/armoryCore.test.ts`

### Step 6: Migrate enemy abilities to presets
Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/0001_SlimeShot/**`, `app/js/games/minion_battles/card_defs/0008_ThornbinderBramble/**`, `app/js/games/minion_battles/card_defs/0010_LanterniteStrike/0010Ability.ts`, `app/js/games/minion_battles/card_defs/0016_ThornStomp/**`, `app/js/games/minion_battles/card_defs/0022_ThornbinderThornBurst/**`, `app/js/games/minion_battles/card_defs/dark_animals/**`, `app/js/games/minion_battles/card_defs/11_enemy_husk/**`, `app/js/games/minion_battles/card_defs/12_enemy_warden/**`, `app/js/games/minion_battles/card_defs/14_enemy_court_magician/**`, `app/js/games/minion_battles/card_defs/16_enemy_garden_heart/**`, `app/js/games/minion_battles/card_defs/windupMigration.enemies.test.ts` (new)

- [x] Same rules, from Appendix A. Wolf / boar / swarmling attacks, Husk Grasp, Gaoler's Hook, Execution Slam, Crystal Ram `→ stopped` (with `windupMovementUntil` where the lock runs past `prefireTime`); Bulwark `0.4 → medium`; every full-speed enemy ability with a window `→ swift`.
- [x] **`0010Ability.ts` has uncommitted user edits (and `0010Ability.test.ts` is untracked).** Only add the preset field there; never `git checkout`, `stash` or reformat the file, and leave `unitDef.ts` alone.
- [x] Test `windupMigration.enemies.test.ts`: Dark Wolf Bite stopped, Bulwark medium, Thorn Burst swift, via `getUnitEffectiveSpeed`.
- Worker report:
  - All items done: `swift` on 0001, 0008, 0010, 0016, 0022, 0017–0020, 1103, 1401–1403, 1405, 1407, 1490, 1601, 1602, 1604–1606, 1608; `stopped` + until on 0004 (`ACTIVE_END`), 0005, 1201 (`LAUNCH_END`), 1202 (`COOLDOWN_END`); Bulwark `medium` (`BULWARK_MOVEMENT_PENALTY = WINDUP_MOVEMENT_MULTIPLIERS.medium`). No edit needed for ChargeAttack-based 0003/0006/0007/0011/1101/1404 (AbilityBase stopped default) or 0012/0013 (melee-strike `movementLock`). `0010Ability.ts`: only the preset line added; the user's uncommitted edits are intact (checked by the orchestrator). Test written (not run).
- Verify: `card_defs/windupMigration.enemies.test.ts`, `card_defs/bossJuggernautCasts.test.ts`

### Step 7: Darkness puffs renderer
Depends on: Step 2
Model: sonnet
Files: `app/js/games/minion_battles/game/GameRenderer/renderers/TileDarknessRenderer.ts` (new), `app/js/games/minion_battles/game/GameRenderer/renderers/tileDarknessPuffs.ts` (new), `app/js/games/minion_battles/game/GameRenderer/renderers/tileDarknessPuffs.test.ts` (new), the `GameRenderer` file that creates and orders renderers (find where `TerrainEffectRenderer` is constructed), `app/js/components/minionBattlesHomePage/Ideas/storybook/entries/effectsStory.tsx`, `app/js/components/minionBattlesHomePage/Ideas/storybook/AGENTS.md`

- [x] `tileDarknessPuffs.ts`: a pure painter `drawTileDarknessPuffs(gr, tileCentreX, tileCentreY, darkness, wallTimeSec, seed)` plus `getTileDarknessPuffCount(darkness)` (e.g. `min(MAX, 2 * ceil(darkness))`). Puffs: small soft dark-purple/charcoal blobs drifting slowly inside the tile, low alpha (start near 0.12–0.18), deterministic per-tile layout from the seed, motion from wall time (render-only, never touches game state). Tune constants at the top of the file. More darkness → more puffs, still subtle.
- [x] `TileDarknessRenderer`: draws puffs for every entry of `engine.state.tileDarkness`, above the floor and terrain effects, below units and the darkness overlay (so it reads as part of the ground). Rebuild its tile list when the field's `epoch` changes; skip tiles off screen.
- [x] Storybook: add a **Tile darkness** card to `entries/effectsStory.tsx` (per the storybook AGENTS.md: a card on the shared `EffectStage`, with a `darkness` state control 1–4) so the look can be checked at `/campaign/ideas/storybook/effects`. Update the Effects line in the storybook AGENTS.md.
- [x] Test: puff count grows with darkness and is 0 at 0; the painter is deterministic for a seed.
- Worker report:
  - All items done: `tileDarknessPuffs.ts` (painter, `getTileDarknessPuffCount = min(14, 2*ceil(d))`, `tileDarknessSeed`; ~0.14 alpha capped 0.22, seeded layout, wall-time drift); `TileDarknessRenderer` (rebuild on epoch, culled by view bounds) wired in `GameRenderer.ts` after `TerrainEffectRenderer`, on the `terrainEffects` visibility toggle; **Tile darkness** card in `effectsStory.tsx` (`darkness` 1–4); tests written (not run).
  - Note: zIndex 4.5, below floor tiles and the darkness overlay (both 5), since "above the floor" and "below the overlay" conflicted. Puffs on a floor-tile cell (created rock, rubble) are hidden under it. Look not yet checked in a browser.
- Verify: `game/GameRenderer/renderers/tileDarknessPuffs.test.ts`, `components/minionBattlesHomePage/Ideas/storybook/storybookEntries.test.tsx`

### Step 8: Gather Light rework, research node, Light Blast preset
Depends on: Step 1, Step 2
Model: sonnet
Files: `app/js/games/minion_battles/card_defs/08_light_core/0804_GatherLight/0804Ability.ts`, `0804Constants.ts`, `0804Card.ts`, `0804Ability.test.ts` (all in that folder), `app/js/games/minion_battles/abilities/gatherLightHelpers.ts`, `app/js/games/minion_battles/card_defs/08_light_core/0801_LightBlast/0801Ability.ts`, `app/js/games/minion_battles/card_defs/08_light_core/0802_LightImbuement/0802Ability.ts`, `app/js/games/minion_battles/card_defs/08_light_core/0803_ImbuedBat/0803Ability.ts`, `app/js/games/minion_battles/card_defs/08_light_core/0806_LayHands/0806Ability.ts`, `app/js/researchTrees/trees/light.ts`, `app/js/researchTrees/lightGatherLight.test.ts`, `app/js/games/minion_battles/storylines/WorldOfDarkness/questMissions/trainingStation.test.ts`, `app/js/games/minion_battles/testing/scenarios/abilities/deployableScenarios.ts`, `app/js/games/minion_battles/testing/scenarios/abilities/lightImbuementScenario.ts`

- [x] Gather Light becomes a targeted patch, modelled on Gather Stone (`card_defs/05_earth_core/0536_GatherStone/0536Ability.ts`): a one-tick `mark` select at t=0 with a `tileAreaHitbox({ anchor: { kind: 'chebyshev', maxTileOffset: GATHER_LIGHT_MAX_TILE_OFFSET (3) }, shape: tileShapes.square(1), castRange, style: <a Light telegraph style>, gridLines: true })`, then the windup, active and cooldown intervals keep their current lengths. With the `gather_light` node (`mod.addTags?.includes(GATHER_LIGHT_WIDE_TAG)`), use a second hitbox with `tileShapes.disc(2)` (13-tile diamond) via `getAbilityTimings` (same research-variant pattern as Gather Stone). Targeting / active previews draw the patch like Gather Stone's.
- [x] `validatePick` on the select: true only when at least one in-bounds cell has `engine.getLightAt(col,row) > 0`. Check how Rock Slide's `validatePick` gets `engine` and an invalid preview.
- [x] On active: lit cells (`getLightAt > 0`, in bounds) each get `engine.addTileDarkness(col, row, GATHER_LIGHT_TILE_DARKNESS, { unitId, abilityId })`; the caster gains `GATHER_LIGHT_LIGHT_PER_TILE * count` Light; Devour Light, the bright light at the caster, the orbs (from each darkened tile) and Light Imbuement stay as today. Zero lit cells → nothing.
- [x] `windupMovement: 'medium'` on Gather Light (explicit).
- [x] Remove the old darkness path from `gatherLightHelpers.ts` (`applyGatherLightDarkness`, `spawnBaseDarknessAtTile`, random tile picking, the 5x5 / tile-count / darkness-radius constants) and from `0804Constants.ts` (`GATHER_LIGHT_AMOUNT`, `getGatherLightAmount`, `getGatherLightDarknessAmount`, `GATHER_LIGHT_DARKNESS_PER_LIGHT_GAINED`). Keep the windup ring, orbs and `GATHER_LIGHT_PREFIRE_TIME` (other files import them: `abilities/bloodMageVfx.ts`, `0536_GatherStone/gatherStoneVfx.ts`, `0805Ability.ts` — grep before deleting anything). Update every importer in this step's file list; leave `gatherLightScenario.ts` and `testing/scenarios/registry.ts` to Step 10 (if they would fail to compile in between, keep a temporary re-export and note it in your report).
- [x] Tooltip: "Darken a 3x3 patch within 3 tiles. Each lit tile there gets {Darkness 1} and gives you {0.5} light." (wide variant says the diamond), plus the existing Devour and imbue lines. The `Darkness` reminder card comes from Step 1's glossary term; do not edit `keywordRegistry.ts`.
- [x] Research node `gather_light` in `researchTrees/trees/light.ts`: drop `levels` and the `resourceGainFlat` modifier (and the `LIGHT_GATHER_LIGHT_LEVELS` / `_AMOUNT_*` constants), add `abilityResearchModifiers: [{ abilitySpecification: { type: 'abilityId', abilityId: GATHER_LIGHT_ABILITY_ID }, addTags: [GATHER_LIGHT_WIDE_TAG] }]` (export the tag from `0804Constants.ts`), description: "Gather Light also takes one more tile on each side of its patch." Update `lightGatherLight.test.ts` to match (single rank, tag modifier).
- [x] Light Blast (0801): replace `createMovementPenaltyStates(0.4, PREFIRE_TIME + 0.05)` with `windupMovement: 'light', windupMovementUntil: PREFIRE_TIME + 0.05`. Light Imbuement (0802), Imbued Mace (0803), Lay Hands (0806): migrate per Appendix A (0802 `stopped` until 0.9; 0803 `swift`; 0806 `stopped` with its current window).
- [x] Rewrite `0804Ability.test.ts` around the new behaviour (tiny battle engine): picking a patch with no lit tile is rejected by `validatePick`; a full lit 3x3 gives 4.5 Light and darkness 1 on 9 tiles; a half-lit patch gives 0.5 per lit tile; the wide tag gives 13 tiles; the select reaches 3 tiles but not 4.
- Worker report:
  - All items done: targeted `mark` select (Chebyshev 3, `square(1)`, Light themed telegraph), wide variant `disc(2)` via `getAbilityTimings` on `GATHER_LIGHT_WIDE_TAG`; `validatePick` needs one lit in-bounds cell; resolve re-checks lit cells (none → nothing), then Devour, `addTileDarkness(…, 1)`, 0.5 Light per tile, orbs, bright light, imbue; explicit `medium`; old darkness path removed; new tooltip; `gather_light` single rank with the tag; Light Blast `light` until `PREFIRE + 0.05`, 0802 stopped until 0.9, 0803 swift, 0806 stopped; `0804Ability.test.ts` rewritten, `lightGatherLight.test.ts`, `trainingStation.test.ts`, `lightImbuementScenario.ts` updated. `0804Card.ts` and `deployableScenarios.ts` needed no change.
  - Temporary `@deprecated` exports kept for `gatherLightScenario.ts`: `GATHER_LIGHT_AMOUNT`, `getGatherLightDarknessAmount` (0804Constants), `GATHER_LIGHT_DARKNESS_RADIUS`, `GATHER_LIGHT_TILE_COUNT` (gatherLightHelpers). Step 10 drops them.
  - The `mark` interval shifts the windup by 1/60 s (`GATHER_LIGHT_MARK_INTERVAL` exported).
  - Light resource max was 5 (`LIGHT_STARTING_MAX`); raised to 6 afterwards so the 13-tile diamond's 6.5 fills the bar from empty.
  - `researchTrees/trees/training.ts` "Bright Reserves" still gives Gather Light `resourceGainFlat` (+1), which the ability no longer reads (handled in Step 11).
- Verify: `card_defs/08_light_core/0804_GatherLight/0804Ability.test.ts`, `card_defs/08_light_core/0801_LightBlast/0801Ability.test.ts`, `card_defs/08_light_core/0803_ImbuedBat/0803Ability.test.ts`, `card_defs/08_light_core/0806_LayHands/0806Ability.test.ts`, `card_defs/08_light_core/lightSpellCircle.test.ts`, `researchTrees/lightGatherLight.test.ts`, `storylines/WorldOfDarkness/questMissions/trainingStation.test.ts`

### Step 9: Shield of Light block (directional shield with a windup)
Depends on: Step 1
Model: sonnet (careful: `defineDirectionalShield` timings are shared by Create Shield, Raise Shield, Laser Shield, Shining Block, Absorption Shield, Bulwark; with no new config they must produce the same timings as today)
Files: `app/js/games/minion_battles/abilities/archetypes/defineDirectionalShield.ts`, `app/js/games/minion_battles/abilities/archetypes/defineDirectionalShield.windup.test.ts` (new), `app/js/games/minion_battles/abilities/shieldHelpers.ts`, `app/js/games/minion_battles/card_defs/08_light_core/0805_ShieldOfLight/0805Ability.ts`, `0805Constants.ts`, `0805Ability.test.ts` (that folder), `app/js/researchTrees/lightShieldOfLight.test.ts`

- [x] Extend `DirectionalShieldConfig` with optional `windup?: { duration: number; castBehaviours?: CastBehaviourEntry[] }`, `blockStartBehaviour?: CastBehaviour` (runs once when the block opens), `blockTags?: AbilityTimingInterval['tags']` (e.g. `['juggernaut']`), and a `beginActiveCast` that still works. With a windup: a `windup` interval `[0, w)` (Windup phase) carries the aim select so the direction is picked at cast start; every block interval (conjure / juggernaut / hold, including `freeInterruptAt` and `conjureEndAt`) shifts by `w`; `getBlockingArc`, the active preview and the movement penalty use `blockStart = w`, `blockDuration = w + duration`; `prefireTime = w + duration` as today's convention. Without `windup` the output is unchanged (test it against Create Shield's current timings).
- [x] Shield of Light on `defineDirectionalShield`: `windup: { duration: LIGHT_SHIELD_PREFIRE_TIME, castBehaviours: [windup ring, lightSpellCircle(SHIELD_OF_LIGHT_SPELL_CIRCLE_INTENSITY)] }`, `duration: LIGHT_SHIELD_BLOCK_DURATION (3)`, `freeInterruptAt: LIGHT_SHIELD_BLOCK_INTERRUPT_AT (1.5)`, `blockStartBehaviour` = the current `applyShieldOfLightCast` (HP shield + flare), `blockTags: ['juggernaut']`, `fillColor: LIGHT_SHIELD_COLOR`, `strokeColor: LIGHT_SHIELD_COLOR_INNER`, `blockImpact: { sparkColor: LIGHT_SHIELD_COLOR }`, `movementPenalty: WINDUP_MOVEMENT_MULTIPLIERS.stopped`, `windupMovement: 'stopped'`, same cost / uses / recoveries / `rechargeTurns`, keep the charge-up effect in `beginActiveCast`, keep `clearMovementOnComplete` if the archetype can pass it (add the passthrough if not). Tooltip: block line + "At {1.5} seconds, use another ability or pass to keep blocking." + the shield and flare lines (follow Create Shield's wording and STYLE.md).
- [x] Tests: `defineDirectionalShield.windup.test.ts` (no-windup timings unchanged; with a windup the arc is null during the windup and active after, the block-start behaviour runs once, the break-off sits at `w + freeInterruptAt`); update `0805Ability.test.ts` / `lightShieldOfLight.test.ts` so a cast gives both the HP shield and a blocking arc toward the picked direction, a frontal attack is blocked, and casting another ability at the break-off ends the block early while the HP shield stays.
- Worker report:
  - All items done: `defineDirectionalShield` takes `windup`, `blockStartBehaviour`, `blockTags`, `clearMovementOnComplete`; the windup interval carries the aim, block intervals shift by `w` (`freeInterruptAt` / `conjureEndAt` stay block-relative), arc / preview / penalty use `blockStart = w`; no-windup output unchanged (tested). `shieldHelpers.ts` needed no change. Shield of Light rebuilt on it with the listed config (kept its 0.45s `cooldownDuration`); HP shield + flare now fire when the block opens; new tooltip lines; `LIGHT_SHIELD_BLOCK_DURATION = 3`, `LIGHT_SHIELD_BLOCK_INTERRUPT_AT = 1.5`. Tests written (not run): windup archetype test, `0805Ability.test.ts` (frontal block, rear hit drains only the HP shield, break-off), `lightShieldOfLight.test.ts`.
  - Shield of Light now needs an aim target (`[AIM]`). The existing `testing/scenarios/abilities/shieldOfLightScenario.ts` casts it with none and imports the retired `LIGHT_SHIELD_ACTIVE_DURATION` (kept, marked retired): Step 10 updates it.
- Verify: `abilities/archetypes/defineDirectionalShield.windup.test.ts`, `card_defs/08_light_core/0805_ShieldOfLight/0805Ability.test.ts`, `researchTrees/lightShieldOfLight.test.ts`, `researchTrees/gravityShield.test.ts`, `card_defs/10_armory_core/armoryCore.test.ts`

### Step 10: AbilityTest scenarios
Depends on: Step 3, Step 8, Step 9
Model: sonnet
Files: `app/js/games/minion_battles/testing/scenarios/abilities/gatherLightScenario.ts`, `app/js/games/minion_battles/testing/scenarios/abilities/shieldOfLightBlockScenario.ts` (new), `app/js/games/minion_battles/testing/scenarios/abilities/shieldOfLightScenario.ts`, `app/js/games/minion_battles/card_defs/08_light_core/0805_ShieldOfLight/0805Constants.ts` (drop the retired `LIGHT_SHIELD_ACTIVE_DURATION` only), `app/js/games/minion_battles/card_defs/08_light_core/0804_GatherLight/0804Constants.ts` (drop the temporary exports only), `app/js/games/minion_battles/testing/scenarios/general/tileDarknessScenario.ts` (new), `app/js/games/minion_battles/testing/scenarios/registry.ts`, `app/js/games/minion_battles/abilities/gatherLightHelpers.ts` (only to drop a temporary re-export Step 8 reported)

- [x] Read `.claude/skills/ability-tests/SKILL.md` first. Keep scenarios high level and quick:
  - **Gather Light committed** (rewrite `gatherLightScenario.ts`): Light Core player under ambient light marks a 3x3 two tiles away; passes when 9 tiles have darkness 1 and Light rose by 4.5 (plus nothing from Devour: no light emitters around).
  - **Gather Light wide** (same file, second scenario): with the `gather_light` node, 13 tiles darkened, +6.5 Light.
  - **Tile darkness shadow** (`tileDarknessScenario.ts`, `renderLighting: true`): a campfire / light source in a dark map with a darkened tile between it and a far tile; passes when the far tile's settled light is lower than the same layout without darkness (read via `engine.getLightAt` after the grid settles, or `computeLightChannelGrid` with `engine.getLightOcclusion()` if settling is too slow — say which).
  - **Shield of Light block** (`shieldOfLightBlockScenario.ts`): player casts Shield of Light toward a dummy enemy that attacks from the front; passes when the attack is blocked (no HP or shield loss) and the HP shield buff is present.
  - **Light Core carried light**: add to whichever file fits (e.g. `tileDarknessScenario.ts`): a Light Core player in a dark map; its tile reads brightness ≥ 2 once settled.
- [x] Register all of them in `testing/scenarios/registry.ts`.
- [x] Update the existing `shieldOfLightScenario.ts`: cast with an aim pixel, stop importing `LIGHT_SHIELD_ACTIVE_DURATION` (then drop that retired constant), check its timing (the shield now lands at 0.3s, when the block opens). Merge it with the new block scenario if they overlap.
- [x] Drop the four temporary `@deprecated` exports Step 8 kept (`GATHER_LIGHT_AMOUNT`, `getGatherLightDarknessAmount` in `0804Constants.ts` — that file is yours for this removal only — and `GATHER_LIGHT_DARKNESS_RADIUS`, `GATHER_LIGHT_TILE_COUNT` in `gatherLightHelpers.ts`). Notes from earlier steps: the Light resource max is 5, so raise `light.max` in the wide scenario; Gather Light now needs a pixel target and a lit map (`engine.setMissionLightConfig(true, N)`); carried lights spawn only via `placePlayerFromLoadout`.
- Worker report:
  - All items done: `gatherLightScenario.ts` rewritten (committed: 9 tiles / 4.5 Light; new `gather_light_wide_e2e`: 13 tiles / 6.5 Light with `light.max` 50; Devour scenarios updated to the pixel target); `tileDarknessScenario.ts` (`tile_darkness_shadow` against a no-darkness control engine, settled with `applyInstantLightingPass`; `light_core_carried_light` on a dark map, Lighting section); `shieldOfLightBlockScenario.ts` (alpha wolf punch pre-queued at 0.4s, passes ~1.6s with no HP loss and a full HP shield); registry updated; old `shieldOfLightScenario.ts` aims and expects the shield at 0.3s; temporary / retired constants dropped (grep clean in `app/`). Not run.
  - Untested assumptions: the punch lands inside 0.4–1.6s; the wolf's AI does not shift timing; the control's far tile is lit.
- Verify: `npm run test:sim` (final step runs it)

### Step 11: Final verification
Depends on: Step 1, Step 2, Step 3, Step 4, Step 5, Step 6, Step 7, Step 8, Step 9, Step 10
Model: sonnet
Files: any file from the steps above that a failure points to (fix in the owning step's files only)

- [x] `npm run lint:changed` and `npx tsc --noEmit`; fix everything.
- [x] Run every `Verify:` test file listed in Steps 1–9 in one `npx vitest run <files> --project unit` call; fix failures.
- [x] Run `npm run test:sim`; fix failures caused by this plan. Pre-existing failures: record them, do not fix.
- [x] Re-run the windup audit (Appendix B script) and diff it against Appendix A. Every difference must be one of: a snap from Decision 9, Gather Light `1.00 → 0.50`, Shield of Light `1.00 → 0.00` (its block window is now longer too), Light Blast `0.40 → 0.75`. Any other difference is a migration bug: fix it. Delete the temporary audit file afterwards.
- [x] Bright Reserves (`researchTrees/trees/training.ts`) gives Gather Light `resourceGainFlat`, which the new ability ignores: make Gather Light add `resourceGainFlat` once per cast when at least one tile was darkened (in `0804Ability.ts`, tooltip shows the total), and check `trainingStation.test.ts`. Fix the stale "0.3" casting-slow line in `card_defs/09_gravity_core/GravityCore.md` (now 0.25, heavy).
- [x] Grep for leftover literal windup penalties: `MOVEMENT_PENALTY, data: { amount: 0 }` and `movementLock:` in `card_defs/` and `abilities/`; each remaining hit needs a reason (non-window shape).
- [x] Manual browser checks (Vite dev server, `vite-dev` in `.claude/launch.json`): `/campaign/ideas/storybook/effects` Tile darkness card at darkness 1–4 (subtle, grows with darkness); `/campaign/ideas/storybook/research-cards?node=gather_light&pin=1` (single rank, new text). Screenshot both.
- Worker report:
  - All items done. Lint (168 files, chunked) and `tsc` clean; unit: 34 changed/verify test files, 269 tests pass (orchestrator re-run); `test:sim` 204/204 pass (orchestrator re-run); browser: Tile darkness card at 1 and 4, `gather_light` research card checked by the orchestrator.
  - Fixes: `LightingSystem.getLightAt` / `getLightLevelAt` now dim ambient by the tile's darkness (`ambientAt`; the grid fix alone never reached the animated grid players read); `tileDarkness.test.ts` round-trip assertion; `defineDirectionalShield.windup.test.ts` registers its ability; `shieldOfLightScenario.ts` answers the new 1.8s break-off pause; `lightShieldOfLight.test.ts` import order; Bright Reserves `resourceGainFlat` added once per cast when a tile was darkened (`0804Ability.ts` + test); `GravityCore.md` says 0.25.
  - Audit diff vs Appendix A: only the expected changes (0.30 → 0.25 on throws, gravity, Blood Shard, Ice Shards, Arc Bolt, Thunderclap; Bulwark 0.40 → 0.50; Light Blast 0.40 → 0.75; Gather Light 1.00 → 0.50; Shield of Light 1.00 → 0.00 with `prefireTime` now 3.3). Leftover `movementLock:` only in two archetypes, mapped by `defineAbility`.
- Verify: all of the above

## Migration rules (Steps 4–6, 8)

1. Source of truth for "current feel" is Appendix A: the speed multiplier at five cast times (0.005s, half of `prefireTime`, just before `prefireTime`, `prefireTime + 0.05`, `prefireTime + 0.3`).
2. Full speed during a non-empty window → `windupMovement: 'swift'`.
3. "Multiplier A from 0 until T" → `windupMovement: <preset for A>`, plus `windupMovementUntil: T` when `T !== prefireTime`; delete the custom `getAbilityStates`.
4. Other shapes (per-cast payload windows, combo cooldowns, phase-based) keep custom states but use `WINDUP_MOVEMENT_MULTIPLIERS.<preset>` instead of literals, and still declare `windupMovement` for the windup part.
5. Snaps from Decision 9 only. Directional-shield `movementPenalty` 0.1 stays.
6. Abilities with no window (`prefireTime` 0, no lock) need nothing.
7. Ability ids not under a step's folders: whoever owns the file. If an id in Appendix A has no owner in Steps 4–6/8/9, the final step handles it.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 2, 3 | Windup contracts + engine; tile darkness engine; carried light. Disjoint files |
| 2 | Steps 4, 5, 6, 7, 8, 9 | Migrations by folder (need 1); puffs renderer (needs 2); Gather Light (needs 1, 2); Shield of Light (needs 1). Disjoint files |
| 3 | Step 10 | Scenarios + registry; needs 3, 8, 9 |
| 4 | Step 11 | Final verification |

## Agent Instructions

This plan is executed by `/jp-implement-plan` (`.claude/skills/jp-implement-plan/SKILL.md`). The invoking agent is the **orchestrator only**: it runs every ready step in parallel workers (**Sonnet 5.5 for every step**, at the user's request), owns this plan file (checks items off from worker reports), runs `npm run lint:changed` and `npx tsc --noEmit` between waves once all workers have stopped, and reports completion to the user.

Each worker:
- implements exactly one step, edits only that step's files, and **does not edit this plan file**;
- **does not run Vitest** (tests run once, in Step 11): it writes its test files, runs ESLint on its own files, and `npx tsc --noEmit` when it crosses an interface (judging only errors in its own files, since other workers may be mid-edit);
- never commits, stashes, resets or checks out files (the working tree has uncommitted user edits in `card_defs/0010_LanterniteStrike/0010Ability.ts`, `game/units/unit_defs/unitDef.ts` and an untracked `0010Ability.test.ts`);
- reports a one-line summary per checklist item, plus anything it could not do, and **stops without spawning agents**.

Relevant skills: `working-on-minion-battles`, `creating-an-ability`, `editing-card-behaviour`, `game-object-def-pattern`, `research-trees`, `ability-tests`, `scoped-testing`, `time-dilation` (cast elapsed / local clock), `hud-effects` (not needed unless the puffs go screen-space), `editing-and-creating-components` (storybook card), and `.claude/skills/narrative/writing-style-abilities/STYLE.md` for tooltip text. Read `CLAUDE.md` ("build the engine, not the feature", Vitest only).

## Appendix A: windup movement audit before this plan

Speed multiplier (1 = full speed) at cast times `0.005 | pf/2 | pf-0.01 | pf+0.05 | pf+0.3`, from every registered ability (`getAllAbilities()`), taken 2026-11-27 on `thornbinder-thorn-burst` with the working tree as it was.

```
wait	Wait	pf=0	1.00 1.00 1.00 1.00 1.00
throw_knife	Throw Knife	pf=0.3	0.30 0.30 0.30 0.30 1.00
throw_rock	Throw Rock	pf=0.36	0.30 0.30 0.30 0.30 1.00
throw_charged_rock	Throw Charged Rock	pf=0.36	0.30 0.30 0.30 0.30 1.00
0101	Dodge	pf=0.4	1.00 1.00 1.00 1.00 1.00
0001	Slime Shot	pf=1	1.00 1.00 1.00 1.00 1.00
0116	Double Punch	pf=0.15	0.00 0.00 0.00 0.00 0.00
0117	Strong Punch	pf=0.15	0.00 0.00 0.00 0.00 1.00
0118	Sneaky Punch	pf=0.15	0.00 0.00 0.00 0.00 0.00
0119	Charging Punch	pf=0.15	0.00 0.00 0.00 0.00 1.00
0120	Punch	pf=0.2	0.00 0.00 0.00 0.00 1.00
0103	Swing Stick	pf=0.2	0.00 0.00 0.00 1.00 1.00
0115	Swing Mace	pf=0.2	0.00 0.00 0.00 1.00 1.00
0105	Laser Sword	pf=0.2	0.00 0.00 0.00 1.00 1.00
0003	Dark Wolf Bite	pf=1.4	0.00 0.00 0.00 1.00 1.00
0004	Alpha Wolf Claw	pf=0.8	0.00 0.00 0.00 0.00 1.00
0005	Alpha Wolf Summon	pf=0.65	0.00 0.00 0.00 1.00 1.00
0006	Boar Charge	pf=1.3	0.00 0.00 0.00 1.00 1.00
0007	Alpha Wolf Charge	pf=1.3	0.00 0.00 0.00 1.00 1.00
0011	Frenzied Charge	pf=3.0999999999999996	0.00 0.00 0.00 1.00 1.00
0012	Alpha Wolf Scratch	pf=1	0.00 0.00 0.00 0.00 1.00
0013	Swarmling Bite	pf=0.75	0.00 0.00 0.00 0.00 1.00
0104	Raise Shield	pf=1.3	0.10 0.10 0.10 1.00 1.00
0106	Laser Shield	pf=3	0.10 0.10 0.10 1.00 1.00
0601	Throw Torch	pf=0.2	1.00 1.00 1.00 1.00 1.00
0203	Pistol	pf=0.5	1.00 1.00 1.00 1.00 1.00
0204	SMG	pf=0.5	1.00 1.00 1.00 1.00 1.00
0205	Shotgun	pf=0.5	1.00 1.00 1.00 1.00 1.00
0110	Shining Block	pf=1	0.10 0.10 0.10 1.00 1.00
0611	Beast Claw	pf=0.25	0.00 0.00 0.00 0.00 0.00
0111	Claw	pf=0.4	1.00 1.00 1.00 1.00 1.00
0112	Swing Sword	pf=0.2	0.00 0.00 0.00 1.00 1.00
0113	Absorption Shield	pf=1.5	0.10 0.10 0.10 1.00 1.00
0114	Energy Blast	pf=0.2	1.00 1.00 1.00 1.00 1.00
0121	Cone of Light	pf=0.2	1.00 1.00 1.00 1.00 1.00
0521	Impact Conversion	pf=0	1.00 1.00 1.00 1.00 1.00
0522	Bedrock Scavenger	pf=0	1.00 1.00 1.00 1.00 1.00
0523	Deep Resonance	pf=0	1.00 1.00 1.00 1.00 1.00
0524	Earthern Punch	pf=0.2	1.00 1.00 1.00 1.00 1.00
0525	Shaking Ground	pf=0.35	1.00 1.00 1.00 1.00 1.00
0526	Shatter	pf=0.25	1.00 1.00 1.00 1.00 1.00
0528	Fault Harvest	pf=0	1.00 1.00 1.00 1.00 1.00
0529	Seismic Guard	pf=0	1.00 1.00 1.00 1.00 1.00
0530	Stone Tomb	pf=1	0.00 0.00 0.00 0.00 0.00
0537	Rock Slide	pf=0.4	0.00 0.00 0.00 0.00 0.00
0531	Knock	pf=0.25	1.00 1.00 1.00 1.00 1.00
0532	Anchored Tremor	pf=0.2	1.00 1.00 1.00 1.00 1.00
0533	Stoney Punch	pf=0.22	1.00 1.00 1.00 1.00 1.00
0534	Digging Claws	pf=0.4	1.00 1.00 1.00 1.00 1.00
earth_core_throw_rock	Earth Core Throw Rock	pf=0.36	0.30 0.30 0.30 0.30 1.00
0536	Gather Stone	pf=0.5	0.00 0.00 0.00 1.00 1.00
0008	Thornbinder Bramble	pf=4.15	1.00 1.00 1.00 1.00 1.00
0022	Thorn Burst	pf=3.1	1.00 1.00 1.00 1.00 1.00
0016	Thorn Stomp	pf=1.5	1.00 1.00 1.00 1.00 1.00
0010	Lanternite Strike	pf=0.4	1.00 1.00 1.00 1.00 1.00
0014	Radiant Aura	pf=0	1.00 1.00 1.00 1.00 1.00
0017	Displacer Bolt	pf=1	1.00 1.00 1.00 1.00 1.00
0020	Frenzied Displacer Bolt	pf=0.7	1.00 1.00 1.00 1.00 1.00
0018	Light Eater	pf=2	1.00 1.00 1.00 1.00 1.00
0019	Phantom Decoy	pf=0.8	1.00 1.00 1.00 1.00 1.00
0021	Phantom Echo	pf=0	1.00 1.00 1.00 1.00 1.00
1101	Husk Grasp	pf=1.85	0.00 0.00 0.00 1.00 1.00
1102	Miasma	pf=0	1.00 1.00 1.00 1.00 1.00
1103	Disease Cloud	pf=1.4	1.00 1.00 1.00 1.00 1.00
1201	Gaoler's Hook	pf=0.85	0.00 0.00 0.00 1.00 1.00
1202	Execution Slam	pf=1.2	0.00 0.00 0.00 0.00 0.00
1203	Bulwark	pf=2.4	0.40 0.40 0.40 1.00 1.00
1401	Rearrange	pf=1.4	1.00 1.00 1.00 1.00 1.00
1402	Shard Nova	pf=1.1	1.00 1.00 1.00 1.00 1.00
1403	Crystal Volley	pf=0.5	1.00 1.00 1.00 1.00 1.00
1404	Crystal Ram	pf=1.25	0.00 0.00 0.00 1.00 1.00
1405	Blink	pf=0.3	1.00 1.00 1.00 1.00 1.00
1406	Mirror Swap	pf=0	1.00 1.00 1.00 1.00 1.00
1407	Conjure Crystal	pf=0.25	1.00 1.00 1.00 1.00 1.00
1490	Crystal Laser	pf=3.4000000000000004	1.00 1.00 1.00 1.00 1.00
1601	Thorn Fans	pf=0.7	1.00 1.00 1.00 1.00 1.00
1602	Lob Seed	pf=0.9	1.00 1.00 1.00 1.00 1.00
1604	Runner Vine	pf=0.8	1.00 1.00 1.00 1.00 1.00
1605	Spike Ring	pf=0.6	1.00 1.00 1.00 1.00 1.00
1607	Pinwheel	pf=0	1.00 1.00 1.00 1.00 1.00
1608	Bloom Burst	pf=0.2	1.00 1.00 1.00 1.00 1.00
1609	Double Pinwheel	pf=0	1.00 1.00 1.00 1.00 1.00
1606	Drink Light	pf=0.8	1.00 1.00 1.00 1.00 1.00
0701	Dog Bite	pf=0	0.00 0.00 0.00 0.00 1.00
0702	Pounce	pf=0.2	0.00 0.00 0.00 1.00 1.00
0704	Sic 'em	pf=0	1.00 1.00 1.00 1.00 1.00
0705	Fling Thorns	pf=0.6	1.00 1.00 1.00 1.00 1.00
0706	Bramble Patch	pf=1	0.00 0.00 0.00 1.00 1.00
0707	Bramble Patch	pf=1	1.00 1.00 1.00 1.00 1.00
0708	Order: Attack	pf=0	1.00 1.00 1.00 1.00 1.00
0712	Guard	pf=0	1.00 1.00 1.00 1.00 1.00
0710	Spirit Strike	pf=0	1.00 1.00 1.00 1.00 1.00
0711	Spirit Flurry	pf=0	1.00 1.00 1.00 1.00 1.00
0713	Spirit Storm	pf=0.8	1.00 1.00 1.00 1.00 1.00
0714	Fling Thorns	pf=0	1.00 1.00 1.00 1.00 1.00
0715	Displacement Strike	pf=0	1.00 1.00 1.00 1.00 1.00
0716	Displacement Strike	pf=0.3	1.00 1.00 1.00 1.00 1.00
0801	Light Blast	pf=0.4	0.40 0.40 0.40 1.00 1.00
0802	Light Imbuement	pf=1.5	0.00 0.00 1.00 1.00 1.00
0803	Imbued Mace	pf=0.2	1.00 1.00 1.00 1.00 1.00
0804	Gather Light	pf=0.5	1.00 1.00 1.00 1.00 1.00
0805	Shield of Light	pf=0.3	1.00 1.00 1.00 1.00 1.00
0806	Lay Hands	pf=0.2	0.00 0.00 0.00 0.00 1.00
0901	Gravity Locus	pf=0.5	0.30 0.30 0.30 0.30 0.30
0902	Force Push	pf=0.25	0.30 0.30 0.30 0.30 0.30
0903	Lift	pf=0.4	0.30 0.30 0.30 0.30 0.30
0904	Gravity Shield	pf=0.3	0.30 0.30 0.30 0.30 0.30
0906	Ease Burdens	pf=0.7	1.00 1.00 1.00 1.00 1.00
0905	Collapse	pf=0.25	1.00 1.00 1.00 1.00 0.80
0301	Blood Mend	pf=1	1.00 1.00 1.00 1.00 1.00
0302	Burst	pf=0.6	1.00 1.00 1.00 1.00 1.00
0304	Blood Shard	pf=0.19999999999999998	0.30 0.30 0.30 0.30 1.00
0305	Blood Pact	pf=0.6	1.00 1.00 1.00 1.00 1.00
0306	Bloody Claws	pf=0.15	0.00 0.00 0.00 0.00 0.00
1501	Ice Claws	pf=0.15	0.00 0.00 0.00 0.00 0.00
1502	Ice Shards	pf=0.19999999999999998	0.30 0.30 0.30 0.30 0.30
1503	Frozen Field	pf=1	1.00 1.00 1.00 1.00 1.00
1001	Create Sword	pf=1	0.50 0.50 0.50 1.00 1.00
1002	Charge Sword	pf=0.2	0.00 0.00 0.00 1.00 1.00
1003	Throw Sword	pf=0.15	1.00 1.00 1.00 1.00 1.00
1004	Deploy Turret	pf=0.05	0.00 0.00 0.00 0.00 1.00
1005	Create Mace	pf=1	0.50 0.50 0.50 1.00 1.00
1006	Charge Mace	pf=0.2	0.00 0.00 0.00 1.00 1.00
1007	Whirl	pf=0.2	0.00 0.00 0.00 1.00 1.00
1008	Create Shield	pf=3	0.10 0.10 0.10 1.00 1.00
1009	Release Charge	pf=0.2	1.00 1.00 1.00 1.00 1.00
1010	Throw Shield	pf=0.15	1.00 1.00 1.00 1.00 1.00
1011	Repair Post	pf=0.05	0.00 0.00 0.00 0.00 1.00
1301	Arc Bolt	pf=0.19999999999999998	0.30 0.30 0.30 0.30 1.00
1302	Static Step	pf=0.25	1.00 1.00 1.00 1.00 1.00
1303	Chain Lightning	pf=0.35	1.00 1.00 1.00 1.00 1.00
1304	Thunderclap	pf=0.45	0.30 0.30 0.30 0.30 0.30
```

## Appendix B: audit script

Save as `app/js/games/minion_battles/zzaudit/audit.test.ts`, run with `AUDIT_OUT=<scratch path> npx vitest run app/js/games/minion_battles/zzaudit/audit.test.ts --project unit`, then delete the folder. Since Step 1 the preset lives outside `getAbilityStates`, so the script reads the speed through `getUnitEffectiveSpeed` on a dummy unit (adapt the unit construction to whatever the tiny harness offers):

```ts
import { it } from 'vitest';
import { writeFileSync } from 'fs';
import { getAllAbilities } from '../abilities/AbilityRegistry';
import { getUnitEffectiveSpeed } from '../game/units/unitAbilityQueries';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../testing/harness/buildTinyBattleEngine';

it('audit', () => {
    const engine = buildTinyBattleEngine({ gridW: 6, gridH: 6, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const unit = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 100, y: 100, abilities: [] });
    const rows: string[] = [];
    for (const a of getAllAbilities()) {
        const pf = a.prefireTime ?? 0;
        const samples = [0.005, pf * 0.5, Math.max(0.005, pf - 0.01), pf + 0.05, pf + 0.3];
        const vals = samples.map((t) => {
            unit.activeAbilities = [{ abilityId: a.id, startTime: 0, targets: [] } as never];
            try { return (getUnitEffectiveSpeed(unit, t) / unit.speed).toFixed(2); } catch { return 'ERR'; }
        });
        rows.push(`${a.id}\t${a.name}\tpf=${pf}\t${vals.join(' ')}`);
    }
    writeFileSync(process.env.AUDIT_OUT!, rows.join('\n'));
});
```
