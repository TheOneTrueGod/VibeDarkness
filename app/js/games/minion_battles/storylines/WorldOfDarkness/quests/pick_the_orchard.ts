/**
 * Pick the Orchard - optional chapter 3 side quest (its own map node on the orchard, after The Overgrown Garden). A walk through the
 * overgrown orchard for fruit. Not needed to progress; it only restores Hunger on completion.
 */

import type { QuestDef } from '../../questTypes';
import { STORY_BACKGROUNDS } from '../../../assets/story';
import { LOCATION_CASTLE_TAG, PICK_THE_ORCHARD_COMPLETION_FOOD } from '../questMissions/questMissionConstants';
import { QUEST_CASTLE_ORCHARD_MISSION_ID } from '../questMissions/quest_castle_orchard';

export const PICK_THE_ORCHARD_QUEST_ID = 'pick_the_orchard';

export const PICK_THE_ORCHARD: QuestDef = {
    id: PICK_THE_ORCHARD_QUEST_ID,
    // TODO(story): placeholder title and description.
    title: 'Pick the Orchard',
    description: 'The orchard has gone wild, but the trees still bear fruit.',
    campaignId: 'world_of_darkness',
    prepBackgroundImage: STORY_BACKGROUNDS.campfire,
    tags: [LOCATION_CASTLE_TAG],
    slots: [{ kind: 'fixed', missionId: QUEST_CASTLE_ORCHARD_MISSION_ID }],
    completionRewards: {
        resourceDelta: { hunger: PICK_THE_ORCHARD_COMPLETION_FOOD },
    },
};
