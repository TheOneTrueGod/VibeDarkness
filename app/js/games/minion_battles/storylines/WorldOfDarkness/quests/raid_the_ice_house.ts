/**
 * Raid the Ice House - optional chapter 3 side quest (castle Side Quest box). Searches the ice
 * house's cold stores (the Forage the Garden finale mission). Not needed to progress; it restores
 * Hunger on completion, on top of the mission's own Hunger recovery and eat-or-pack pick.
 */

import type { QuestDef } from '../../questTypes';
import { STORY_BACKGROUNDS } from '../../../assets/story';
import { LOCATION_CASTLE_TAG, RAID_THE_ICE_HOUSE_COMPLETION_FOOD } from '../questMissions/questMissionConstants';
import { QUEST_CASTLE_ICE_HOUSE_MISSION_ID } from '../questMissions/quest_castle_ice_house';

export const RAID_THE_ICE_HOUSE_QUEST_ID = 'raid_the_ice_house';

export const RAID_THE_ICE_HOUSE: QuestDef = {
    id: RAID_THE_ICE_HOUSE_QUEST_ID,
    // TODO(story): placeholder title and description.
    title: 'Raid the Ice House',
    description: 'The castle kept its food cold. Go and take it.',
    campaignId: 'world_of_darkness',
    prepBackgroundImage: STORY_BACKGROUNDS.campfire,
    tags: [LOCATION_CASTLE_TAG],
    slots: [{ kind: 'fixed', missionId: QUEST_CASTLE_ICE_HOUSE_MISSION_ID }],
    completionRewards: {
        resourceDelta: { hunger: RAID_THE_ICE_HOUSE_COMPLETION_FOOD },
    },
};
