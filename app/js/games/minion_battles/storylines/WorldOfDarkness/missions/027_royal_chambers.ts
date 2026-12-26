/**
 * Lights Out - Chapter 3, third mission of the prison wing. In from the Long Walk to the southern half of the cell block
 * (59-60 x 45) and along the corridor round the yard to the winch in the keeper's office. The boss waits in the yard, in
 * the next mission.
 *
 * TODO: placeholder. The map is final; the mission is only a way to the winch under the standard castle spawns until the
 * bell, the Head Warden and the way back are built (Storybook: `chapter3-jailor-missions`, "Lights Out").
 *
 * The mission id is from before this part of the castle was a prison.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { SEGMENT_59_45_CELL_BLOCK_SOUTHWEST } from '../MapSegments/castle/59_45_cell_block_southwest';
import { SEGMENT_60_45_CELL_BLOCK_SOUTHEAST } from '../MapSegments/castle/60_45_cell_block_southeast';
import { castlePoi, defineCastleMission } from './castle/castleMission';
import { MISSION_MAP_DISABLED } from '../../types';

export const ROYAL_CHAMBERS_MISSION_ID = 'royal_chambers';

const SCRIPT = chapter3Scripts.royal_chambers;

export const ROYAL_CHAMBERS = defineCastleMission({
    disabled: MISSION_MAP_DISABLED,
    id: ROYAL_CHAMBERS_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: [SEGMENT_59_45_CELL_BLOCK_SOUTHWEST.id, SEGMENT_60_45_CELL_BLOCK_SOUTHEAST.id],
    entry: castlePoi(SEGMENT_59_45_CELL_BLOCK_SOUTHWEST, '59_45_entry_west'),
    exit: castlePoi(SEGMENT_60_45_CELL_BLOCK_SOUTHEAST, '60_45_office_winch'),
    exitLabel: SCRIPT.objectives.reach_exit,
    spawnPreset: 'castle_standard',
});
