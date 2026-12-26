/**
 * The Long Walk - Chapter 3, second mission of the prison wing. From the portcullis (58_46) along the curtain wall,
 * through the drain room and up the long lane beside the open cells (58_45) to the winch room and the door into the cell
 * block. The walls campsite unlocks after it (as after the east wall walk).
 *
 * TODO: placeholder. The map is final; the mission is only a way to the exit under the standard castle spawns until its
 * traps, rats and winch are built (Storybook: `chapter3-jailor-missions`, "The Long Walk").
 *
 * The mission id is from before this part of the castle was a prison.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { SEGMENT_58_45_LONG_WALK_GALLERIES } from '../MapSegments/castle/58_45_long_walk_galleries';
import { SEGMENT_58_46_WEST_SALLY_PORT } from '../MapSegments/castle/58_46_west_sally_port';
import { castlePoi, defineCastleMission } from './castle/castleMission';
import { MISSION_MAP_DISABLED } from '../../types';

export const WEST_WALL_WALK_MISSION_ID = 'west_wall_walk';

const SCRIPT = chapter3Scripts.west_wall_walk;

export const WEST_WALL_WALK = defineCastleMission({
    disabled: MISSION_MAP_DISABLED,
    id: WEST_WALL_WALK_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: [SEGMENT_58_45_LONG_WALK_GALLERIES.id, SEGMENT_58_46_WEST_SALLY_PORT.id],
    entry: castlePoi(SEGMENT_58_46_WEST_SALLY_PORT, '58_46_entry_east'),
    exit: castlePoi(SEGMENT_58_45_LONG_WALK_GALLERIES, '58_45_exit_east'),
    exitLabel: SCRIPT.objectives.reach_exit,
    spawnPreset: 'castle_standard',
});
