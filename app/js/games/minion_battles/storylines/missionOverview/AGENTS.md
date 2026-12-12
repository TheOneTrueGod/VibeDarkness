# storylines/missionOverview/

Planning data for the Mission Overview tab (`/campaign/mission-overview/:missionId`, Managers and admins). It reads mission definitions and a tick-0 preview engine. That engine is local to the tab: Spawn places a row's units on it, and Reset rebuilds it. It never touches a live battle. The UI lives in `app/js/components/minionBattlesHomePage/MissionOverview/`.

| File | Owns |
|------|------|
| `buildMissionPreviewEngine.ts` | Builds a mission's engine at tick 0 with one placeholder player, mirroring the setup in `game/sessionLoad.ts` (`loadSession`) without the network. Keep the two in step when mission setup changes. |
| `missionSpawnSummary.ts` | Groups a mission's spawns into starting enemies, waves by round, continuous spawns and triggered / gated spawns, with HP (player-count scaled, as `LevelEventManager` does) and estimated damage per round. Also lists non-spawn triggered effects. Each group carries `placements` (the raw waves) for the Spawn button. |
| `placeMissionSpawns.ts` | Drops those placements onto the preview engine (`initialGameSpawn`, so they draw without a tick). Health scaling matches `LevelEventManager`. |
| `previewMapPointer.ts` | Left click: select a token, or clear it when that token is already selected, then click empty ground to move it. That open-ground click copies the map name and its own tile (`segment id col L, row L`, or the mission name and mission grid when the tile is not on a segment). Click a crystal to toggle its light (a lit crystal goes dormant, keeping `emitsLight` for the next click). Refreshes perception and the instant light grid (the engine is not ticked). |
| `missionOverlayShapes.ts` | World-space shapes for the map overlays (trigger zones, objective areas, enemy spawn areas, other triggered effects, and Husk patrol paths read from each Husk's sentry waypoints), each on a toggleable layer. The layer list is the right-hand sidebar. |
| `missionChapterGroups.ts` | Groups missions by storyline chapter for the mission list: a chapter owns its `missionIds` plus the fixed missions of quests its quest banks accept. Player chapters first, then admin-only chapters, then "Not in a chapter". Each entry is tagged `boss` (`missionType: 'boss'`), `sideQuest` (side mission, or from a bank drawn as a side quest) or `main`; the list draws a red / purple left border for the first two. |
| `missionStoryOverview.ts` | The "Story & choices" view (sidebar button above Layers): pre-mission steps, every mid-battle line with its trigger (in-battle stories, level-event `emittedMessage`, objective `npcChat`, trigger `message` actions), post-mission steps, each choice's options with what they grant, and the storyline edges out of the mission. Consecutive boxes by one speaker are marked as a split line via `storylines/storyDialogueBoxes.ts` (the story UI shows one phrase per box and never paginates). A new phrase type, choice action or message source needs a case here. |
| `missionOverview.test.ts` | Unit tests for the summary, overlay shapes, chapter grouping and damage estimate. |

Damage per round comes from `abilities/abilityDamagePerRound.ts`: each ability's `getDamage()` times casts per round (its full timing cycle, cooldown included). An enemy ability without `getDamage()` counts as unknown, so new enemy abilities should implement it.

A new level-event or trigger type should get a case in `missionSpawnSummary.ts` (and `missionOverlayShapes.ts` if it has an area) so the overview keeps showing everything a mission does.
