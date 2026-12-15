/**
 * Pick the Orchard - the one mission of the optional chapter 3 food side quest. In through the
 * orchard's north door, gather fruit among the trees (63_48), then walk out to the ice house door,
 * under the explore spawn cadence.
 *
 * Quest-only: its own missionId and no Mission Map node (the quest bank is the map node).
 */

import { questScripts } from '../../../../../storylines/worldOfDarkness/quests.script';
import { SEGMENT_63_48_ORCHARD } from '../MapSegments/castle/63_48_orchard';
import { castlePoi, defineCastleMission } from '../missions/castle/castleMission';

export const QUEST_CASTLE_ORCHARD_MISSION_ID = 'quest_castle_orchard';

const SCRIPT = questScripts.quest_castle_orchard;

export const QUEST_CASTLE_ORCHARD = defineCastleMission({
    id: QUEST_CASTLE_ORCHARD_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: [SEGMENT_63_48_ORCHARD.id],
    entry: castlePoi(SEGMENT_63_48_ORCHARD, '63_48_exit_north'),
    exit: castlePoi(SEGMENT_63_48_ORCHARD, '63_48_exit_south'),
    exitLabel: SCRIPT.objectives.reach_exit,
    objectives: [
        {
            id: 'search_fruit_trees',
            label: SCRIPT.objectives.search_fruit_trees,
            reach: castlePoi(SEGMENT_63_48_ORCHARD, '63_48_fruit_trees'),
        },
    ],
    spawnPreset: 'castle_explore',
    mapNode: null,
});
