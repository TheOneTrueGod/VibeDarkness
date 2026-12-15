/**
 * Forage the Plains - optional chapter 2 side quest. A quick, fightless forage for berries.
 * Not needed to progress; it only restores Hunger on completion.
 */

import type { QuestDef } from '../../questTypes';
import { STORY_BACKGROUNDS } from '../../../assets/story';
import { FOUND_BERRIES_MISSION_ID } from '../questMissions/found_berries';
import { FORAGE_THE_PLAINS_COMPLETION_FOOD, LOCATION_PLAINS_TAG } from '../questMissions/questMissionConstants';

export const FORAGE_THE_PLAINS_QUEST_ID = 'forage_the_plains';

export const FORAGE_THE_PLAINS: QuestDef = {
    id: FORAGE_THE_PLAINS_QUEST_ID,
    title: 'Forage the Plains',
    description: 'Look for berries and roots in the grass.',
    campaignId: 'world_of_darkness',
    prepBackgroundImage: STORY_BACKGROUNDS.campfire,
    tags: [LOCATION_PLAINS_TAG, 'post_core_awakening'],
    slots: [{ kind: 'fixed', missionId: FOUND_BERRIES_MISSION_ID }],
    completionRewards: {
        resourceDelta: { hunger: FORAGE_THE_PLAINS_COMPLETION_FOOD },
    },
};
