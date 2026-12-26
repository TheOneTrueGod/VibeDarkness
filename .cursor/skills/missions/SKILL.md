---
name: missions
description: Create and edit campaign missions in Minion Battles. Use when adding missions, mission structure, objectives, storyline flow, or terrain stitched from segments (TerrainGrid/stitchTerrain).
---

# Missions

## When to use this skill

Use this skill when:
- Creating or editing campaign missions in `app/js/games/minion_battles/storylines/**/missions/*.ts`
- Configuring mission objectives, spawns, terrain, or story segments
- Adding storyline edges and mission flow

## Mission startup flow

- Mission selection happens on the campaign/lobby side before entering Minion Battles.
- In-game Minion Battles state must include `selectedMissionId`.
- Minion Battles starts at `character_select` (there is no in-game mission voting screen).

## Mission filename convention

**The first three characters of a campaign mission's filename should be the mission number** (zero-padded). Examples:

- `001_dark_awakening.ts` — Mission 1
- `002_towards_the_light.ts` — Mission 2
- `003_light_empowered.ts` — Mission 3

This convention helps order missions and identify their sequence in a campaign.

## Map segments

For reusable terrain, use **map segments** from the storylines folder.

**Layout-composer missions** (opt-in): set `mapLayout` (destination tiles + `{ kind: 'spawn' }` slots) and optional `spawnSegmentId`. `BaseMissionDef` composes terrain via `terrain/missionLayout.ts`; the home tile is `storylines/homeBase.ts`. Do **not** use world-grid `gridCol`/`gridRow` for those placements. Example: `WorldOfDarkness/missions/010_circle_arena.ts`. Existing missions keep hand-written `stitchTerrain`.

## Terrain grids and `stitchTerrain`

- **Compose** maps with `stitchTerrain` and `TerrainGrid.createTerrainFromArray` as documented in **`map-segments`** (`.cursor/skills/map-segments/SKILL.md`).
- **`stitchTerrain` takes a matrix of segments:** each inner cell is `TerrainType[][]`. Match the nesting to the layout (horizontal strip, vertical stack, or 2×2 quadrants)—do not flatten or nest in a way that turns “one stitched row” into “many phantom tile columns”.
- **Global vs segment-local coords:** player spawns, objectives, enemies, `specialTiles`, and scripted tile adds use **global** grid indices; derive them from each segment’s **origin** in the stitched map plus segment-local POIs.
- **Darkness:** if the mission should show the default overworld/cave darkness overlay, set `lightLevelEnabled` / `globalLightLevel` like other missions in the same campaign folder—do not rely on implicit defaults.

For segment file layout, POI exports, and anti-patterns, read **map-segments** end-to-end before editing complex maps.

## Movement targets and story text

- **Objective types:** every `BattleObjectiveDef` sets `objectiveType` (`storylines/objectiveTypes.ts`: `ReachLocation`, `EliminateAll`, `KillTarget`, `Survive`, `Protect`). `OBJECTIVE_TYPE_DEFS` picks the default hints: only `ReachLocation` draws faint footprint tiles (`showObjectiveTiles`), over the `allUnitsNearPosition` area by default or explicit `tiles` (e.g. `getTilesAroundTile(col, row, 1)`). Other types show the `showObjectiveMarker` "!" alone. `storylines/objectiveTypes.test.ts` audits every mission's objectives.
- **No enemy names in story text:** story phrases, mission/quest `description`s and other narrative use descriptors ("glowing insects", "the nest"), not unit names. Objective labels and titles may name enemies. See `narrative/writing-style-enemies/STYLE.md`.

## Key types and locations

- Mission base: `app/js/games/minion_battles/storylines/BaseMissionDef.ts`
- Types: `app/js/games/minion_battles/storylines/types.ts`
- Story types: `app/js/games/minion_battles/storylines/storyTypes.ts`
- Story background images: `assets/story/` (see **minion-battles-assets**)
- Mission registration is automatic: `storylines/index.ts` builds `MISSION_MAP` from every `BaseMissionDef` instance exported by `storylines/*/missions/*.ts` and `storylines/*/questMissions/*.ts`, keyed by `missionId`. No import or map entry is needed. `missionRegistry.test.ts` checks that every storyline, chapter and quest mission id resolves and that ids are unique.
- Storyline flow: `app/js/games/minion_battles/storylines/WorldOfDarkness/WorldOfDarkness.ts` (edges)
- **Tests after mission edits:** co-located `missions/*.test.ts` only — never `vitest related` on a mission file (fans out via `MISSION_MAP`; see **scoped-testing**)
- **When a level is designed or reworked:** finish it, then ask the user whether to run the bot playthrough and tune it (see **mission-playthroughs**). Never run it unasked, and do not offer or tune after a small balance change.
- **`disabled`:** Optional on the mission def (`MISSION_MAP_DISABLED`). Non-admins cannot select or host it from the Mission Map or Campaign Summary; admins still can. Quest copies that subclass a disabled map mission must override `disabled` back to false if they should stay playable.
- **`objectivesIntro`:** Optional on the mission def (`storylines/types.ts`, next to `battleObjectives`). Set `false` to skip the centred objectives popover shown at mission start (the popover also never shows for missions with no objectives). Mid-mission and victory popover animations are unaffected. See `ui/components/AGENTS.md` (objectivesPopover).

## Post-mission choice options (dynamic rewards)

- **Ownership:** The **mission definition** (`MissionBattleConfig` / class extending `BaseMissionDef`) owns runtime post-mission choice rows when rewards depend on loadout or research.
- **Mechanics:** Implement optional `getPostMissionChoiceOptions(params: PostMissionChoiceResolveParams)` on that mission class (see `types.ts`). The post-mission story phrase can use an **empty `options` array** as a placeholder; the client merges in the computed rows from the mission def (see `PostMissionStoryPhase.tsx`).
- **Colocation:** Keep the helper logic in the **same mission file** unless it becomes large enough to split—then add a helper module under that campaign’s `missions/` folder (e.g. `WorldOfDarkness/missions/`) rather than a shared “choices hub” file.
- **Campfires and training stations:** A rest spot or training station is a `CampsiteMission` or `CoreUpgradeMission` (`WorldOfDarkness/questMissions/campsite.ts`, `coreUpgrade.ts`). A victory replaces the research listed on the previous result (`replacesResearchRewardOnReplay`). Build the next one as one of those classes so it inherits that.

## Main weapon (narrative / meta)

Missions and quest copy can reference a character’s **main weapon** (rock / stick / shield lineage, with future transforms) for flavor and gated choices. That concept is defined in the **campaign-characters** skill. Do not assume the main weapon maps 1:1 to battle loadout unless a mission explicitly implements that.

## Campaign resources and research costs

- Mission rewards and story choices should treat campaign `resources` as the base earned pool.
- Automatic victory grants live on `completionRewards` (`knowledgeKeys` and/or `resourceDelta`). `resourceDelta` is merged with story `grant_resources` in `Game.tsx`.
- When a mission/story grants research directly, do not mutate base campaign resources just for that grant.
- Effective resources used by research UI/checks are computed from:
  - `effective = base campaign resources - researched node costs`.
- Effective values can be negative; UI should render negative resource counts clearly (red styling).
- In mission result UIs, display research gained separately from raw resource deltas.
