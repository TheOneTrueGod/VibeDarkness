# Gaoler attacks (`card_defs/gaolerAttacks/`)

The attacks every gaoler of the prison wing has, as factories: each takes a table of numbers (ids, texts, sizes, timings, colours) and returns a whole ability. The Jailor (`../19_enemy_jailor/`) and the Iron Warden (`../12_enemy_warden/`) use them. This folder has no abilities, ids or numbers of its own and imports nothing from theirs.

| File | Owns |
|---|---|
| `bigAttack.ts` | `BigStrikeRules` (damage, colour, body share, `onMiss`) and `defineBigAttack`, `bigStrike`, `landBigStrike`: he plants himself, the floor is marked, it lands. One rules object per gaoler. The optional `reach` (`StrikeReach`) draws how the blow gets there: he lunges, and a weight on a chain arrives as it lands (`game/effect_defs/ironReachEffects.ts`). |
| `slam.ts`, `chainLane.ts` | `defineSlam`: a circle where the target stood. `defineChainLane`: a strip over the target's stake; `runsTo` says where it ends (`bars` or `solid`). |
| `shackle.ts` | `defineShackle`: the mark that follows a hero, the stake, the chain. A stake has health by party size, or a number of `hits`. `secondHeroAtHealth` lets one cast take two. |
| `closeSwing.ts` | `defineCloseSwing`: the light hit round him, cast by the `proximityCast` component. |
| `aim.ts`, `laneReach.ts`, `airMarks.ts` | Who and where a cast is aimed, how far a lane runs, words and rings in the air. |

## Rules

- What only one gaoler does is an option with a default of "no", never a check for who is casting.
- Both gaolers change with this code: run the tests in both folders.
- `solid` asks for terrain that `blocksProjectiles`. The sealed floor of a shut gate does not, so a lane runs over it.
