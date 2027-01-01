# game/

Core simulation layer for Minion Battles: engine, state, managers, GameObjects, and supporting subsystems.

See `minion_battles/AGENTS.md` for the overall architecture (tick loop, data flow, snapshot model, BattleSession split).

## Subsystem guides

- `game/effects/AGENTS.md` — Effect and EffectEmitter system (visual-only effects vs game-tick factories)
- `game/deployables/AGENTS.md` — Deployable contract and registry: map objects abilities can find and consume
- `game/lighting/AGENTS.md` — Lighting engine: per-tile light grid, source management, decay, darkness corruption
- `game/shouts/AGENTS.md` — Shouts: a word or rune glyph that pops above a point and fades (render-only)
- `game/tornShadows/AGENTS.md` — Torn shadows: cut from a hero, guarded, won back or eaten
- `game/visibility/AGENTS.md` — Senses and team perception (seen / glimpsed / heard / felt / hidden); presentation-only
- `game/interaction/AGENTS.md` — Interactive targeting session (ITS) playahead and commit-time in-place vs rollback
- `game/activeFrameLock/AGENTS.md` — Active Frame Time Lock battle rule (latched as `engine.battleRules`): the lock controller, release pause, isolation rules
- `../terrain/AGENTS.md` — Bedrock grid vs floor/ground/air layers (`TerrainLayerManager` lives in this folder)

## Key files at this level

| File | Purpose |
|------|---------|
| `GameEngine.ts` | Orchestrates the simulation tick, delegates to managers, owns engine lifecycle |
| `GameState.ts` | Mutable battle data: managers, timing, orders, terrain handle |
| `EngineContext.ts` | Interface managers depend on; avoids coupling to the full GameEngine class |
| `BattleSession.ts` | Owns engine + renderer lifecycle for a mission; bridge between React and simulation |
| `TerrainLayerManager.ts` | Floor/ground/air overlays; checkpointed as `terrainEffects` / floor tiles (see `../terrain/AGENTS.md`) |
| `types.ts` | `SerializedGameState`, `BattleOrder`, `OrderAtTick`, and other wire/runtime types |
| `battleRules.ts` | `BattleRules`: per-battle rule switches latched from the lobby at battle start (`engine.battleRules`); serialized only when non-default |
| `darknessLevels.ts` | Light threshold constants used across lighting, rendering, and gameplay |
| `LightGrid.ts` | Stateless light-level math (see `game/lighting/AGENTS.md`) |
| `lightHate.ts` | Light Hate gameplay keyword |
| `units/unitWallUnstick.ts` | A unit that ends up in a wall comes straight out of it, back the way it came, not out on the far side |
| `Fingerprint.ts` | Determinism fingerprinting for lockstep sync |
| `EventBus.ts` | Typed in-battle event bus |
| `Camera.ts` | Ephemeral view state (never serialised) |
| `GameRenderer.ts` | Pixi.js drawing; reads engine state each rAF frame |

## Intangible and Invincible units

| | Intangible | Invincible |
|---|---|---|
| Set by | `UnitDefEntry.intangible` (always, e.g. the mirror clone) or `UnitTag.Intangible` (for a while, e.g. burrowed) | `UnitTag.Invincible` (e.g. the court crystals) |
| Aimed at, in previews | never | yes, after every unit that can be hurt |
| Counts as hit | no | yes, last, for no damage |
| Lifted, flung, knocked back, struck by a flung unit | no | yes; only what it collides with is hurt |
| Deep water | cannot be forced in; no damage there | sinks, no damage |

- Ask `unit.isUntargetable()` before aiming at, hitting or moving a unit. It covers Intangible plus the moments a unit spawns or drowns. `Unit.isIntangible()` is the property alone.
- Rank candidates through `units/hitPriority.ts` (`byHitPriority`, `isBetterHitPick`, `invincibleLast`) wherever only some are kept, so an Invincible unit never takes a slot from one that can be hurt.
- "Cannot be moved" is a separate property, `UnitTag.Structure`. The court crystals have both tags.

## Damage, injury and loss of life

- **Damage** (`units/unitDamage.ts`): everything that hits. Shields, armour, links and bonuses work on it, and it fires `damage_taken`.
- **Injury** (`units/injury.ts`): max HP a player has lost for this battle. A share of damage by default; `addInjury` banks a fixed amount.
- **Loss of life** (`loseLife`, `units/lifeLoss.ts`): HP, and maybe injury, that is simply taken. Nothing that works on damage sees it; it fires `life_lost`. HP goes first, so a full-health unit that loses 3 of both ends 3 lower.

## Corpses (`units/corpses.ts`)

A unit whose def sets `leavesCorpse` (players, the boar, lanternites; never a darkness creature) moves from `units` to `UnitManager.corpses` at the end of the tick it dies on. Like an exiled unit it is in no list that ticks, AI, collision, AoEs or targeting read, so nothing needs a corpse check. Clones, ephemeral despawns and units tagged `UnitTag.NoCorpse` (a lanternite scout used up by its errand) leave none.

- Read with `engine.getCorpse(id)` / `getCorpses()`; `getUnit(id)` does not find one. Only an ability that opts in can target one (`targetLife`, see `abilities/AGENTS.md`).
- `engine.reviveCorpse(id, { hp or hpFraction, sourceUnitId })` puts the **same** unit back where it fell and emits `unit_revived` (which also draws the pulse). It is not a heal; a fixed `hp` makes injury give way if needed (`ensureEffectiveMaxHp`). Uses, resources and injuries carry over; buffs, casts and movement do not; lights it carried are relit.
- **Proximity revive** (`units/proximityRevive.ts`): a def with `proximityRevive` (players, `PROXIMITY_REVIVE_PRESETS.player`) comes back when a living ally player stands by the corpse. The bar is `CorpseRecord.reviveProgress`, on world time; `CorpseRenderer` draws it as a ring.
- **Statistics** (`units/unitStatistics.ts`): `unit.statistics` holds battle counts for stats screens, serialized when non-empty. A revive of a player counts `timesRevived` on them and `playersRevived` on the player in `sourceUnitId`. The simulation must never read them.
- At most `MAX_NON_PLAYER_CORPSES` (20) non-player corpses: past that the oldest is dropped. Player corpses neither count nor go. The engine drops it at once and `CorpseRenderer` fades it out on wall time, so the fade also plays during a pause plane.
- Serialized as `corpses` in the snapshot (omitted when empty). Storybook: `/campaign/ideas/storybook/corpses`.

## Exile (units temporarily out of play)

`UnitManager.exiledUnits` holds units that are **not** in `units`, so ticks, AI, collision, rendering, targeting and pet lookups skip them with no special cases. Entry points (on `GameEngine` and `EngineContext`): `exileUnit(unit, { reason, anchorUnitId?, returnAtGameTime? })` (cancels casts with no refund, clears movement, emits `unit_exiled`), `returnExiledUnit(unitId, at?)` (emits `unit_returned`; no-op for a unit that is not exiled), `getExiledUnit(id)`, `getExiledUnits()`. `getUnit(id)` only finds units in play. Returns are data-driven: once per tick the engine returns a unit whose `returnAtGameTime` has passed, or whose anchor died or vanished (at the anchor's last position). Users that return the unit themselves pass `returnAtGameTime: null`. Records round-trip through the snapshot as the optional `exiledUnits` key. Logic lives in `units/exile.ts`.
