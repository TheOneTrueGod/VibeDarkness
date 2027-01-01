import type { StorylineDef } from '../types';
import type { QuestSlotBank } from '../questTypes';
import {
    WOD_CH1_MAP_X_COL0,
    WOD_CH1_MAP_Y_ROW1,
} from './chapter1Map';
import {
    WOD_CH2_MAP_X_COL0,
    WOD_CH2_MAP_X_COL2,
    WOD_CH2_MAP_X_COL3,
    WOD_CH2_MAP_Y_ROW0,
    WOD_CH2_MAP_Y_ROW1,
    WOD_CH2_SIDE_QUEST_REGION,
} from './chapter2Map';
import { WOD_CH0_MAP_X_COL2, WOD_CH0_MAP_X_COL3, WOD_CH0_MAP_Y_ROW0, WOD_CH0_MAP_Y_ROW1 } from './chapter0Map';
import {
    CAMPSITE_CH2_FIRST_MISSION_ID,
    CAMPSITE_MISSION_ID,
    CAMPSITE_2_MISSION_ID,
    CAMPSITE_CH3_TRAINING_MISSION_ID,
    CAMPSITE_CH3_WALLS_MISSION_ID,
} from './questMissions/campsite';
import {
    CORE_UPGRADE_CH3_GARDEN_MISSION_ID,
    CORE_UPGRADE_CH3_MISSION_ID,
    CORE_UPGRADE_CH3_TOWER_MISSION_ID,
} from './questMissions/coreUpgrade';
import {
    WOD_CH3_MAP_BACKGROUND,
    WOD_CH3_MAP_SCALE,
    WOD_CH3_PICK_THE_ORCHARD_POSITION,
} from './chapter3Map';
import { chapter3MapFog } from './chapter3Fog';
import { EAST_OF_THE_CAVE_MISSION_ID } from './missions/011_east_of_the_cave';
import { GO_FISHING_MISSION_ID } from './missions/011b_go_fishing';
import { THE_CASTLE_COURTYARD_MISSION_ID } from './missions/012_the_castle_courtyard';
import { CASTLE_CROSSROADS_MISSION_ID } from './missions/014_castle_crossroads';
import { GREAT_HALL_MISSION_ID } from './missions/015_great_hall';
import { THE_KINGS_COURT_MISSION_ID } from './missions/016_the_kings_court';
import { THE_LAST_LIGHT_MISSION_ID } from './missions/030_the_last_light';
import { TRAINING_GROUNDS_MISSION_ID } from './missions/017_training_grounds';
import { KENNELS_AND_RANGE_MISSION_ID } from './missions/018_kennels_and_range';
import { OVERGROWN_GARDEN_MISSION_ID } from './missions/019_overgrown_garden';
import { GARDEN_HEART_MISSION_ID } from './missions/020_garden_heart';
import { CHAPEL_WING_MISSION_ID } from './missions/021_chapel_wing';
import { EAST_WALL_WALK_MISSION_ID } from './missions/022_east_wall_walk';
import { WIZARDS_TOWER_MISSION_ID } from './missions/023_wizards_tower';
import { WIZARDS_TOWER_WEST_MISSION_ID } from './missions/029_wizards_tower_west';
import { COURT_MAGICIAN_TOWER_MISSION_ID } from './missions/024_court_magician_tower';
import { BARRACKS_WING_MISSION_ID } from './missions/025_barracks_wing';
import { WEST_WALL_WALK_MISSION_ID } from './missions/026_west_wall_walk';
import { ROYAL_CHAMBERS_MISSION_ID } from './missions/027_royal_chambers';
import { ROYAL_BEDCHAMBER_MISSION_ID } from './missions/028_royal_bedchamber';
import {
    SWARMLING_SOURCE,
    SWARMLING_SOURCE_QUEST_ID,
} from './quests/swarmling_source';
import {
    SCAVENGE_THE_PLAINS,
    SCAVENGE_THE_PLAINS_QUEST_ID,
} from './quests/scavenge_the_plains';
import {
    INVESTIGATE_THE_WILDLIFE,
    INVESTIGATE_THE_WILDLIFE_QUEST_ID,
} from './quests/investigate_the_wildlife';
import {
    SOUTH_GATE_SWARM_QUEST,
    SOUTH_GATE_SWARM_QUEST_ID,
} from './quests/south_gate_swarm';
import {
    CRYSTAL_CORRUPTION_QUEST,
    CRYSTAL_CORRUPTION_QUEST_ID,
} from './quests/crystal_corruption';
import { FORAGE_THE_GARDEN, FORAGE_THE_GARDEN_QUEST_ID } from './quests/forage_the_garden';
import { PICK_THE_ORCHARD, PICK_THE_ORCHARD_QUEST_ID } from './quests/pick_the_orchard';
import { RAID_THE_ICE_HOUSE, RAID_THE_ICE_HOUSE_QUEST_ID } from './quests/raid_the_ice_house';

/** Dedicated map node for Swarmling Source. */
export const WOD_SWARMLING_SOURCE_BANK_ID = 'wod_swarmling_source';

/** Dedicated map node for Scavenge the Plains. */
export const WOD_SCAVENGE_THE_PLAINS_BANK_ID = 'wod_scavenge_the_plains';

/** Dedicated map node for Investigate the Wildlife. */
export const WOD_INVESTIGATE_THE_WILDLIFE_BANK_ID = 'wod_investigate_the_wildlife';

/** Dedicated map node for South Gate Swarm. */
export const WOD_SOUTH_GATE_SWARM_BANK_ID = 'wod_south_gate_swarm';

/** Dedicated map node for Crystal Corruption. */
export const WOD_CRYSTAL_CORRUPTION_BANK_ID = 'wod_crystal_corruption';

/** Dedicated node for Forage the Garden (admin-only Chapter 0). */
export const WOD_FORAGE_THE_GARDEN_BANK_ID = 'wod_forage_the_garden';

/** Dedicated map nodes for the optional food side quests (the orchard after the garden; the ice house in Chapter 0). */
export const WOD_PICK_THE_ORCHARD_BANK_ID = 'wod_pick_the_orchard';
export const WOD_RAID_THE_ICE_HOUSE_BANK_ID = 'wod_raid_the_ice_house';

/** A dedicated quest node is complete after one clear of its pinned quest. */
export const WOD_DEDICATED_QUEST_REQUIRED_CLEARS = 1;

/** Core Awakening map position (chapter 1, bottom-left of the snake). */
export const CORE_AWAKENING_MAP_X = WOD_CH1_MAP_X_COL0;
export const CORE_AWAKENING_MAP_Y = WOD_CH1_MAP_Y_ROW1;
/** Legacy export; the chapter 2 quest nodes start on row 0. */
export const POST_CORE_QUEST_BANK_MAP_Y = WOD_CH2_MAP_Y_ROW0;

/** Chapter 2 questline node after the first campsite; clearing it opens the next campsite. */
export const WOD_SWARMLING_SOURCE_BANK: QuestSlotBank = {
    id: WOD_SWARMLING_SOURCE_BANK_ID,
    title: SWARMLING_SOURCE.title,
    unlockAfterMissionId: CAMPSITE_CH2_FIRST_MISSION_ID,
    requiredClears: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    filters: {},
    displaySlotCount: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    mapPosition: { x: WOD_CH2_MAP_X_COL2, y: WOD_CH2_MAP_Y_ROW0 },
    isSideQuest: true,
    questDefId: SWARMLING_SOURCE_QUEST_ID,
};

/** Map node that starts Scavenge the Plains (full quest run). Parked in the admin-only Chapter 0. */
export const WOD_SCAVENGE_THE_PLAINS_BANK: QuestSlotBank = {
    id: WOD_SCAVENGE_THE_PLAINS_BANK_ID,
    title: SCAVENGE_THE_PLAINS.title,
    unlockAfterMissionId: 'core_awakening',
    requiredClears: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    filters: {},
    displaySlotCount: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    mapPosition: { x: WOD_CH0_MAP_X_COL2, y: WOD_CH0_MAP_Y_ROW1 },
    isSideQuest: true,
    questDefId: SCAVENGE_THE_PLAINS_QUEST_ID,
};

/** Map node that starts Investigate the Wildlife (full quest run). Inside chapter 2's Side Quest box, left of Displacer. */
export const WOD_INVESTIGATE_THE_WILDLIFE_BANK: QuestSlotBank = {
    id: WOD_INVESTIGATE_THE_WILDLIFE_BANK_ID,
    title: INVESTIGATE_THE_WILDLIFE.title,
    unlockAfterMissionId: 'core_awakening',
    requiredClears: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    filters: {},
    displaySlotCount: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    mapPosition: { x: WOD_CH2_MAP_X_COL0, y: WOD_CH2_MAP_Y_ROW1 },
    isSideQuest: true,
    questDefId: INVESTIGATE_THE_WILDLIFE_QUEST_ID,
};

/** Chapter 2 questline node after the second campsite; clearing it opens the campsite before Displacer. */
export const WOD_SOUTH_GATE_SWARM_BANK: QuestSlotBank = {
    id: WOD_SOUTH_GATE_SWARM_BANK_ID,
    title: SOUTH_GATE_SWARM_QUEST.title,
    unlockAfterMissionId: CAMPSITE_MISSION_ID,
    requiredClears: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    filters: {},
    displaySlotCount: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    mapPosition: { x: WOD_CH2_MAP_X_COL3, y: WOD_CH2_MAP_Y_ROW1 },
    isSideQuest: true,
    questDefId: SOUTH_GATE_SWARM_QUEST_ID,
};

/** Map node that starts Crystal Corruption. First node of the chapter 2 questline. */
export const WOD_CRYSTAL_CORRUPTION_BANK: QuestSlotBank = {
    id: WOD_CRYSTAL_CORRUPTION_BANK_ID,
    title: CRYSTAL_CORRUPTION_QUEST.title,
    unlockAfterMissionId: 'core_awakening',
    requiredClears: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    filters: {},
    displaySlotCount: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    mapPosition: { x: WOD_CH2_MAP_X_COL0, y: WOD_CH2_MAP_Y_ROW0 },
    isSideQuest: true,
    questDefId: CRYSTAL_CORRUPTION_QUEST_ID,
};

/** Map node that starts Forage the Garden. Parked in the admin-only Chapter 0, open with no requirement. */
export const WOD_FORAGE_THE_GARDEN_BANK: QuestSlotBank = {
    id: WOD_FORAGE_THE_GARDEN_BANK_ID,
    title: FORAGE_THE_GARDEN.title,
    requiredClears: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    filters: {},
    displaySlotCount: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    mapPosition: { x: WOD_CH0_MAP_X_COL3, y: WOD_CH0_MAP_Y_ROW0 },
    isSideQuest: true,
    questDefId: FORAGE_THE_GARDEN_QUEST_ID,
};

/** Optional food side quest on the orchard, right of The Overgrown Garden, which opens it. Never gates the main path. */
export const WOD_PICK_THE_ORCHARD_BANK: QuestSlotBank = {
    id: WOD_PICK_THE_ORCHARD_BANK_ID,
    title: PICK_THE_ORCHARD.title,
    unlockAfterMissionId: OVERGROWN_GARDEN_MISSION_ID,
    requiredClears: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    filters: {},
    displaySlotCount: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    mapPosition: WOD_CH3_PICK_THE_ORCHARD_POSITION,
    isSideQuest: true,
    // Drawn in the side-quest purple, apart from the red battle nodes around it.
    mapNodeKind: 'optionalQuest',
    questDefId: PICK_THE_ORCHARD_QUEST_ID,
};

/** Optional food side quest. Parked in the admin-only Chapter 0, open with no requirement. */
export const WOD_RAID_THE_ICE_HOUSE_BANK: QuestSlotBank = {
    id: WOD_RAID_THE_ICE_HOUSE_BANK_ID,
    title: RAID_THE_ICE_HOUSE.title,
    requiredClears: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    filters: {},
    displaySlotCount: WOD_DEDICATED_QUEST_REQUIRED_CLEARS,
    mapPosition: { x: WOD_CH0_MAP_X_COL3, y: WOD_CH0_MAP_Y_ROW1 },
    isSideQuest: true,
    // Drawn in the side-quest purple, like Pick the Orchard.
    mapNodeKind: 'optionalQuest',
    questDefId: RAID_THE_ICE_HOUSE_QUEST_ID,
};

export const WorldOfDarknessStoryline: StorylineDef = {
    id: 'world_of_darkness',
    title: 'A World of Darkness',
    startMissionId: 'dark_awakening',
    edges: [
        // Chapter 1
        { fromMissionId: 'dark_awakening', result: 'victory', toMissionId: 'towards_the_light' },
        { fromMissionId: 'towards_the_light', result: 'victory', toMissionId: 'light_empowered' },
        { fromMissionId: 'light_empowered', result: 'victory', toMissionId: 'cave_respite' },
        { fromMissionId: 'cave_respite', result: 'victory', toMissionId: 'monster' },
        { fromMissionId: 'monster', result: 'victory', toMissionId: 'core_awakening' },
        // Chapter 2 questline: Crystal Corruption → Campsite → Swarmling Source → Campsite → South Gate Swarm → Campsite → Displacer.
        // Investigate the Wildlife is a side quest; Thornbinder Arena lives in the admin-only Chapter 0.
        // Campsite sits between Crystal Corruption and Swarmling Source.
        {
            fromMissionId: 'core_awakening',
            result: 'victory',
            toMissionId: CAMPSITE_CH2_FIRST_MISSION_ID,
            requiresQuestBankId: WOD_CRYSTAL_CORRUPTION_BANK_ID,
        },
        // Campsite sits between Swarmling Source and South Gate Swarm.
        {
            fromMissionId: 'core_awakening',
            result: 'victory',
            toMissionId: CAMPSITE_MISSION_ID,
            requiresQuestBankId: WOD_SWARMLING_SOURCE_BANK_ID,
        },
        // Campsite sits between South Gate Swarm and Displacer.
        {
            fromMissionId: 'core_awakening',
            result: 'victory',
            toMissionId: CAMPSITE_2_MISSION_ID,
            requiresQuestBankId: WOD_SOUTH_GATE_SWARM_BANK_ID,
        },
        { fromMissionId: CAMPSITE_2_MISSION_ID, result: 'victory', toMissionId: 'displacer' },
        // Chapter 3
        // A Core Upgrade opens the chapter (two rank 11 Training picks).
        { fromMissionId: 'displacer', result: 'victory', toMissionId: CORE_UPGRADE_CH3_MISSION_ID },
        { fromMissionId: CORE_UPGRADE_CH3_MISSION_ID, result: 'victory', toMissionId: EAST_OF_THE_CAVE_MISSION_ID },
        { fromMissionId: EAST_OF_THE_CAVE_MISSION_ID, result: 'victory', toMissionId: THE_CASTLE_COURTYARD_MISSION_ID },
        // Optional: Go Fishing (a minigame on the road-bend pond). Listed after the courtyard edge, so Continue
        // after East of the Cave goes on to the courtyard.
        { fromMissionId: EAST_OF_THE_CAVE_MISSION_ID, result: 'victory', toMissionId: GO_FISHING_MISSION_ID, isSideMission: true },
        // Optional training branch: the courtyard -> Kennels and Range, which forks to The Training
        // Grounds (where Combos unlock) and a campsite on the archery green's campfires.
        // Listed first, so Continue after the courtyard goes to Kennels and Range.
        { fromMissionId: THE_CASTLE_COURTYARD_MISSION_ID, result: 'victory', toMissionId: KENNELS_AND_RANGE_MISSION_ID },
        // Castle main path: crossroads -> great hall -> the king, in two parts (no gate on it yet).
        { fromMissionId: THE_CASTLE_COURTYARD_MISSION_ID, result: 'victory', toMissionId: CASTLE_CROSSROADS_MISSION_ID },
        { fromMissionId: CASTLE_CROSSROADS_MISSION_ID, result: 'victory', toMissionId: GREAT_HALL_MISSION_ID },
        { fromMissionId: GREAT_HALL_MISSION_ID, result: 'victory', toMissionId: THE_KINGS_COURT_MISSION_ID },
        { fromMissionId: THE_KINGS_COURT_MISSION_ID, result: 'victory', toMissionId: THE_LAST_LIGHT_MISSION_ID },
        // Training Grounds first, so Continue after the kennels goes on into the training ring.
        { fromMissionId: KENNELS_AND_RANGE_MISSION_ID, result: 'victory', toMissionId: TRAINING_GROUNDS_MISSION_ID },
        { fromMissionId: KENNELS_AND_RANGE_MISSION_ID, result: 'victory', toMissionId: CAMPSITE_CH3_TRAINING_MISSION_ID },
        // Garden branch through the courtyard's east door, to a placeholder boss. Listed after the
        // kennels edge, so Continue after the courtyard goes to Kennels and Range.
        { fromMissionId: THE_CASTLE_COURTYARD_MISSION_ID, result: 'victory', toMissionId: OVERGROWN_GARDEN_MISSION_ID },
        { fromMissionId: OVERGROWN_GARDEN_MISSION_ID, result: 'victory', toMissionId: GARDEN_HEART_MISSION_ID },
        { fromMissionId: GARDEN_HEART_MISSION_ID, result: 'victory', toMissionId: CORE_UPGRADE_CH3_GARDEN_MISSION_ID },
        // Wizard tower branch east from the crossroads: the chapel opens the tower's east half and the east
        // wall walk, the east half opens the west one (The Study), and the magician needs both halves won.
        // Listed after the great hall edge, so Continue after the crossroads goes to the great hall.
        { fromMissionId: CASTLE_CROSSROADS_MISSION_ID, result: 'victory', toMissionId: CHAPEL_WING_MISSION_ID },
        // Tower first, so Continue after the chapel goes into the tower.
        { fromMissionId: CHAPEL_WING_MISSION_ID, result: 'victory', toMissionId: WIZARDS_TOWER_MISSION_ID },
        { fromMissionId: CHAPEL_WING_MISSION_ID, result: 'victory', toMissionId: EAST_WALL_WALK_MISSION_ID },
        // The west half first, so Continue after the east half goes into it.
        { fromMissionId: WIZARDS_TOWER_MISSION_ID, result: 'victory', toMissionId: WIZARDS_TOWER_WEST_MISSION_ID },
        { fromMissionId: WIZARDS_TOWER_MISSION_ID, result: 'victory', toMissionId: COURT_MAGICIAN_TOWER_MISSION_ID, requiresAll: true },
        { fromMissionId: WIZARDS_TOWER_WEST_MISSION_ID, result: 'victory', toMissionId: COURT_MAGICIAN_TOWER_MISSION_ID, requiresAll: true },
        { fromMissionId: COURT_MAGICIAN_TOWER_MISSION_ID, result: 'victory', toMissionId: CORE_UPGRADE_CH3_TOWER_MISSION_ID },
        // Royal chambers branch west from the crossroads: barracks -> west wall walk -> royal chambers
        // -> the Jailor in the yard behind them. Listed after the great hall edge, so Continue after
        // the crossroads goes to the great hall.
        { fromMissionId: CASTLE_CROSSROADS_MISSION_ID, result: 'victory', toMissionId: BARRACKS_WING_MISSION_ID },
        { fromMissionId: BARRACKS_WING_MISSION_ID, result: 'victory', toMissionId: WEST_WALL_WALK_MISSION_ID },
        { fromMissionId: WEST_WALL_WALK_MISSION_ID, result: 'victory', toMissionId: ROYAL_CHAMBERS_MISSION_ID },
        { fromMissionId: ROYAL_CHAMBERS_MISSION_ID, result: 'victory', toMissionId: ROYAL_BEDCHAMBER_MISSION_ID },
        // The west wall walk unlocks the walls campsite. Listed after the royal chambers edge,
        // so Continue after the wall walk goes into the royal chambers.
        { fromMissionId: WEST_WALL_WALK_MISSION_ID, result: 'victory', toMissionId: CAMPSITE_CH3_WALLS_MISSION_ID },
    ],
    questSlotBanks: [
        WOD_CRYSTAL_CORRUPTION_BANK,
        WOD_SCAVENGE_THE_PLAINS_BANK,
        WOD_INVESTIGATE_THE_WILDLIFE_BANK,
        WOD_SOUTH_GATE_SWARM_BANK,
        WOD_SWARMLING_SOURCE_BANK,
        WOD_FORAGE_THE_GARDEN_BANK,
        WOD_PICK_THE_ORCHARD_BANK,
        WOD_RAID_THE_ICE_HOUSE_BANK,
    ],
    chapters: [
        {
            id: 'wod_ch1',
            numeral: 'I',
            title: 'A Dark Awakening',
            adminSkippable: true,
            missionIds: [
                'dark_awakening', 'towards_the_light', 'light_empowered',
                'cave_respite', 'monster', 'core_awakening',
            ],
        },
        {
            id: 'wod_ch2',
            numeral: 'II',
            title: 'The Surface',
            unlockAfterMissionId: 'core_awakening',
            questBankIds: [
                WOD_CRYSTAL_CORRUPTION_BANK_ID,
                WOD_SWARMLING_SOURCE_BANK_ID,
                WOD_SOUTH_GATE_SWARM_BANK_ID,
                WOD_INVESTIGATE_THE_WILDLIFE_BANK_ID,
            ],
            missionIds: [
                CAMPSITE_CH2_FIRST_MISSION_ID, CAMPSITE_MISSION_ID, CAMPSITE_2_MISSION_ID, 'displacer',
            ],
            mapRegions: [WOD_CH2_SIDE_QUEST_REGION],
        },
        {
            // Positions and background: see chapter3Map.ts (`castleMapPosition(col, row)`).
            id: 'wod_ch3',
            numeral: 'III',
            title: 'The Lonely Castle',
            description:
                'Campsite missions in this chapter should generally grant tier 11 or 12 research (new first abilities, or upgrades to the ones chosen in chapter 2).',
            unlockAfterMissionId: 'displacer',
            questBankIds: [WOD_PICK_THE_ORCHARD_BANK_ID],
            // Story order, one path at a time: training grounds, garden, court magician, royal
            // bedchamber, then the great hall and the king.
            missionIds: [
                CORE_UPGRADE_CH3_MISSION_ID, EAST_OF_THE_CAVE_MISSION_ID, GO_FISHING_MISSION_ID, THE_CASTLE_COURTYARD_MISSION_ID,
                KENNELS_AND_RANGE_MISSION_ID, TRAINING_GROUNDS_MISSION_ID, CAMPSITE_CH3_TRAINING_MISSION_ID,
                OVERGROWN_GARDEN_MISSION_ID, GARDEN_HEART_MISSION_ID, CORE_UPGRADE_CH3_GARDEN_MISSION_ID,
                CASTLE_CROSSROADS_MISSION_ID,
                CHAPEL_WING_MISSION_ID, EAST_WALL_WALK_MISSION_ID, CAMPSITE_CH3_WALLS_MISSION_ID,
                WIZARDS_TOWER_MISSION_ID, WIZARDS_TOWER_WEST_MISSION_ID, COURT_MAGICIAN_TOWER_MISSION_ID,
                CORE_UPGRADE_CH3_TOWER_MISSION_ID,
                BARRACKS_WING_MISSION_ID, WEST_WALL_WALK_MISSION_ID, ROYAL_CHAMBERS_MISSION_ID, ROYAL_BEDCHAMBER_MISSION_ID,
                GREAT_HALL_MISSION_ID, THE_KINGS_COURT_MISSION_ID, THE_LAST_LIGHT_MISSION_ID,
            ],
            mapBackground: WOD_CH3_MAP_BACKGROUND,
            mapScale: WOD_CH3_MAP_SCALE,
            storyBackdrop: 'missionMap',
            // The castle branches, so after a win the party picks its next room on the map.
            victoryNextPicker: 'missionMap',
            mapFog: chapter3MapFog(),
        },
        {
            // Admin-only holding ground for missions not yet placed in a player chapter.
            // Positions: see chapter0Map.ts.
            id: 'wod_ch0',
            numeral: '0',
            title: 'Unused Missions',
            adminOnly: true,
            questBankIds: [WOD_SCAVENGE_THE_PLAINS_BANK_ID, WOD_FORAGE_THE_GARDEN_BANK_ID, WOD_RAID_THE_ICE_HOUSE_BANK_ID],
            missionIds: ['thornbinder_arena', 'south_gate_swarm', 'crystal_corruption', 'the_circle', 'court_magician'],
        },
    ],
};
