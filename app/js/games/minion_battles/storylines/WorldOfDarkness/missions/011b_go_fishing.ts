/**
 * Go Fishing — optional chapter 3 side mission on the pond in the road bend (61_50), east of East of the
 * Cave, which unlocks it. No battle: after one line of story each player plays the Fishing minigame
 * (`minigames/fishing/`) and recovers Hunger per fish caught: `GO_FISHING_LARGE_FISH_HUNGER` for a large one,
 * `GO_FISHING_SMALL_FISH_HUNGER` for a small one.
 */

import { BaseMissionDef } from '../../BaseMissionDef';
import { NINJUTSU_DISABLED } from '../../../game/ninjutsu/ninjutsuConfig';
import { TerrainGrid, CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';
import type { FishingMinigameDef } from '../../../minigames/minigameTypes';
import { FISHING_REACH } from '../../../minigames/fishing/fishingReach';
import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { castleCellMapPosition } from '../chapter3Map';
import { ROAD_BEND_GRID_COL, ROAD_BEND_GRID_ROW } from '../MapSegments/61_50_road_bend';

export const GO_FISHING_MISSION_ID = 'go_fishing';

/** Hunger recovered per large fish caught. */
export const GO_FISHING_LARGE_FISH_HUNGER = 4;
/** Hunger recovered per small fish caught. */
export const GO_FISHING_SMALL_FISH_HUNGER = 2;

export const GO_FISHING_MINIGAME: FishingMinigameDef = {
    kind: 'fishing',
    gridSize: 8,
    // Half large, half small. A fish's points are its Hunger (1 Hunger per point).
    fish: [
        { size: 'large', count: 3, points: GO_FISHING_LARGE_FISH_HUNGER },
        { size: 'small', count: 3, points: GO_FISHING_SMALL_FISH_HUNGER },
    ],
    hooks: 3,
    // Each hook catches a 1x3 vertical line: the tile clicked and the tiles above and below it.
    hookReach: FISHING_REACH.verticalLine3,
    rewardPerPoint: { hunger: 1 },
    // Picked for a board where all 6 fish can be caught, but only with the right hooks.
    seedSalt: '4',
};

/** In the road-bend pond (segment-local cols 8-14, rows 14-19), one cell east of centre to clear East of the Cave's node. */
const POND_LOCAL_COL = 12;
const POND_LOCAL_ROW = 16.5;

const SCRIPT = chapter3Scripts.go_fishing;

function createTerrain(): TerrainGrid {
    return TerrainGrid.createTerrainFromArray(1, 1, CELL_SIZE, [[TerrainType.Grass]], TerrainType.Grass);
}

export class GoFishingMission extends BaseMissionDef {
    missionId = GO_FISHING_MISSION_ID;
    missionType = 'story' as const;
    campaignId = 'world_of_darkness';
    name = SCRIPT.name;
    description = SCRIPT.description;
    preMissionStory = SCRIPT.preMissionStory;
    minigame = GO_FISHING_MINIGAME;
    mapPosition = castleCellMapPosition(ROAD_BEND_GRID_COL, ROAD_BEND_GRID_ROW, POND_LOCAL_COL, POND_LOCAL_ROW);
    isSideMission = true;
    // Side-quest purple with a "?": an optional stop, not a battle.
    mapNodeKind = 'optionalActivity' as const;
    skipPrepareScreen = true;
    worldWidth = CELL_SIZE;
    worldHeight = CELL_SIZE;
    enemies = [];
    createTerrain = createTerrain;
    lightLevelEnabled = false;
    ninjutsuPools = { shadow: NINJUTSU_DISABLED };
    /** No battle, so no Darkness Upgrades to pick. */
    maximumDarknessUpgrades = 0;
}

export const GO_FISHING = new GoFishingMission();
