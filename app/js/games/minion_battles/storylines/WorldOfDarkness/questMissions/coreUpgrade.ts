/**
 * Core Upgrade — special story node, a sibling of the campsite. Skips battle and lets the player
 * pick several free Training upgrades in a row (one choice phrase per pick), each from the Training tree
 * at a set rank. Core-specific Training nodes only show up for characters with that core. Each pick
 * also offers core research (tag `core`) at the chapter 3 campsite ranks, some slots preferring the
 * highest rank left.
 */

import { BaseMissionDef } from '../../BaseMissionDef';
import { NINJUTSU_DISABLED } from '../../../game/ninjutsu/ninjutsuConfig';
import { STORY_BACKGROUNDS } from '../../../assets/story';
import { castleMapPosition } from '../chapter3Map';
import { TerrainGrid, CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';
import { CORE_UPGRADE_TRAINING_TIER, TRAINING_TREE_ID } from '../../../../../researchTrees/trees/training';
import {
    chapter3Scripts,
    CORE_UPGRADE_INTRO_TEXT,
    CORE_UPGRADE_OFFERS_PER_PICK,
    CORE_UPGRADE_PICKS,
    coreUpgradeChoiceId,
} from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { CAMPSITE_CH3_RESEARCH_MAX_TIER, CAMPSITE_CH3_RESEARCH_MIN_TIER, randomTreeResearchSlots } from './campsite';
import type { PostMissionPhrase, PostMissionStoryDef, ResearchRewardSlot } from '../../storyTypes';

export { CORE_UPGRADE_INTRO_TEXT, CORE_UPGRADE_PICKS, coreUpgradeChoiceId };

/** How a Core Upgrade offers its upgrades. */
export interface CoreUpgradeConfig {
    /** Upgrades picked one after another (default {@link CORE_UPGRADE_PICKS}). */
    picks?: number;
    /** Offers per pick, at most (default {@link CORE_UPGRADE_OFFERS_PER_PICK}). */
    offersPerPick?: number;
    /** Rank of the Training nodes offered (default {@link CORE_UPGRADE_TRAINING_TIER}). */
    tier?: number;
    /** Core research offers per pick (default {@link CORE_UPGRADE_CORE_OFFERS_PER_PICK}). */
    coreOffersPerPick?: number;
    /**
     * How many of those core offers draw only from the highest rank left
     * (default {@link CORE_UPGRADE_CORE_HIGH_RANK_OFFERS}).
     */
    coreHighRankOffers?: number;
    /** Rank range of the core offers (default the chapter 3 campsite range, 11–12). */
    coreMinTier?: number;
    coreMaxTier?: number;
}

/** Core research offers per Core Upgrade pick. */
export const CORE_UPGRADE_CORE_OFFERS_PER_PICK = 3;
/** Of those, how many prefer the highest rank (rank 12 over 11). */
export const CORE_UPGRADE_CORE_HIGH_RANK_OFFERS = 2;

/**
 * Random core-research slots: the first `highRank` prefer the highest rank among their matches, so
 * they claim the top-rank nodes before the plain slots draw from the whole range.
 */
export function coreUpgradeCoreSlots(
    offers: number,
    highRank: number,
    minTier: number,
    maxTier: number,
): ResearchRewardSlot[] {
    return Array.from({ length: offers }, (_, i) => ({
        tag: 'core' as const,
        random: true,
        omitWhenUnavailable: true,
        minTier,
        maxTier,
        ...(i < highRank ? { preferHighestTier: true } : {}),
    }));
}

/** Random Training-tree slots at one rank; a slot with nothing left is dropped. */
export function coreUpgradeTrainingSlots(offers: number, tier: number): ResearchRewardSlot[] {
    return randomTreeResearchSlots(TRAINING_TREE_ID, offers, tier, tier);
}

function createTerrain(): TerrainGrid {
    return TerrainGrid.createTerrainFromArray(1, 1, CELL_SIZE, [[TerrainType.Grass]], TerrainType.Grass);
}

function buildPostMissionStory(config: Required<CoreUpgradeConfig>): PostMissionStoryDef {
    const slots = [
        ...coreUpgradeCoreSlots(config.coreOffersPerPick, config.coreHighRankOffers, config.coreMinTier, config.coreMaxTier),
        ...coreUpgradeTrainingSlots(config.offersPerPick, config.tier),
    ];
    const picks: PostMissionPhrase[] = Array.from({ length: config.picks }, (_, i) => ({
        type: 'choice',
        choiceId: coreUpgradeChoiceId(i + 1),
        backgroundImage: STORY_BACKGROUNDS.campfire,
        options: [],
        researchRewardSlots: slots,
    }));
    return {
        phrases: [
            {
                type: 'dialogue',
                speakerId: '1',
                text: CORE_UPGRADE_INTRO_TEXT,
                portraitSide: 'left',
                backgroundImage: STORY_BACKGROUNDS.campfire,
            },
            ...picks,
        ],
    };
}

export class CoreUpgradeMission extends BaseMissionDef {
    missionId: string;
    mapPosition: { x: number; y: number };
    name: string;
    description: string;

    postMissionStory: PostMissionStoryDef;

    /**
     * Each station needs its own `missionId` so results never collide. Its name and description come
     * from the chapter 3 script under that id.
     */
    constructor(missionId: string, mapPosition: { x: number; y: number }, config: CoreUpgradeConfig = {}) {
        super();
        this.missionId = missionId;
        this.mapPosition = mapPosition;
        const script = chapter3Scripts[missionId as keyof typeof chapter3Scripts];
        this.name = script?.name ?? 'Core Upgrade';
        this.description = script?.description ?? '';
        this.postMissionStory = buildPostMissionStory({
            picks: config.picks ?? CORE_UPGRADE_PICKS,
            offersPerPick: config.offersPerPick ?? CORE_UPGRADE_OFFERS_PER_PICK,
            tier: config.tier ?? CORE_UPGRADE_TRAINING_TIER,
            coreOffersPerPick: config.coreOffersPerPick ?? CORE_UPGRADE_CORE_OFFERS_PER_PICK,
            coreHighRankOffers: config.coreHighRankOffers ?? CORE_UPGRADE_CORE_HIGH_RANK_OFFERS,
            coreMinTier: config.coreMinTier ?? CAMPSITE_CH3_RESEARCH_MIN_TIER,
            coreMaxTier: config.coreMaxTier ?? CAMPSITE_CH3_RESEARCH_MAX_TIER,
        });
    }

    missionType = 'coreUpgrade' as const;
    campaignId = 'world_of_darkness';
    worldWidth = CELL_SIZE;
    worldHeight = CELL_SIZE;
    enemies = [];
    createTerrain = createTerrain;
    skipBattle = true;
    /** Only an upgrade screen: there is no loadout to prepare. */
    skipPrepareScreen = true;
    /** A later victory replaces the research picks listed on this station's previous result. */
    replacesResearchRewardOnReplay = true;
    lightLevelEnabled = false;
    ninjutsuPools = { shadow: NINJUTSU_DISABLED };
}

/**
 * Chapter 3's first node, on the 59_50 east cave, before East of the Cave: a single pick of
 * Training upgrades plus core research.
 * Keeps the id of the campsite it replaced so old saves' results still count. (Not `campsite_3`:
 * that id was a removed chapter 2 campsite and may sit in old saves.)
 */
export const CORE_UPGRADE_CH3_MISSION_ID = 'campsite_ch3';

export const CORE_UPGRADE_CH3 = new CoreUpgradeMission(CORE_UPGRADE_CH3_MISSION_ID, castleMapPosition(59, 50), { picks: 1 });

/** After The Garden Heart: right of its node, in the queen's garden. */
export const CORE_UPGRADE_CH3_GARDEN_MISSION_ID = 'core_upgrade_ch3_garden';

export const CORE_UPGRADE_CH3_GARDEN = new CoreUpgradeMission(
    CORE_UPGRADE_CH3_GARDEN_MISSION_ID,
    castleMapPosition(63.25, 47),
    { picks: 1 },
);

/** After The Court Magician: north of its node, above the wizard's tower. */
export const CORE_UPGRADE_CH3_TOWER_MISSION_ID = 'core_upgrade_ch3_tower';

export const CORE_UPGRADE_CH3_TOWER = new CoreUpgradeMission(
    CORE_UPGRADE_CH3_TOWER_MISSION_ID,
    castleMapPosition(62.5, 43.5),
    { picks: 1 },
);

/** After The Last Name: north of its node, above the prison yard. */
export const CORE_UPGRADE_CH3_PRISON_MISSION_ID = 'core_upgrade_ch3_prison';

export const CORE_UPGRADE_CH3_PRISON = new CoreUpgradeMission(
    CORE_UPGRADE_CH3_PRISON_MISSION_ID,
    castleMapPosition(60, 43.5),
    { picks: 1 },
);
