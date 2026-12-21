/**
 * Campsite (shown to players as a "Rest Spot") — special story node. Skips battle, recovers Hunger, and offers up to six random free
 * core research picks. Weapon and stat research is not offered here.
 *
 * A rest-only campsite (`researchSlots: []`) skips the research choice and only recovers Hunger
 * (`options.hungerRecovery`). Slots can come from one tree instead of the core picks
 * (`randomTreeResearchSlots`), e.g. the chapter 3 training campsite's Training upgrades.
 */

import { BaseMissionDef } from '../../BaseMissionDef';
import { NINJUTSU_DISABLED } from '../../../game/ninjutsu/ninjutsuConfig';
import {
    WOD_CH2_MAP_X_COL1,
    WOD_CH2_MAP_X_COL2,
    WOD_CH2_MAP_X_COL3,
    WOD_CH2_MAP_Y_ROW0,
    WOD_CH2_MAP_Y_ROW1,
} from '../chapter2Map';
import { castleMapPosition, WOD_CH3_TILE_PX } from '../chapter3Map';
import { SEGMENT_59_47_ARCHERY_GREEN } from '../MapSegments/castle/59_47_archery_green';
import { castlePoi, castlePoiMapPosition } from '../missions/castle/castleMission';
import { TerrainGrid, CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';
import {
    CAMPSITE_CHOICE_ID,
    CAMPSITE_CORE_PICKS,
    CAMPSITE_HUNGER_RECOVERY,
    CAMPSITE_INTRO_TEXT,
    CAMPSITE_RESEARCH_OPTION_COUNT,
    CAMPSITE_RESEARCH_SLOTS,
    REST_SPOT_BACKGROUND,
    chapter2Scripts,
} from '../../../../../storylines/worldOfDarkness/chapter2.script';
import {
    restCampsiteDescription,
    trainingCampsiteDescription,
} from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { CORE_UPGRADE_TRAINING_TIER, TRAINING_TREE_ID } from '../../../../../researchTrees/trees/training';
import type { ResearchTag } from '../../../../../researchTrees/types';
import type { PostMissionStoryDef, ResearchRewardSlot } from '../../storyTypes';
import { MISSION_MAP_DISABLED } from '../../types';

export {
    CAMPSITE_CHOICE_ID,
    CAMPSITE_CORE_PICKS,
    CAMPSITE_HUNGER_RECOVERY,
    CAMPSITE_INTRO_TEXT,
    CAMPSITE_RESEARCH_OPTION_COUNT,
    CAMPSITE_RESEARCH_SLOTS,
};

/** Campsite between Crystal Corruption and Swarmling Source. */
export const CAMPSITE_CH2_FIRST_MISSION_ID = 'campsite_ch2_first';
/** Campsite between Swarmling Source and South Gate Swarm. */
export const CAMPSITE_MISSION_ID = 'campsite';
/** Campsite between South Gate Swarm and Displacer. */
export const CAMPSITE_2_MISSION_ID = 'campsite_2';
/** Chapter 3 campsite on the 61_47 crossroads, after The Crossroads. */
export const CAMPSITE_CH3_CROSSROADS_MISSION_ID = 'campsite_ch3_crossroads';
/**
 * Chapter 3 training campsite by the 59_47 campfires, after The Kennels. The id keeps its
 * old `_a` suffix (there used to be two) so saved results still match.
 */
export const CAMPSITE_CH3_TRAINING_MISSION_ID = 'campsite_ch3_training_a';
/** Chapter 3 campsite on the north wall, after either winding wall walk (east or west). */
export const CAMPSITE_CH3_WALLS_MISSION_ID = 'campsite_ch3_walls';
/** Chapter 3 campsites grant rank 11 or 12 research: new first abilities or upgrades to them. */
export const CAMPSITE_CH3_RESEARCH_MIN_TIER = 11;
export const CAMPSITE_CH3_RESEARCH_MAX_TIER = 12;

const CAMPSITE_SCRIPT = chapter2Scripts.campsite;

/** Chapter 3 rest spots also offer `restSpot` research (e.g. Bright Reserves), which Core Upgrades never do. */
const CH3_REST_SPOT_ALLOW_TAGS: ResearchTag[] = ['restSpot'];

function campsiteResearchSlots(minTier: number, maxTier: number, allowTags?: ResearchTag[]): ResearchRewardSlot[] {
    return Array.from({ length: CAMPSITE_CORE_PICKS }, () => ({
        tag: 'core' as const,
        random: true,
        omitWhenUnavailable: true,
        minTier,
        maxTier,
        ...(allowTags ? { allowTags } : {}),
    }));
}

/**
 * `offers` random slots from one research tree, ranks `minTier`–`maxTier`; a slot with nothing left is dropped.
 * `allowTags` lets them offer opt-in tagged nodes (see `OPT_IN_RESEARCH_TAGS`).
 */
export function randomTreeResearchSlots(
    treeId: string,
    offers: number,
    minTier: number,
    maxTier: number,
    allowTags?: ResearchTag[],
): ResearchRewardSlot[] {
    return Array.from({ length: offers }, () => ({
        treeId,
        random: true,
        omitWhenUnavailable: true,
        minTier,
        maxTier,
        ...(allowTags ? { allowTags } : {}),
    }));
}

function createTerrain(): TerrainGrid {
    return TerrainGrid.createTerrainFromArray(1, 1, CELL_SIZE, [[TerrainType.Grass]], TerrainType.Grass);
}

/**
 * Order matters: recovery is applied before the research pick, in story order. With no research
 * slots the choice is left out and the campsite only recovers Hunger.
 */
function buildPostMissionStory(researchRewardSlots: ResearchRewardSlot[], hungerRecovery: number): PostMissionStoryDef {
    const researchChoice: PostMissionStoryDef['phrases'] = researchRewardSlots.length
        ? [
              {
                  type: 'choice',
                  choiceId: CAMPSITE_CHOICE_ID,
                  ...REST_SPOT_BACKGROUND,
                  options: [],
                  researchRewardSlots,
              },
          ]
        : [];
    return {
        phrases: [
            {
                type: 'dialogue',
                speakerId: '1',
                text: CAMPSITE_INTRO_TEXT,
                portraitSide: 'left',
                ...REST_SPOT_BACKGROUND,
            },
            { type: 'recover_hunger_auto', amount: hungerRecovery },
            ...researchChoice,
        ],
    };
}

export class CampsiteMission extends BaseMissionDef {
    missionId: string;
    mapPosition: { x: number; y: number };

    postMissionStory: PostMissionStoryDef;

    /**
     * Each campsite needs its own `missionId` so their results never collide. `researchSlots`
     * sets which ranks it grants (default: the chapter 2 rank 11 slots; `[]` for a rest-only campsite).
     * `options.hungerRecovery` is the Hunger recovered (default `CAMPSITE_HUNGER_RECOVERY`).
     * `options.description` replaces the default copy (needed when the slots are not the core picks).
     * `options.disabled` hides an unfinished campsite from non-admins on the Mission Map.
     */
    constructor(
        missionId: string,
        mapPosition: { x: number; y: number },
        researchSlots: ResearchRewardSlot[] = CAMPSITE_RESEARCH_SLOTS,
        options: { disabled?: boolean; hungerRecovery?: number; description?: string } = {},
    ) {
        super();
        const hungerRecovery = options.hungerRecovery ?? CAMPSITE_HUNGER_RECOVERY;
        this.missionId = missionId;
        this.mapPosition = mapPosition;
        this.postMissionStory = buildPostMissionStory(researchSlots, hungerRecovery);
        this.description =
            options.description ?? (researchSlots.length ? CAMPSITE_SCRIPT.description : restCampsiteDescription(hungerRecovery));
        this.disabled = options.disabled;
    }

    missionType = 'campsite' as const;
    description: string;
    campaignId = 'world_of_darkness';
    name = CAMPSITE_SCRIPT.name;
    worldWidth = CELL_SIZE;
    worldHeight = CELL_SIZE;
    enemies = [];
    createTerrain = createTerrain;
    skipBattle = true;
    /** A campsite is only an upgrade screen: there is no loadout to prepare. */
    skipPrepareScreen = true;
    /** A later victory replaces the research pick listed on this campsite's previous result. */
    replacesResearchRewardOnReplay = true;
    lightLevelEnabled = false;
    ninjutsuPools = { shadow: NINJUTSU_DISABLED };
}

/** Chapter 2 row 0 col 1, between Crystal Corruption and Swarmling Source. */
export const CAMPSITE_CH2_FIRST = new CampsiteMission(CAMPSITE_CH2_FIRST_MISSION_ID, {
    x: WOD_CH2_MAP_X_COL1,
    y: WOD_CH2_MAP_Y_ROW0,
});

/** Chapter 2 row 0 col 3, between Swarmling Source and the row wrap. */
export const CAMPSITE = new CampsiteMission(CAMPSITE_MISSION_ID, {
    x: WOD_CH2_MAP_X_COL3,
    y: WOD_CH2_MAP_Y_ROW0,
});

/** Chapter 2 row 1 col 2, between South Gate Swarm and Displacer. */
export const CAMPSITE_2 = new CampsiteMission(CAMPSITE_2_MISSION_ID, {
    x: WOD_CH2_MAP_X_COL2,
    y: WOD_CH2_MAP_Y_ROW1,
});

/**
 * Above the 61_47 crossroads, after The Crossroads: up and to the right of its node, on the
 * bisector of the wedge between the edges up to the great hall (straight north) and the chapel
 * wing (north-east), far enough out that the node clears both lines.
 */
export const CAMPSITE_CH3_CROSSROADS = new CampsiteMission(
    CAMPSITE_CH3_CROSSROADS_MISSION_ID,
    castleMapPosition(61.42, 46.5),
    campsiteResearchSlots(CAMPSITE_CH3_RESEARCH_MIN_TIER, CAMPSITE_CH3_RESEARCH_MAX_TIER, CH3_REST_SPOT_ALLOW_TAGS),
    { disabled: MISSION_MAP_DISABLED },
);

/** Hunger (food) the training campsite recovers, the same as every rest spot. */
export const CAMPSITE_CH3_TRAINING_HUNGER_RECOVERY = CAMPSITE_HUNGER_RECOVERY;
/** Training upgrades (Training tree, Core Upgrade rank) offered at the training campsite; the player picks one. */
export const CAMPSITE_CH3_TRAINING_UPGRADE_OFFERS = 6;
/** How far north of the campfires (tiles) the training campsite's node sits, to clear the kennels' node. */
const CAMPSITE_CH3_TRAINING_NORTH_SHIFT_TILES = 0.25;

/** Between the archery green's two campfire POIs (59_47), nudged north; after The Kennels. Hunger and one Training upgrade. */
const TRAINING_WEST_FIRE = castlePoiMapPosition(castlePoi(SEGMENT_59_47_ARCHERY_GREEN, '59_47_campfire_west'));
const TRAINING_EAST_FIRE = castlePoiMapPosition(castlePoi(SEGMENT_59_47_ARCHERY_GREEN, '59_47_campfire_east'));

export const CAMPSITE_CH3_TRAINING = new CampsiteMission(
    CAMPSITE_CH3_TRAINING_MISSION_ID,
    {
        x: (TRAINING_WEST_FIRE.x + TRAINING_EAST_FIRE.x) / 2,
        y: (TRAINING_WEST_FIRE.y + TRAINING_EAST_FIRE.y) / 2 - CAMPSITE_CH3_TRAINING_NORTH_SHIFT_TILES * WOD_CH3_TILE_PX,
    },
    randomTreeResearchSlots(
        TRAINING_TREE_ID,
        CAMPSITE_CH3_TRAINING_UPGRADE_OFFERS,
        CORE_UPGRADE_TRAINING_TIER,
        CORE_UPGRADE_TRAINING_TIER,
        CH3_REST_SPOT_ALLOW_TAGS,
    ),
    {
        hungerRecovery: CAMPSITE_CH3_TRAINING_HUNGER_RECOVERY,
        description: trainingCampsiteDescription(CAMPSITE_CH3_TRAINING_HUNGER_RECOVERY),
    },
);

/**
 * On the north wall, above the throne room: either wall walk (east or west) unlocks it. Both lines
 * to it run up and inward from the wall walks, so keep the tower and royal-chamber nodes below them.
 */
export const CAMPSITE_CH3_WALLS = new CampsiteMission(
    CAMPSITE_CH3_WALLS_MISSION_ID,
    castleMapPosition(61, 43),
    campsiteResearchSlots(CAMPSITE_CH3_RESEARCH_MIN_TIER, CAMPSITE_CH3_RESEARCH_MAX_TIER, CH3_REST_SPOT_ALLOW_TAGS),
    { disabled: MISSION_MAP_DISABLED },
);
