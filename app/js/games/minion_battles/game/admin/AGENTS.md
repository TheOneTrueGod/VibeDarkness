# Admin Commands

Sync-safe admin actions for a running battle: join a campaign character, summon a unit def, take over / release a unit, heal / kill / move, and toggle or add a world modifier. An admin command is **an order row**: the host decides it at a pause plane, it is recorded in the order stream (`pending_orders` then `applied_orders`), and every client, refresh, late joiner and replay applies it on the same tick. Nothing here may mutate the engine outside that path. Design record: `docs/plans/admin-join-in-progress.md` (Design D1 to D6). Network side: **game-sync-data-flow** skill ("Admin commands").

| File | Owns |
|------|------|
| `adminCommandTypes.ts` | Leaf contract module (no UI or network imports): `AdminCommand` union, payload and order shape, kind codes, `adminCommandOf` normalizer, id helpers. |
| `applyAdminCommand.ts` | `validateAdminCommand` (pure, state only) and `applyAdminCommand` (fingerprint, re-validate, dispatch, record the id). Called from `GameEngine` tick order application. |
| `adminCommandHandlers.ts` | One handler per kind; thin compositions of engine building blocks. |
| `adminCharacterSnapshot.ts` | Builds the self-contained character snapshot a `joinCharacter` carries (peers cannot fetch it). |
| `adminSummonCatalog.ts` | Summonable enemy unit defs for the picker (bosses first). |

## Determinism rules

- **Read the payload only through `adminCommandOf`.** PHP round trips turn `{}` into `[]`; the normalizer fixes that and returns `null` for anything malformed. The host applies its own row through it too.
- **Fingerprint kind code + `hashString32(commandId)`, never payload JSON.** `applyAdminCommand` mixes it even when the command turns out to be a no-op.
- **Validate again at apply time.** The host's verdict is advisory; every client re-checks from engine state only, so all of them agree.
- **Applied before unit orders on the tick**, sorted by `commandId`. A row with `atTick < gameTick` is dropped, never clamped.
- Handlers read only engine state and the normalized payload. No RNG, no wall clock, no UI state.

## Adding a command kind

1. Add the variant to `AdminCommand`, a new **appended** kind code (never reorder), and parsing in `adminCommandOf`.
2. Add its rules to `validateAdminCommand` and a handler in `adminCommandHandlers.ts`, reusing an existing building block if one fits.
3. If the server must know the kind (for example it grants the issuer control of a unit), update `BattleStorage::adminCommandGrantsUnitControl`.
4. UI: issue it through the debug bridge (`issueAdminCommand`) from a Debug Console tab; see `app/js/components/DebugConsole/SKILL.md`. Map clicks use `AdminTargetPickTool`.
5. Tests: `applyAdminCommand.test.ts` for the effect, and extend the lockstep and replay tests if it changes sync-relevant state.

## Building blocks used (engine-level, not admin-specific)

- `spawnPlayerCharacterUnit` and `buildAdminJoinSpawnInput` (`storylines/playerCharacterSpawn.ts`): the mission-start per-player spawn, shared with `BaseMissionDef`.
- `SpawnPlacement` kind `nearestOpenTo` and `resolveSpawnPlacementPositions` (`game/units/spawning/`): click point snapped to the nearest open tile.
- `NpcControlRegistry.takeControl` / `restoreControl` (`game/npcControl/`): serialized `controlOverrides` remember the previous owner.
- `OrderManager.queueOrder` (admin routing, `hasAdminCommand`) and `GameEngine.tickApplyScheduledOrders` (apply order).
