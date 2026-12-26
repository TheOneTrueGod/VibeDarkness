# The Wardens (`card_defs/12_enemy_warden/`)

The elites of the prison wing: the Jailor's chain, strip and slam a size smaller, so players can read the boss before they meet him. The **Iron Warden** stands guard; the **Head Warden** (`head_warden`) is the stronger one, on a longer chain, and comes for the party from wherever he is raised. **Tune in `wardenConstants.ts`.**

| Path (from `minion_battles/`) | Owns |
|---|---|
| `wardenConstants.ts` (here) | Every id and number of both, their pace included. Unit defs import it, so it stays dependency-light. |
| `wardenScript.ts` | The order of their attacks, and who stands guard first. |
| `wardenAttacks.ts` | Shackle, slam and strip with a Warden's words and pictures, from `../gaolerAttacks/`. Each Warden hands in his numbers. |
| `1201_*` to `1208_*`, `wardenAbilities.ts` | One ability each, and the list `AbilityRegistry` registers. 1204 (flick) and 1205 (call) are both Wardens', 1206 to 1208 the Head Warden's. |
| `game/units/unit_defs/unitDef.ts` | `wardenDef`, what both have in common: the chain flick (`proximityCast`) and the call (`hpStep`), which go off beside the script. |

- **The call** only adds one to `WARDEN_CALL_VARIABLE`. What comes is up to the mission: a director or level event listens to it.
- **One chain at a time:** the script shackles only when nobody is on a chain of his. The Iron Warden's strip and first slam, and both strips of the Head Warden, have to land while it holds: `ironWarden.test.ts` and `headWarden.test.ts` check it after a change of timings.
- **A Warden's stake** breaks at the third hit, however hard the hits are (`WARDEN_STAKE_HITS`), and so does the one of an iron ring in the floor; the Jailor's posts have health.
- **What crosses the gap** to a slam or a strip is `WARDEN_SLAM_REACH` and `WARDEN_STRIP_REACH` (see `StrikeReach`): drawing only.
- **No chains for now:** while the battle variable `WARDEN_NO_CHAINS_VARIABLE` is 1 or more, no Warden throws one (`unlessVariable` in the script). A mission sets it while everybody has to run.
- **The Jailor on his rounds** (`jailor_on_rounds`, Lights Out) is not a Warden and not the boss: an intangible figure in the yard that nothing can aim at or hurt, moved by the `rounds` director (`game/directors/`).
- No `aiSettings` on `ENEMY_IRON_WARDEN` or `ENEMY_HEAD_WARDEN`: they would make him step back while a cast recovers.
