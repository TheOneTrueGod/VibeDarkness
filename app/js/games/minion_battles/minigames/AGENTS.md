# minigames/

Singleplayer minigames: a small challenge a mission plays in place of its battle. Set `minigame` (a `MinigameDef`) on the mission def. Example: Go Fishing (`storylines/WorldOfDarkness/missions/011b_go_fishing.ts`).

## Flow

Character select, then the pre-mission story, then the battle phase. In the battle phase `Game.tsx` renders `ui/pages/MinigamePhase.tsx` instead of `BattlePhase` (no engine, no BattleNet). Each player plays their own copy, seeded by the mission id plus the def's optional `seedSalt` (`minigameSeed`; change the salt to deal a new layout), so every player gets the same board on every attempt. Next calls `handleBattleVictory` with `minigameRewardDelta(def, score)` as `bonusResourceDelta`. That reward is added to `completionRewards.resourceDelta` and recorded like any other win. A `postMissionStory` would drop the bonus (`handleBattleVictory` hands the win to the story), so minigame missions have none for now.

## Files

| File | Owns |
|------|------|
| `minigameTypes.ts` | `MinigameDef` union (one interface per `kind`) and the shared `rewardPerPoint`. |
| `minigameRewards.ts` | `minigameMaxScore` (the most points a board can give) and `minigameRewardDelta`, which clamps the score to that max so a result can never pay more than the board holds. |
| `minigameRandom.ts` | String seed hash + mulberry32 for board layouts. |
| `minigameViewProps.ts` | Props every view takes (`def`, `seed`, `onComplete(score)`). |
| `MinigameView.tsx` | Switch from `kind` to view. |
| `fishing/` | Fishing: pure rules (`fishingBoard.ts`: seeded scatter of the def's `fish` groups, each a size (`large` / `small`, drawn as different icons) with its own points; score = points of the fish caught; `placeHook` catches the fish within the def's `hookReach`, then the rest swim one tile away), reach presets (`fishingReach.ts`: `plus`, `verticalLine3`, which Go Fishing uses) and the view (`FishingMinigame.tsx`, fixed tile size). |

## Adding a minigame

1. Add its def interface to `MinigameDef` in `minigameTypes.ts`.
2. Add its case to `minigameMaxScore` and to `MinigameView.tsx`.
3. Keep the rules pure and tested (like `fishingBoard.ts`), and keep the view in its own folder.
4. Add a Storybook entry (see the Fishing Minigame entry) to check it without a lobby.

Mission Map: an optional minigame mission uses `mapNodeKind: 'optionalActivity'` (side-quest purple, "?").
