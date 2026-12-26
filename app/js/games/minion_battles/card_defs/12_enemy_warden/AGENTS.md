# The Iron Warden (`card_defs/12_enemy_warden/`)

The elite of the prison wing: the Jailor's chain, strip and slam a size smaller, so players can read the boss before they meet him. **Tune in `wardenConstants.ts`.**

| Path (from `minion_battles/`) | Owns |
|---|---|
| `wardenConstants.ts` (here) | Every id and number, his pace included. Unit defs import it, so it stays dependency-light. |
| `wardenScript.ts` | The order of his attacks, and that he stands guard first. |
| `1201_*` to `1205_*`, `wardenAbilities.ts` | One ability each, and the list `AbilityRegistry` registers. All but the call come from `../gaolerAttacks/`. |
| `game/units/unit_defs/unitDef.ts` | `iron_warden`: the chain flick (`proximityCast`) and the call (`hpStep`), which go off beside the script. |

- **The call** only adds one to `WARDEN_CALL_VARIABLE`. What comes is up to the mission: a director or level event listens to it.
- **One chain at a time:** the script shackles only when nobody is on a chain of his. The strip and the first slam have to land while it holds: `ironWarden.test.ts` checks it after a change of timings.
- **His stake** breaks at the third hit, however hard the hits are (`WARDEN_STAKE_HITS`); the Jailor's posts have health.
- **What crosses the gap** to a slam or a strip is `WARDEN_SLAM_REACH` and `WARDEN_STRIP_REACH` (see `StrikeReach`): drawing only.
- No `aiSettings` on `ENEMY_IRON_WARDEN`: they would make him step back while a cast recovers.
