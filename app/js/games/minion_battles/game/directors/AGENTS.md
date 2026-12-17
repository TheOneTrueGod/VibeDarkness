# Directors (`game/directors/`)

A director is a mission-declared, serialized, per-tick controller that coordinates a set of units: the chessboard that plays its pieces as one army today; later, say, a conductor sequencing a choir of turrets or a boss arena rotating its hazards. Units it drives keep a behavioural fallback (their own AI) for when no director is present.

| File / folder | Owns |
|---|---|
| `directorTypes.ts` | The director type contract (`create`, `tick`, `toJSON`, `fromJSON`), the context a director gets, the checkpoint shape, and the type registry (`defineDirectorType`). |
| `directorConfig.ts` | The union of mission director configs and the list of built-in types. A new director type is registered here. |
| `DirectorManager.ts` | `GameState.directorManager`: creates instances from configs, ticks them in declaration order, (de)serializes them. Keeps a checkpointed director of an unknown type as-is. |
| `chessBoard/` | The Chess Board director: claims the board pieces on a bounded board and activates them on a world-time cadence with captures, opening book, then quiet moves; tempo setter; one-way `escalation` stages by share of the army gone; holds the board while a piece is in its last stand. Move rules live in `game/boardPieces/` (see its `AGENTS.md`). |

## Rules

- **Lifecycle.** Missions declare `directors` (`MissionBattleConfig`); `BaseMissionDef.initializeGameState` creates them last, after units spawn, so they can claim existing units. A restored checkpoint carries them, so restore never re-creates them.
- **Tick.** Once per simulation tick in `GameEngine.tickDirectors`: after orders, AI, units and projectiles, right before the unit-component hooks; skipped during a story pause. A director whose `tick` returns `'finished'` stays (and serializes) but is not ticked again.
- **Claiming.** A director marks the units it drives (for board pieces, `boardPiece.directorId`); their fallback AI leaves claimed units alone.
- **Determinism.** Seeded RNG only (`ctx.engine.generateRandomInteger`), world time (`ctx.gameTime`) for cadences, unit ids (never references) in state.
- **Checkpoint.** The `directors` key is written only when the battle has directors, so director-free checkpoints keep their shape. Renaming or restructuring a director's serialized state needs an upgrade step (`game-engine` skill).
