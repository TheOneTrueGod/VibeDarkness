# Replay replaces a mission's research reward

> **Completed 2026-12-10.** Campfires (`CampsiteMission`) and the Core Upgrade station (`CoreUpgradeMission`) set `replacesResearchRewardOnReplay`. A new victory rewrites that character's quest-reward levels to the research listed on the new mission result (`replaceMissionResearchRewards`, applied from `persistCharacterMissionResult`). Training Grounds and one-time story picks stay add-only. Already-stacked nodes that are no longer on the result are not migrated. Tests: 3 files, 20 passed. Manual replay in the Mission Map was not checked (no local character with a cleared campsite or Core Upgrade).



Campfires (campsites) and the Core Upgrade station let the player pick free research. The pick is granted immediately (`grant_research_to_player` → `Character::addResearchLevel`) and copied onto the mission result as `researchRewards`. A later victory **replaces** that result (`upsertCharacterMissionResultList`, `Campaign::addMissionResult`), so the Mission Map tooltip and the victory popover already list only the latest pick. The character's research is never revoked, so a replay adds another upgrade and the old one stays.

After this plan, those missions' research is the reward on the result. Replaying removes the reward the previous clear listed and leaves the new pick.

## Design

### Who replaces

A mission opts in with `replacesResearchRewardOnReplay` on `IBaseMissionDef` and `BaseMissionDef` (default `false`). Set it on the class for:

- `CampsiteMission` — every rest spot, including the chapter 3 training campsite (`campsite_ch3_training_a`)
- `CoreUpgradeMission` — the Core Upgrade station (`campsite_ch3`)

Training Grounds stays out. Its Flurry grant is a pre-mission `grant_research_auto` with `skipIfResearched`, so a replay does not add a second copy, and it is not a chosen reward on the mission result.

Story missions that grant a one-time pick (Core Awakening, Cave Respite, equipment choices) stay on today's add-only grant. Widening the flag later is a one-line opt-in on those classes.

### What "replace" means

The story choice still grants the new node on the server before the victory is saved. `persistCharacterMissionResult` then rewrites the character's research so it matches the reward lists. Pure function, no PHP change:

```ts
export interface ResearchRewardState {
    researchTrees: Record<string, string[]>;
    researchNodeLevels: ResearchNodeLevels;
    researchSources: ResearchNodeSources;
}

/** `state` is the character after this clear's grants have already been applied. */
export function replaceMissionResearchRewards(
    state: ResearchRewardState,
    previous: readonly MissionResearchRewardEntry[] | undefined,
    next: readonly MissionResearchRewardEntry[] | undefined,
): ResearchRewardState
```

Order, one level per list entry, inputs not mutated:

1. **Undo `next`.** For each entry, drop one `QuestReward` level of that node.
2. **Undo `previous`.** Same, for the reward list still stored on the old mission result.
3. **Apply `next`.** Add one `QuestReward` level per entry, stopping at `getNodeMaxLevels` (unknown node ids cap at 1).

Dropping a level removes a `QuestReward` source only. A node whose sources are `Purchased` or `Admin` is left alone, including when the old result listed it but the grant never added a level. Do not use chapter skip's `removeResearchLevel`, which falls back to dropping whatever source is last.

That order is what makes a re-pick of the same node (including a leveled node such as Healthy) end at the same contribution as one clear: the story grant may already have added a level, step 1 takes it back, step 3 puts a single level on. Switching A → B removes A's quest level and keeps B. A second mission's quest level of the same node is a different entry and stays.

First clear: `previous` is empty, `next` was just granted. Undo then re-apply leaves the character unchanged, and repairs a grant that never landed.

A clear that records no research rewards removes the previous list. Hunger and item rewards already follow the replaced mission result; leave them alone.

### Where it runs

`persistCharacterMissionResult` (`useQuestFlow.ts`), victory only, when `MISSION_MAP[missionId].replacesResearchRewardOnReplay` is true. Same character fetch it already does. Previous list: `existingList` entry for that `missionId`. Next list: `nextExtras.researchRewards`. Spread the returned `researchTrees`, `researchNodeLevels`, and `researchSources` into the `updateCharacter` call that writes `missionResults`.

`UpdateCharacterHandler` already accepts those three fields. Each player writes their own character. Chapter skip keeps its own strip-and-regrant (`stripChapterResearchRewards`); do not call it from this path.

No UI work. The tooltip (`MissionTooltip` via `getResolvedMissionResearchRewards`) and the victory popover already render `researchRewards` on the result, and the result upsert already replaces that array.

### Already-stacked saves

Only the reward currently on the mission result is removed. Nodes stacked by earlier replays, after the result was overwritten, are not on that list and stay. There is no migration.

### No AbilityTest

This is campaign persistence. Coverage is the unit tests named on the steps. No `npm run test:sim`.

## Agent Instructions

Executed by `/jp-implement-plan` — see `.cursor/skills/jp-implement-plan/SKILL.md`. The invoking agent is the orchestrator only: it runs ready steps in parallel workers (Sonnet 5.5 unless the step says `opus`), owns this plan file (checks items off from the workers' reports), checks each wave, and reports completion. Each worker implements exactly one step, edits only that step's files, does not edit this plan, reports a one-line summary per item, and stops without spawning agents.

Per step: write the step's tests, run ESLint on the step's files only, and run `npx tsc --noEmit` when the step crosses an interface boundary (judge only errors in the step's files). Do not run Vitest. The final step runs every test file the steps list, once.

Between waves the orchestrator runs `npm run lint:changed` and `npx tsc --noEmit` once the workers have stopped.

Relevant skills: **research-trees**, **missions**, **working-on-minion-battles**, **scoped-testing**. `storylines/AGENTS.md`: a new mission field goes on both `IBaseMissionDef` and `BaseMissionDef`.

Do not commit. Leave unrelated working-tree edits alone.

## Steps

### Step 1: Opt-in flag on the mission def

Depends on: none
Model: sonnet
Files: `app/js/games/minion_battles/storylines/BaseMissionDef.ts`

- [x] Add `replacesResearchRewardOnReplay?: boolean` to `IBaseMissionDef` and to the `BaseMissionDef` class body, default `false`, with a doc comment: when true, a new victory replaces the research nodes listed on the previous result for this mission (see `replaceMissionResearchRewards`). Add the field to both the interface and the class so `MISSION_MAP` / `IBaseMissionDef` readers see it.
  - Field is on the interface and the class (default `false`), both documented. ESLint clean. `tsc --noEmit` reported no errors in this file (exit 2 from other files, likely other workers mid-edit).
  Verify: `npx tsc --noEmit` (errors in this file only). No new test file; Step 3 asserts the flag on the missions that set it.

### Step 2: Replace one mission's research rewards

Depends on: none
Model: opus (level and source accounting; easy to drop a purchased level or double-grant a re-pick)
Files: `app/js/researchTrees/replaceMissionResearchRewards.ts` (new), `app/js/researchTrees/replaceMissionResearchRewards.test.ts` (new)

- [x] Implement `replaceMissionResearchRewards` with the signature and three-step order in Design. Use `getNodeResearchSources`, `getNodeLevel`, `getNodeMaxLevels`, and `getResearchNode`. Add a `QuestReward` level the way `grantResearchLevel` does in `storylines/chapterSkip.ts` (do not import that private function). Removing a level deletes the node when the level hits 0, and deletes empty tree maps. Never drop a non-`QuestReward` source. Return a new state.
  - Cover at least: switch A → B; re-pick the same max-1 node; re-pick a leveled node whose story grant already added a level (Healthy-style, max ≥ 2); a `Purchased` level sharing the node is kept and a missing `QuestReward` source is a no-op; two quest levels of one node drop only one when `previous` lists it once; first clear (`previous` empty) round-trips a node the grant already applied; empty `next` removes `previous`; input state is not mutated.
  - Import node ids from the training tree (or another tree that exports them). No bare domain ids.
  - Implemented undo-next, undo-previous, apply-next. Drops only a QuestReward source. 12 tests cover the required cases plus a missed-grant repair, using Training node ids (Double Punch, Strong Punch, Healthy). ESLint clean. tsc showed no errors in these two files. Vitest left for Step 5. Note: both lists empty returns a new top-level object whose inner maps may be the same objects as the input.
  Verify: `app/js/researchTrees/replaceMissionResearchRewards.test.ts`

### Step 3: Campfires and Core Upgrade opt in

Depends on: Step 1
Model: sonnet
Files: `app/js/games/minion_battles/storylines/WorldOfDarkness/questMissions/campsite.ts`, `app/js/games/minion_battles/storylines/WorldOfDarkness/questMissions/coreUpgrade.ts`, `app/js/games/minion_battles/storylines/WorldOfDarkness/questMissions/researchRewardReplayOptIn.test.ts` (new)

- [x] Set `replacesResearchRewardOnReplay = true` on `CampsiteMission` and `CoreUpgradeMission` (class field, so every instance is covered).
  - Class field on both, so every campsite instance and `CORE_UPGRADE_CH3` opt in.
- [x] In the new test file, assert the flag is true on `CAMPSITE`, `CAMPSITE_CH3_TRAINING`, and `CORE_UPGRADE_CH3`, and false on `TRAINING_GROUNDS` and Core Awakening (`006_core_awakening`'s exported mission).
  - `researchRewardReplayOptIn.test.ts` asserts those three true and `TRAINING_GROUNDS` / `CORE_AWAKENING` falsy (`toBeFalsy`, so an inherited default `false` or an absent field both pass). ESLint clean. Vitest left for Step 5.
  Verify: `app/js/games/minion_battles/storylines/WorldOfDarkness/questMissions/researchRewardReplayOptIn.test.ts`

### Step 4: Apply the replacement when the victory is saved

Depends on: Step 1, Step 2
Model: sonnet
Files: `app/js/games/minion_battles/storylines/replayedMissionResearch.ts` (new), `app/js/games/minion_battles/storylines/replayedMissionResearch.test.ts` (new), `app/js/games/minion_battles/useQuestFlow.ts`

- [x] `buildReplayedMissionResearchUpdate({ replacesResearchRewardOnReplay, researchTrees, researchNodeLevels, researchSources, previousRewards, nextRewards })` returns `null` when the flag is false, and otherwise returns `replaceMissionResearchRewards(...)`.
  - New `replayedMissionResearch.ts`. False or undefined returns null. Tests cover the gate, A→B, and an empty next list. ESLint clean. tsc reported no errors in these files.
- [x] In `persistCharacterMissionResult`, on victory, when `MISSION_MAP[missionId]?.replacesResearchRewardOnReplay` is true, pass the character just loaded and the previous result's `researchRewards` plus `nextExtras.researchRewards`. Spread a non-null patch into the same `updateCharacter` as `missionResults`. Defeat and non-opt-in missions write mission results exactly as they do today.
  - Victory-only patch in `useQuestFlow.ts`, spread into the existing `updateCharacter` with `missionResults`. Defeat and non-opt-in missions are unchanged.
  - The new test covers the flag gate (false → `null`, true → the replaced state) by calling `buildReplayedMissionResearchUpdate` directly. Do not mount the hook.
  Verify: `app/js/games/minion_battles/storylines/replayedMissionResearch.test.ts`

### Step 5: Verification

Depends on: Step 1, Step 2, Step 3, Step 4
Model: sonnet
Files: (reads tests only; edits a step's file only to fix a failure that step owns)

- [x] Run, once:
  - `npx vitest run --project unit app/js/researchTrees/replaceMissionResearchRewards.test.ts app/js/games/minion_battles/storylines/WorldOfDarkness/questMissions/researchRewardReplayOptIn.test.ts app/js/games/minion_battles/storylines/replayedMissionResearch.test.ts`
  - Fix failures in the file of the step that owns them, then re-run that file. No `npm run test:all`, no `npm run test:sim`.
  - 3 files, 20 tests passed (`replaceMissionResearchRewards` 12, opt-in 5, `replayedMissionResearch` 3). No files edited.
- [x] Manual, if a local character has already cleared a campsite or Core Upgrade: replay it, pick a different node, and confirm the Mission Map tooltip lists only the new node and the Upgrades tab no longer has the previous quest reward. Record the result on this item. Skip with a note when no such character is available.
  - Skipped. No local character with a cleared campsite or Core Upgrade was available. The Mission Map tooltip and Upgrades tab were not checked by hand.

## Parallel layout

| Wave | Steps | Notes |
|------|-------|-------|
| 1 | Steps 1, 2 | Flag and the pure replace function. Disjoint files. |
| 2 | Steps 3, 4 | Opt in the two mission classes; wire the victory save. Disjoint files. |
| 3 | Step 5 | Runs the three test files once. |
