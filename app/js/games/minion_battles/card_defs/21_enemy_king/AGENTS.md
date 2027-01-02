# The Fallen King fight (`card_defs/21_enemy_king/`)

The last boss of Chapter 3, in two missions: The King's Court (throne room, board) and The Last Light (great hall, churchyard, nave, altar). He cannot be hurt: lights that die move the fight on, and three pulses of the altar end him. This folder owns his abilities, numbers and attack order; everything else is a reusable engine piece. **Tune in `kingConstants.ts` first.**

## Where things are

| Path (from `minion_battles/`) | Owns |
|---|---|
| `kingConstants.ts` (here) | Ids, numbers, battle variable names, torn shadow presets, his bands ahead of the dark. Unit defs import it, so it stays dependency-light. |
| `kingScripts.ts` | What he casts in each room, and his unit phases. |
| `2101_*` to `2133_*` | His blows, listed in `kingStrikeAbilities.ts`: sweep, shadow waves, Devoured Light, Falling Dark and its barrage. |
| `2140_*` to `2172_*` | What belongs to one room, listed in `kingRoomAbilities.ts`: Sever, Decree, Eclipse, Crown of Shots, Call the Dark. |
| `2180_*` to `2191_*` | Damage of the edge, bursts, ghosts and chandelier, listed in `kingDarkAbilities.ts` (`kingDamageOwner.ts`). |
| `kingAbilities.ts`, `kingMarks.ts` | What `AbilityRegistry` registers; cracked floor where a blow lands. |
| `game/units/unit_defs/unitDef.ts` | `fallen_king`, `fallen_king_last` (`bossProgress` instead of a health bar, `longShadow`), `king_ghost`, `torn_shadow`. |
| `storylines/WorldOfDarkness/missions/016_the_kings_court.ts`, `030_the_last_light.ts` | The missions: triggers and objectives. `castle/kingLayout.ts` has every cell and director of both, `castle/castleBosses.ts` the boss setup. |
| `storylines/worldOfDarkness/chapter3.script.ts` (from `app/js/`) | His lines. |

Engine pieces: nightfall, edge volleys and light path (`game/directors/AGENTS.md`), pitch dark (`game/lighting/AGENTS.md`), torn shadows (`game/tornShadows/AGENTS.md`), lane surge, shot arcs and tile shapes (`abilities/AGENTS.md`). The drawn design is the Storybook entry `chapter3-king` (the game never imports from it); effects are in `fallen-king-effects`.

## Rooms

`king_room` is set by the nightfall director: the number of its running stage.

| `king_room` | Room | What moves the fight on |
|---|---|---|
| Part one, 1 | Throne room | The party: lights crystals, turns both winches and leaves by the south door. His Decree takes one pair of crystals at a time (the pair behind the throne dies by itself first). |
| Part one, 2 | Board | Crystals die on the clock among chess pieces and slits. With the third-last the gate opens, and it is an escape: more of everything until the party is through. |
| Part two, 1 | Great hall | Crystals die, and the chandelier's hook moves east as the dark comes in; then it comes down. Ghosts and shots come out of the edge from the start (`KING_STEADY_GHOSTS`, `KING_HALL_SHOTS`). |
| Part two, 2 | Churchyard | The chandelier rolls out and sticks between the plants in front of the chapel. His barrage (`KING_BARRAGE`) comes down round it. Each lump knocks sparks out of it that light the next chapel crystal (`KING_SPARKS_LIGHT`), to call the party on, and the last one breaks it. |
| Part two, 3 | Nave | The chapel crystals die one after another (`KING_NAVE`). The dark follows, and ghosts and wolves wait between the pews. |
| Part two, 4 | Altar | Three pulses. He stops outside the altar's light and opens with Eclipse. |

## Battle variables

| Variable | Written by | Read by |
|---|---|---|
| `king_lights_out` | nightfall, per light it takes, lit or not | edge volleys (each rise, and which of the hall's two beats runs) |
| `king_throne_dark` | nightfall, throne stage done | his script (no more Decree or Sever), the trigger that lets the board start without everybody there |
| `king_door_open` (`kingLayout.ts`) | a trigger in `016`: both winches turned | the throne room's portcullis, the triggers that start the board |
| `king_board_entered` (`kingLayout.ts`) | a trigger in `016` | board stage, piece respawner, slits |
| `king_gate_open` | nightfall, `KING_ESCAPE.crystalsLeft` board crystals left | gate, its lamps and his lines, objective; the escape: pieces quicken, the faster slits, his phase (call after call) |
| `king_board_left` | a trigger in `016`: everybody through the gate | pieces, slits and his calls stop |
| `king_hall_dark` | nightfall, hall stage done | chandelier falls, his script (no more Sever or Eclipse), his lines |
| `king_chandelier_down` | light path, when it lands | yard stage, yard ghosts, narration |
| `king_chandelier_stuck` | light path, at the end of its way | his phase `barrage`, the pews' ambushes |
| `king_altar_awake` | Dark Barrage (2133), with its last lump | the chandelier shatters, nave stage, yard ghosts stop |
| `king_chandelier_hits` | Dark Barrage, per lump that lands | light path: sparks fly out |
| `king_sparks_landed` | light path, as they arrive | `030`: the next chapel crystal lights up, the altar with the last |
| `king_nave_dark` | nightfall, nave stage done | altar lines, the pulse trigger, objective, the pews' ambushes stop |
| `king_shadows_out`, `_home` | torn shadow ops; Sever and `030` triggers zero home | the pulse trigger, his script |
| `king_run_cue` | Call the Dark (2172) | edge volleys |
| `altar_pulses` | the pulse trigger in `030` | his phases, the altar's pips, objective |
| `king_decrees` | Decree | which line he says next |
| `king_last_light_over` (`030`) | the last trigger | victory |

## Traps

- A new room where he casts Call the Dark needs an edge volley cue on `king_run_cue`, or the call does nothing.
- He is always to be seen: no burrows that go under, and no hiding. He walks from room to room in front of the dark, and hurries (`hurry` in `KING_BANDS`) once it has overtaken him. To the board he goes ahead of it and waits there (`waitsAtPx`): change that when the dark comes to rest somewhere else. A dark edge quicker than `KING_SPEED` times that leaves him behind, and so does a way he cannot walk.
- The boss bar shows every light of the nightfall's stages, in the order they are listed. A light that is in no stage is not on it.
- In the throne room the dark stops short of crystals nobody has lit, too. Lighting one gives light to stand in; it neither holds the dark up nor hurries it.
- If everybody leaves the throne room early, the board begins at once and the dark takes what they left burning. Crystals lost that way set off no shots and no ghosts.
- With every crystal out and the door still shut the party stands in the dark. It can still turn the winches.
- Nothing but the barrage moves the fight on from the yard. He casts it again and again until the chandelier is broken, so it cannot get stuck when a cast is broken off.
- The chapel crystals die in the order `KING_CHAPEL_CRYSTALS` lists them, and the dark stops short of the nearest one still burning: a changed order can run it to the altar.
- Sever and Decree cannot be cast while a shadow is loose, so he does not go on to the next room until every shadow is won back. Ghosts keep coming meanwhile. Eclipse is only cast when every hero can reach light: a script needs something else to do.
- The slits beside the board are the dark's (`side` of the `wallTraps` director): no piece is hurt by them. Those of the prison wing still hit everybody.
- Every attack of his sets `warningSeenInDark`: most of the fight is on dark floor.
- The sweep takes him to a hero and back (`approach` in `defineMarkedStrike`), through walls and whatever stands between. An interrupted one leaves him where he is then. The marks are made when he has arrived: a walk out of them counts from there, so `KING_SWEEP.windupSec` is all the time a hero has. It has its own damage, less than `KING_BIG_DAMAGE`.
- The floor his blows darkened (Devoured Light, Falling Dark) is not dark while the chandelier's light is over it, and is again once it has moved on or is broken (`KING_CHANDELIER.liftsDark`). The dark's time runs on meanwhile. The dark behind the edge stays.
- A hero in the chandelier's light gets 1 health back for every second there, until he breaks it (`KING_CHANDELIER.heals`). It does not give back max health the ghosts took.
- Falling Dark comes down on the heroes; the ones that burst (The Last Light) come down 3 to 6 tiles behind them as he sees them, apart from each other, with one shot of each burst aimed at the nearest hero (`KING_FALLING_DARK.beyond`). With a wall behind a hero they go to the side.
- His dark shots (edge, bursts, crown) wear stone down: `DARK_SHOT.rockHitsToBreak` of them break a tile, and never Brick. The great hall's tables are stone, here and in The Crossroads (`greatHallStoneTables`), so they are cover that gives way; the cells of its crystals stay Brick.
- A shadow wave crosses the whole map, up to the walls, and lies there for about 5 seconds (`KING_WAVE`) while he goes on with his script. So whatever he casts next has to leave room beside it, and a change of room or a stagger does not take it away.
- The altar is a `Crystal`, and a hero on a crystal's own tile is out of sight for every enemy but a scripted boss (`findEnemies`, `seesProtected`). His ghosts leave them alone.
- He is not a `dark_creature` and the altar burns with FireLight until the end, or light would kill him. Ghosts and pieces are.
- The dark is deadly from far behind the edge. Nobody is locked out of it.

## Decisions taken as defaults (the user can still change them)

1. Two missions, split at the gate before the great hall.
2. One pulse per cut, not per shadow: none is loose any more, and they came home. Until then he does not cut again.
3. Guarding takes 9 s in the throne room and great hall, 14 s at the altar, half as fast again while any hero stands beside the shadow (`guardSpeedNear`), and then 4 s beside it. One shadow per hero.
4. Every ghost that reaches your shadow takes 3 life and then 3 max health from you (`biteTakes`); no shield or block helps. Ribbons run from the shadow to you when it happens (`game/tornShadows/tornShadowVfx.ts`). They never eat it: it stays loose until you win it back. It drifts slowly to its owner once it is down, so one in the dark or under his shadow comes out by itself. It is slower than the dark edge while that moves (`driftPxPerSec`), and gets out when it rests. While it is gone you deal half damage. One still loose when the room changes goes back to its owner, and does not count as come home (`freeWhenRises: king_room`), or it would be left behind in the deadly dark.
5. The chapel crystals hang in pairs on the ends of the pews and in the transept, and light up one by one from the door to the altar, one for each lump of the barrage.
6. Walls, pillars and raised shields are cover from the shadow waves, for whoever is behind them (`abilities/laneCover.ts`). Stone is worn down while the wave lies against it and gone when the wave is (`KING_WAVE.breaksRock`); Brick stays. A shield stops the push as well as the damage, as everywhere in the game.
7. Real time: crystals, the guard clock and ghosts run on world seconds, and his casts are as long as turn based. Shots out of the edge, slits and the falling chandelier are warned with `warningSeconds` (longer).

Only a shadow's owner can win it back, or any hero while the owner is down (`isAttended` in `tornShadowHooks.ts`); in the drawn design anybody could.

## Tests

`kingStrikes.test.ts`, `kingRoom.test.ts` and `kingUnits.test.ts` here; `016_the_kings_court.test.ts` and `030_the_last_light.test.ts` beside the missions; each engine piece has its own beside it.

`kingFight.test.ts` and `kingFightAgain.test.ts` play both missions whole with bots (about a minute each): run them after a change to his script, the rooms or the dark. `kingFightHarness.ts` also measures: damage by source, room lengths, marks with no way out, shadows lost. Scenarios for the Ability Test page: `testing/scenarios/general/king_shadow.ts`, `king_nightfall.ts`.
