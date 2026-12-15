/**
 * Hunt the Boar - optional chapter 2 side quest. Repeats the cave hunt for a boar's worth of food.
 * Not needed to progress; it only restores Hunger on completion.
 */

import type { QuestDef } from '../../questTypes';
import { STORY_BACKGROUNDS } from '../../../assets/story';
import { HUNT_THE_BOAR_COMPLETION_FOOD, LOCATION_PLAINS_TAG } from '../questMissions/questMissionConstants';
import { QUEST_FIND_SOME_FOOD_MISSION_ID } from '../questMissions/quest_find_some_food';

export const HUNT_THE_BOAR_QUEST_ID = 'hunt_the_boar';

export const HUNT_THE_BOAR: QuestDef = {
    id: HUNT_THE_BOAR_QUEST_ID,
    title: 'Hunt the Boar',
    description: 'Hungry? The boars by the cliff inlet are back.',
    campaignId: 'world_of_darkness',
    prepBackgroundImage: STORY_BACKGROUNDS.campfire,
    tags: [LOCATION_PLAINS_TAG, 'post_core_awakening'],
    slots: [{ kind: 'fixed', missionId: QUEST_FIND_SOME_FOOD_MISSION_ID }],
    completionRewards: {
        resourceDelta: { hunger: HUNT_THE_BOAR_COMPLETION_FOOD },
    },
};
