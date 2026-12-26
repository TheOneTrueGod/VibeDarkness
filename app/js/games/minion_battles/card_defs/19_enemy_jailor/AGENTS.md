# The Jailor fight (`card_defs/19_enemy_jailor/`)

Chapter 3 boss of the upper left wing. This folder owns his abilities, numbers and attack order. Everything else he needs is a reusable engine piece elsewhere. **Tune in `jailorConstants.ts` first:** health, timings, sizes, damage, the yard's steps, wall fire, rat packs.

## Where things are

| Path (from `minion_battles/`) | Owns |
|---|---|
| `jailorConstants.ts` (here) | Every id and number. Unit defs import it, so it stays dependency-light. |
| `jailorScript.ts` | The order of his big attacks and the Shackle, one script per phase (Intake, Lockdown, The Last Name). |
| `../gaolerAttacks/` | The attacks he shares with the Iron Warden, as factories fed by a table of numbers: slam (1901), shackle (1902), chain lane (1903), close swing (1912), and what every big attack is made of. |
| `jailorStrikes.ts` | His side of those: `JAILOR_BIG_STRIKE` (red, damage, tally on a miss) and `defineBigAttack`, `bigStrike`, `landBigStrike` bound to it. Also the yard's middle and his own chains (`takeReins`, `changeReins`). |
| `bell.ts` | `defineBell`: The Bell (1908) and Twice Round (1909), and which floor is safe. |
| `1901_*` to `1916_*` | One ability each. `chainAttackAbilities.ts`, `yardAbilities.ts`, `yardFireAbilities.ts` list them; `jailorAbilities.ts` is what `AbilityRegistry` registers. 1915 and 1916 are never cast: they own the walls' damage. |
| `game/units/unit_defs/unitDef.ts` | `jailor`, `gaol_stake`, `cell_rat`: phases, rat releases (`hpStep`), key ring (`proximityCast`). Spawn defs in `constants/enemyConstants.ts`. |
| `storylines/WorldOfDarkness/missions/028_royal_bedchamber.ts` | The mission. `castle/gaolYardLayout.ts` has the terrain and the three directors, `castle/gaolYardDoodads.ts` the furniture, `castle/castleBosses.ts` the boss setup. |
| `game/effect_defs/jailorEffects.ts`, `game/GameRenderer/renderers/ArenaRenderer.ts`, `ChainRenderer.ts` | What is seen: the strikes and juice; bars, warnings, slow third and tally plate; chains. |

Effects can be looked at on their own at `/campaign/ideas/storybook/jailor-effects`.

## Who casts what

- **The script** (`scriptedBoss` AI tree) casts everything except the two below. Change the order in `jailorScript.ts`.
- **The key ring** goes off when a hero lingers beside him, and **the rats** at health steps. Both run beside whatever the script is doing, and both have `canUse: () => false` so AI picking never chooses them. What they wait for is listed on the `jailor` def.
- **The rats' own target** is whoever is chained (`prefersPrey` on the `cell_rat` def, `unitAI/hunt/prey.ts`). They leave the hero they are chasing the moment another is chained.

## How the pieces talk (battle variables)

| Variable | Written by | Read by |
|---|---|---|
| `jailor_tally` | `raiseTally`: a big attack touched nobody | `arenaFire` director: more heat per mark, and volleys (then a reset) when full. `ArenaRenderer` draws the plate. |
| `jailor_bells` | The bell, when a cast's last toll lands | `slowSection` director: a rise moves the slow third. |
| `jailor_bell_third`, `jailor_bell_rings` (`bell.ts`) | Each toll as it is marked | The next toll, so safe floor alternates over the whole fight. |

The slow third also feeds back into the bell: each toll's safe third is picked from those every hero can walk to at their current tempo with `JAILOR_BELL.spareSec` left over.

## Decisions the user has not confirmed yet

The same in turn based and real time.

1. **A miss** is a big attack that touched nobody. A hit or a block keeps the wall clean; a dodge does not count as touched. A tripped Run Down is not a miss. Each toll of Twice Round counts by itself.
2. **The bell** leaves floor in one third only, and in that third only every other ring.
3. **A dash or teleport** stops at the end of the chain.
4. **Time:** a chain holds for `JAILOR_SHACKLE.holdSec` world seconds (one round), and the walls' arrows use the same timings in both modes.

## Traps

- `JAILOR_BELL.bodyShare` is also the share of a hero's body every other big attack needs, Run Down's width and the Iron Warden's attacks included.
- A change in `../gaolerAttacks/` changes the Iron Warden too. What only the Jailor does there is an option he passes: `onMiss`, `secondHeroAtHealth`, `runsTo: 'bars'`.
- The bell has to leave a safe spot that can be walked to at every yard size. After touching `JAILOR_BELL`, `YARD_STEPS` or the phase thresholds, run `yardAbilities.test.ts`.
- A new big attack goes through `defineBigAttack` or `landBigStrike` (or it never counts on the tally) and into `JAILOR_BIG_ATTACK_IDS` (or the walls send no shot with it).
- A `ShapeStrike` in a windup window after the cast's last Active interval is silently dropped: make its window Active, as the bell and Reel In do.
- A script cast only receives the aimed hero if the ability declares `targets`. A pick that fits nobody (`chained` with no chain out) widens to any enemy; use `onlyIf` to skip instead.
- Giving `ENEMY_JAILOR` `aiSettings` would make him step back while a cast recovers.
- In The Last Name the chains are in his hand, so anything that strikes round a stake aims at the hero's own spot.
- Directors run in declaration order: `arenaFire` must come after `closingArea`.
- Nothing drawn for the rat's bite may be wider than the rat (`CELL_RAT_BITE_MAX_WIDTH_PX` in `1914Ability.ts`).
- `gaolYardLayout.ts` draws the floor tile by tile and places cells by hand: changing `YARD_TILES` means redoing both.

## Tests

- `chainAttacks.test.ts`, `yardAbilities.test.ts` and `jailorUnits.test.ts` here; each director and engine piece has its own beside it.
- `jailorFight.playthrough.test.ts` plays the real mission to the end with bots for 1, 2 and 4 heroes in both modes (about two minutes). **Run it only when the user asks** (`npm run test:playthrough`, see the **mission-playthroughs** skill). `jailorFightHarness.ts` starts the mission; the bots are `testing/harness/heroBots.ts`. They never block or heal, so their damage is an upper bound: use it to compare two tunings, not as a difficulty.
- Scenarios `testing/scenarios/general/jailor_{chain,trip,bell}.ts` share the yard in `jailor_yard.ts`.
