/**
 * Investigate the Wildlife — lanternite threshold → random plains story → thorn march.
 * Dedicated chapter 2 map node; also matches Surface Quests (`location:plains`).
 */

import type { QuestDef } from '../../questTypes';
import { STORY_BACKGROUNDS } from '../../../assets/story';
import { KNOWLEDGE_FRIEND_OF_THE_FOREST } from '../../../../../accountKnowledge';
import {
    FOUND_BERRIES_LOCATION_CARD_ID,
    INVESTIGATE_THE_WILDLIFE_COMPLETION_ATTUNEMENT,
    INVESTIGATE_THE_WILDLIFE_COMPLETION_FOOD,
    INVESTIGATE_THE_WILDLIFE_COMPLETION_VIGOR,
    INVESTIGATE_THE_WILDLIFE_COMPLETION_METAL,
    LOCATION_PLAINS_TAG,
    PLAINS_RANDOM_STORY_CHALLENGE_MAX,
    PLAINS_RANDOM_STORY_CHALLENGE_MIN,
} from '../questMissions/questMissionConstants';
import { QUEST_EMBER_THRESHOLD_MISSION_ID } from '../questMissions/quest_ember_threshold';
import { QUEST_THORN_MARCH_MISSION_ID } from '../questMissions/quest_thorn_march';

export const INVESTIGATE_THE_WILDLIFE_QUEST_ID = 'investigate_the_wildlife';
export const INVESTIGATE_THE_WILDLIFE_TITLE = 'Investigate the Wildlife';
export const INVESTIGATE_THE_WILDLIFE_DESCRIPTION = 'Follow the local critters around and see what they do.';

export const INVESTIGATE_THE_WILDLIFE: QuestDef = {
    id: INVESTIGATE_THE_WILDLIFE_QUEST_ID,
    title: INVESTIGATE_THE_WILDLIFE_TITLE,
    description: INVESTIGATE_THE_WILDLIFE_DESCRIPTION,
    campaignId: 'world_of_darkness',
    prepBackgroundImage: STORY_BACKGROUNDS.campfire,
    tags: [LOCATION_PLAINS_TAG, 'post_core_awakening'],
    slots: [
        { kind: 'fixed', missionId: QUEST_EMBER_THRESHOLD_MISSION_ID },
        {
            kind: 'random_story',
            params: {
                challengeRatingMin: PLAINS_RANDOM_STORY_CHALLENGE_MIN,
                challengeRatingMax: PLAINS_RANDOM_STORY_CHALLENGE_MAX,
                tags: [LOCATION_PLAINS_TAG],
                outcomeBias: 'beneficial',
            },
        },
        { kind: 'fixed', missionId: QUEST_THORN_MARCH_MISSION_ID },
    ],
    completionRewards: {
        resourceDelta: {
            attunement: INVESTIGATE_THE_WILDLIFE_COMPLETION_ATTUNEMENT,
            vigor: INVESTIGATE_THE_WILDLIFE_COMPLETION_VIGOR,
            metal: INVESTIGATE_THE_WILDLIFE_COMPLETION_METAL,
            hunger: INVESTIGATE_THE_WILDLIFE_COMPLETION_FOOD,
        },
        // Grants Found Berries location card.
        locationCardIds: [FOUND_BERRIES_LOCATION_CARD_ID],
        knowledgeKeys: [KNOWLEDGE_FRIEND_OF_THE_FOREST],
    },
};
