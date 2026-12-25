# Directors (`game/directors/`)

A director is a mission-declared, serialized, per-tick controller that coordinates a set of units: the chessboard that plays its pieces as one army today; later, say, a conductor sequencing a choir of turrets or a boss arena rotating its hazards. Units it drives keep a behavioural fallback (their own AI) for when no director is present.

| File / folder | Owns |
|---|---|
| `directorTypes.ts` | The director type contract (`create`, `tick`, `toJSON`, `fromJSON`), the context a director gets, the checkpoint shape, and the type registry (`defineDirectorType`). |
| `directorConfig.ts` | The union of mission director configs and the list of built-in types. A new director type is registered here. |
| `DirectorManager.ts` | `GameState.directorManager`: creates instances from configs, ticks them in declaration order, (de)serializes them. Keeps a checkpointed director of an unknown type as-is. |
| `chessBoard/` | The Chess Board director: claims the board pieces on a bounded board and activates them on a world-time cadence with captures, opening book, then quiet moves; tempo setter; one-way `escalation` stages by share of the army gone; holds the board while a piece is in its last stand. Move rules live in `game/boardPieces/` (see its `AGENTS.md`). |
| `orderedActivation/` | The Ordered Activation director: a group of special tiles (`groupId`, each with a `symbol`) that must be woken in a rolled order, optionally a loop. Publishes the answer as battle variables, checks only once enough tiles are awake, puts the group out on a wrong answer. `sequenceMatch.ts` holds the order rule. |
| `respawner/` | The Respawner director: keeps up to N of one enemy alive (N by party size), raising the next at a fixed cell a world-time delay after a slot frees, or with `timing: 'roundStart'` as a round starts (every free slot at once). With `summonerCharacterId` it rises beside that living unit instead of a cell, and none come without one (the Court Magician's raven). A rising battle variable can hurry a running wait; another stops it for good. |
| `courtCrystals/` | Two directors that make dark crystals (`court_crystal`) attack without the Court Magician, one crystal at a time (1404, 1408, 1409). `crystalPatternDirector.ts`: raises its own crystals and repeats one attack on a steady beat (`ram` a hero, `nova` in turns, `swapSquares` on a checkerboard, `cycle` round a route of tiles each), only while a hero is in its region; a battle variable shatters them. `crystalAmbushDirector.ts`: every so often a crystal arrives near a random hero (`ConvergingCopies` in its attack's colour), makes one attack unlocked by a battle variable and shatters. Pattern crystals need a living master or a stand-in (`standsInFor`). |
| `closingArea/` | The Closing Area director: a floor rectangle whose edges close in at the owner's health steps, pushing units in, sealing the tiles left outside and carrying its lamps with it. Never leaves a unit in a wall. Others read the live rectangle through `game/arenas/closingAreaView.ts`. |
| `arenaFire/` | The Arena Fire director: the walls of a closing area shoot arrows and lob darkness while the owner lives, faster as it is hurt, with a shot alongside its big attacks and volleys when a tally battle variable fills. Declare it **after** its closing area. |
| `slowSection/` | The Slow Section director: one slice (`game/arenas/areaSections.ts`) of a closing area slows heroes; a rise of its cue variable moves it, warned first. A rise while a move is already announced is dropped. |

## Rules

- **Lifecycle.** Missions declare `directors` (`MissionBattleConfig`); `BaseMissionDef.initializeGameState` creates them last, after units spawn, so they can claim existing units. A restored checkpoint carries them, so restore never re-creates them.
- **Tick.** Once per simulation tick in `GameEngine.tickDirectors`: after orders, AI, units and projectiles, right before the unit-component hooks; skipped during a story pause. A director whose `tick` returns `'finished'` stays (and serializes) but is not ticked again.
- **Claiming.** A director marks the units it drives (for board pieces, `boardPiece.directorId`); their fallback AI leaves claimed units alone.
- **Determinism.** Seeded RNG only (`ctx.engine.generateRandomInteger`), world time (`ctx.gameTime`) for cadences, unit ids (never references) in state.
- **Checkpoint.** The `directors` key is written only when the battle has directors, so director-free checkpoints keep their shape. Renaming or restructuring a director's serialized state needs an upgrade step (`game-engine` skill).
