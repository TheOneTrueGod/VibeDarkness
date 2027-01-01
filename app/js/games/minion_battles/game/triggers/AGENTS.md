# game/triggers/

Mission triggers in the Warcraft III style: a mission lists `TriggerDef`s (plain JSON) on `triggers`. Each tick, an **event** may fire; if every **condition** holds, the **actions** run in order.

| File | Owns |
|------|------|
| `triggerTypes.ts` | The data model: `TriggerDef`, `TriggerEvent`, `TriggerCondition`, `TriggerAction`, regions, unit filters. |
| `TriggerManager.ts` | Event detection, condition checks, action dispatch, and checkpoint state (`toJSON` / `restoreFromJSON`). |
| `missionConditions.ts` | `evaluateVictoryCondition` (shared with victory checks) and `evaluateTriggerCondition` (adds `and` / `or` / `not` / `triggerFired`). |

## How it runs

- `LevelEventManager` owns the `TriggerManager`. It runs triggers at the start of `processLevelEvents`, before level events, and supplies spawning and messaging through `TriggerActionHost`.
- `BaseMissionDef.initializeGameState` calls `engine.registerTriggers`. Checkpoint loads (`sessionLoad.ts`) call `engine.setTriggers`, which keeps the restored state. That state is serialized as `triggerState` beside the level-event fields.
- Level events can be gated on triggers with `afterTrigger` / `untilTrigger`, the same way they are gated on objectives. A gated `continuousSpawn` starts its interval when the trigger fires.

## Semantics

- `unitEntersRegion` is edge-triggered: it fires once per matching unit that is inside now and was not on the previous check. A unit that appears inside the region also counts. Region membership is tracked even while a trigger is disabled or spent, so turning a trigger on never fires for units already standing inside.
- `fireOnce` defaults to true, and `enabled` defaults to true.
- The triggering unit is passed to actions. `spawnWave.nearTriggeringUnit` uses it.

- `everyTick` fires once per tick with no triggering unit; with conditions such as `battleVariableAtLeast` (a battle variable has reached a value) and the default `fireOnce`, the trigger fires the first tick they hold. Level events then gate on it with `afterTrigger`.

- `setBattleVariable` writes a battle variable; `battleVariableAtLeast` is a `VictoryCondition` leaf, so objectives and victory checks read it too. Timed spawn sequences (`storylines/spawnSequence.ts`) count their beats this way, so a "survive until the last beat" objective is pure data.

- `wakeSpecialTiles` wakes every dormant tile of a def (optionally inside a rect) through `wakeSpecialTile`, the same path as proximity activation. With `flickerSeconds` the tiles come on one by one in a fixed scattered order, each stuttering through `TILE_FLICKER_PATTERN` before it stays lit; pending steps are serialized (`tileFlickers`). The Crossroads lights the great hall with it when the party walks in. It wakes `activationLocked` tiles too.

- `extinguishSpecialTiles` is the reverse: every awake tile of a def (optionally inside a rect) goes back to dormant through the host's `extinguishSpecialTile`. With `flickerSeconds` they go out one by one in the same scattered order, each stuttering through `TILE_EXTINGUISH_PATTERN` (the wake pattern backwards, ending dark). Pending steps carry `kind: 'extinguish'` (a missing `kind` is a wake, for old checkpoints). With `lock`, every matched tile, awake or dormant, is locked at once, so none can be relit by proximity mid-flicker or after. A wake replaces a tile's pending extinguish and vice versa.
- `activationLocked` (on `SpecialTilePlacement` and `SpecialTile`, serialized) stops proximity activation for that tile: no progress, no ring. Only `wakeSpecialTiles` can light it. Use it for lights a mission turns on itself (e.g. altar crystals that come on in an ambush).

- `triggerFired` takes an optional `afterSeconds`: true only once that much battle time has passed since the trigger first fired (`firedAt`, serialized). Chain timed beats with it.
- Finale building blocks: `addUnitTag` (e.g. `UnitTag.Cutscene` on the heroes: no HP loss of any kind, never owes orders), `lightWave` (a `LightWave` effect per standing special tile of a def; with `destroysDarkCreatures` its front kills each dark creature it reaches; waves in flight are serialized), and `victory`. Quest: Crystal Corruption's finale uses all three.

### Staged scenes

- `timeStop` stops the world for everyone (`engine.startTimeStop`, nobody exempt, capped at `MAX_TIME_STOP_TICK_SECONDS`). Triggers keep running during it, but world time does not: `triggerFired.afterSeconds`, `lightWave` and tile flickers wait until it ends. To follow a scene, chain on `triggerFired` with a small `afterSeconds`; it counts from when time resumes.
- `swapUnits` trades the places of two groups, one pair every `intervalSeconds` (the first after one interval). It counts **sim ticks**, so it runs through a Time Stop. Pairs are fixed when the action runs (living units, engine order; `region` narrows `withUnits` only); a pair that loses a member is skipped. Pending trades are serialized (`unitSwaps`).
- `playEcho` plays `echoes[counterVariable]` and raises the counter, so triggers that share the list and the counter play it in order whichever fires first. It starts a **scene** of the echo's length (below) and shows `EchoFigure` / `EchoLine` effects (`effect_defs/echoEffects.ts`), which run on wall time and hold at a pause plane. The effects are not in checkpoints: a client that rejoins mid-scene sees only the rest of the stop.
- **Orders:** a hero who becomes free on the very tick a scene starts still gets that one order pause (units freeze from the next tick). The scene holds until it is answered, the order is kept until time resumes, and frozen heroes never owe orders, so nothing stalls. The Crystal Laser behaves the same way.
- `paintTerrain` repaints cells through `TerrainManager.replaceFloorTile`, blocked ground included (not `Impassable` void). `addBattleVariable` adds to a battle variable. `pulse` draws spreading rings at a world point (render-only).

### Boss moments

- `defeatUnits` kills every living unit of a character the usual way (`unit_died`, corpse, kill objectives), also one that is intangible. It is how a fight ends for a boss nobody can hit.
- `speak` shows lines over units' heads one after the other (`effect_defs/speechEffects.ts`), each up for 1.5 s plus 0.036 s a letter. `voice: 'shadow'` is violet. A line whose speaker is not alive is left out, so speak before `defeatUnits`. With `holdBattle` a **scene** lasts as long as all the lines. To follow them, chain on `triggerFired` with a small `afterSeconds`: world time stands still meanwhile, so it fires just after they end. The actions after `speak` in the same trigger run at once. The effects are not in checkpoints: a client that rejoins mid-scene sees only the rest of the hold.
- A **scene** is a Time Stop with `scene: true` (`startTimeStop`, or `startScene` on the action host): the battle stands still and plays it out by itself. Nobody is asked for orders from the tick it starts on, it may last up to `MAX_SCENE_TICK_SECONDS`, and battle speed does not stretch it. Use it for anything that is watched, not played. A plain `timeStop` action lets an order pause form on its first tick, which holds the effects until somebody gives an order. In turn based a scene waits for the objectives card (`useSceneWaitsForCard`).
- `pushDarkEdge` throws the dark edge back by some tiles (`directors/nightfall`). It does nothing without a nightfall director, or while the dark is rolling out.

## Adding to the system

- **Event:** add a member to `TriggerEvent` and a `case` in `TriggerManager.collectEventFirings`. Any per-event memory goes in serialized state, keyed `${triggerId}#${eventIndex}`.
- **Condition:** add a `VictoryCondition` leaf (it then works for victory checks too) or a trigger-only member in `evaluateTriggerCondition`.
- **Action:** add a member to `TriggerAction` and a `case` in `TriggerManager.runAction`. Reach engine services through `TriggerActionHost`; do not import managers directly. Describe it in `storylines/missionOverview/missionSpawnSummary.ts` (and `missionStoryOverview.ts` if it says something).
- Never rename a trigger `id` that has shipped: checkpoints key state by it.
