---
name: mission-playthroughs
description: Bots that play whole Minion Battles missions headlessly, to check and tune a level. Slow, so only run when the user asks. Use when finishing the design or rework of a level or boss fight (to offer a run), when the user asks for a bot playthrough or bot tuning, or before touching a `*.playthrough.test.ts` file.
---

# Mission playthroughs

Simple bots play a real mission from start to end and report time, damage, stuck stretches and attacks with no way out. Useful, but a single file can take minutes, and the user tunes balance by hand. So they are **opt-in**.

## When to run

- **Only when the user asks.** Never as part of verifying a change, a plan's final step, a commit or CI. This covers `npm run test:playthrough` and any throwaway script that plays a mission with the bots.
- **Offer a run once, when you finish designing or reworking a level** (a new mission or boss fight, or a changed layout, objectives, encounter flow or boss moveset). Finish the work and its ordinary tests first, then end with one question, for example: "Want me to run the bot playthrough and tune The Long Walk?" Then wait for the answer.
- **Do not offer, run or tune after a small balance change** (health, damage, timings, spawn counts, cooldowns). Make exactly the change asked for. The user is tuning by hand: do not adjust other numbers to compensate.
- A yes covers that level, this time. It does not carry over to later changes.

If a change breaks what a playthrough file imports or a route it walks, fix the file so it type-checks, and say that you did not run it.

## When the user says yes

1. Run only that level's file: `npm run test:playthrough -- <file>`. Run the whole project only if they ask for every level.
2. If the level has no playthrough yet, write one; do not write one before the user says yes.
3. Report what the bots found, then tune if the user asked for tuning, and list every number you changed.

The bots never block or heal, so their damage is an upper bound: use it to compare two tunings, not as a difficulty.

## Where things are

- Files are named `*.playthrough.test.ts`, beside the level's ordinary tests. `vitest.workspace.ts` puts them in the `playthrough` project, which exists only when the command line names it, so no other Vitest run picks them up.
- **Never put a whole-mission bot run in an ordinary `*.test.ts`.** Quick checks of a level's mechanics (gates, lights, objectives, spawns), without playing it through, do belong there.
- Bots: `testing/harness/heroBots.ts`. Castle missions: `prisonMissionHarness.ts` (routes, styles and reports are explained in its header) and `intakeMissionHarness.ts` in `storylines/WorldOfDarkness/missions/castle/`. Boss fight: `card_defs/19_enemy_jailor/jailorFightHarness.ts`. All under `app/js/games/minion_battles/`.

Two players in the live app is a different tool: see **jp-playtest**.
