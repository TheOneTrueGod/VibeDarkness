/**
 * The Last Name - Chapter 3 boss: the Jailor, in the prison yard the king had built inside his own chambers
 * (59-60 x 44-45). All four rooms load, but only the yard in the middle of them is open: the walls between the rooms
 * are gone, and everything outside the yard's own wall is sealed (`castle/gaolYardLayout.ts`).
 *
 * The party comes in at the bottom and he waits at the top, alone. As he loses health the bars close in, the walls
 * shoot and part of the floor slows down: directors on the yard. His attacks are in `card_defs/19_enemy_jailor/`.
 *
 * Light comes from the lamps on the bars, which move in with them, so there are no wall crystals.
 *
 * The mission id is from before this fight existed. The Mission Map node sits on the cell block's eastern column,
 * clear of the line from the Long Walk to the walls campsite (which crosses the western one).
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { SEGMENT_59_44_CELL_BLOCK_NORTHWEST } from '../MapSegments/castle/59_44_cell_block_northwest';
import { MISSION_MAP_DISABLED } from '../../types';
import { jailorBossSetup } from './castle/castleBosses';
import { defineCastleMission } from './castle/castleMission';
import { gaolYardDoodads } from './castle/gaolYardDoodads';
import {
    GAOL_YARD_ENTRY_CELL,
    GAOL_YARD_ROOMS,
    gaolYardDirectors,
    gaolYardTerrain,
    JAILOR_START_CELL,
} from './castle/gaolYardLayout';

export const ROYAL_BEDCHAMBER_MISSION_ID = 'royal_bedchamber';

const SCRIPT = chapter3Scripts.royal_bedchamber;

/** The north-west room's cells are also the map's. */
const MAP_ROOM = SEGMENT_59_44_CELL_BLOCK_NORTHWEST.id;

export const ROYAL_BEDCHAMBER = defineCastleMission({
    disabled: MISSION_MAP_DISABLED,
    id: ROYAL_BEDCHAMBER_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: GAOL_YARD_ROOMS,
    terrainOverrides: gaolYardTerrain(),
    doodads: gaolYardDoodads(),
    entry: { id: 'gaol_yard_gate', room: MAP_ROOM, ...GAOL_YARD_ENTRY_CELL },
    wallCrystals: false,
    directors: gaolYardDirectors(),
    spawnPreset: 'castle_boss_alone',
    boss: {
        kind: 'custom',
        poi: { id: 'gaol_yard_top', room: MAP_ROOM, ...JAILOR_START_CELL },
        setup: (at) => jailorBossSetup(at, SCRIPT.objectives.defeat_boss),
    },
    mapNode: { col: 60, row: 44.5 },
});
