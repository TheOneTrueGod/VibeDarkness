# Castle traps (`card_defs/20_castle_traps/`)

What the prison wing's walls, floors and bell do to people: Slit Arrow, Iron Ring and Lights Out. **Nobody casts these.** Directors set them off; the abilities here only give a hit its name, picture and block rule, so it can be blocked and reads in the battle log.

| File | Owns |
|---|---|
| `trapConstants.ts` | Ids and numbers of the arrows, plates and rings. **Tune here.** |
| `bellConstants.ts` | Id and numbers of the bell. **Tune here.** |
| `trapAbilities.ts` | The three abilities, registered in `AbilityRegistry`. |

- The directors are `wallTraps`, `floorTriggers` and `shelterStrike` (`game/directors/`); a mission's layout file says where.
- The warnings in the constants are the turn based ones; real time makes a map's hazards warn longer (`game/warningTime.ts`).
- Arrows hit anybody (`HitRule` `anyone`) and have no owner, unless the director's `side` says whose slits they are (the king's board: the enemy's). The bell is an enemy's attack: heroes only.
- A ring borrows the Wardens' chain and stake (`game/chains/chainStake.ts`).
