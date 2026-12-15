# Storylines — Agent Notes

Campaign content lives under per-storyline folders (e.g. `WorldOfDarkness/` — see its `AGENTS.md`). QuestDefs for WoD are in `WorldOfDarkness/quests/` (`quests/AGENTS.md`); shared quest runtime is the `quest*.ts` modules in this folder. Mission planning data (spawn summary, overlay shapes, preview engine) is in `missionOverview/` (see its `AGENTS.md`). The preview engine is local to that tab.

## Mission definition pattern

`BaseMissionDef` (abstract class) and `IBaseMissionDef` (interface) are both declared in
`BaseMissionDef.ts` but serve different roles:

- Missions **subclass** `BaseMissionDef`
- `BattleSession` and `MISSION_MAP` type things as **`IBaseMissionDef`**

**When adding a new optional field to missions, add it to both** the interface (`IBaseMissionDef`)
and the class body (`BaseMissionDef`). Adding it to the class only compiles fine, but the field
will be `undefined` wherever `IBaseMissionDef` is used — including `BattleSession` — causing
silent runtime failures with no error message.

Layout-composer fields (`mapLayout`, `spawnSegmentId`, `composeMap`, `getFetchSegmentIds`) follow
the same rule. Verify with `npx tsc --noEmit` after making the change.

## Temporary buffs (Quest Rewards)

A story choice grants a stat buff for the rest of the quest with `temporaryBuff: { self?, others? }` on its option row (any passive stat, any `action`). See `temporaryBuffs.ts`. The buff is stored on the quest run, stamped into the lobby by `backend/LobbyManager.php`, and applied at player spawn in `BaseMissionDef`. Outside a quest it is dropped.
