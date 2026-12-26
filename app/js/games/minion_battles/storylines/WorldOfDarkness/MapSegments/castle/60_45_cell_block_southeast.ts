/**
 * 60_45 Cell Block (South-east) - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * South-east quarter of the cell block (see 59_44): the keeper's office off the east corridor (2-wide
 * door, the winch for the yard gate stands in it) and the Listening Room in the corner, where the
 * pipes from every cell end. No door down to the barracks.
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const B = TerrainType.Brick;
const D = TerrainType.Dirt;
const G = TerrainType.Gravel;
const R = TerrainType.Rock;

export const SEGMENT_60_45_CELL_BLOCK_SOUTHEAST: CastleSegment = {
    id: '60_45_cell_block_southeast',
    gridCol: 60,
    gridRow: 45,
    description: 'The keeper had his office here, with a winch for the yard gate. In the corner is a room with one chair, where the pipes from every cell come together.',
    terrain: [
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, R, B, B, B, B, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, D, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, D, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, B, B, B, B, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, D, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, D, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, G, G, G, G, B],
        [D, D, B, B, B, B, B, B, B, B, B, B, G, G, D, G, B, B, B, B, B, B],
        [D, D, B, B, B, B, B, B, B, B, B, B, G, G, D, G, B, G, G, G, G, B],
        [G, G, G, G, G, G, G, G, G, G, G, G, G, G, D, G, D, G, G, G, G, B],
        [G, G, G, G, G, G, G, G, G, G, G, G, G, G, D, G, D, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, G, B, G, G, G, G, B],
        [G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, R, B, B, B, B, B, B],
        [G, G, G, G, G, G, G, G, G, G, G, G, G, G, R, R, B, B, B, B, B, B],
        [B, B, D, D, B, B, B, D, D, B, B, B, B, D, D, B, B, B, B, B, B, B],
        [B, G, G, G, G, B, G, G, G, G, B, B, G, G, G, G, G, G, G, G, G, B],
        [B, G, G, G, G, R, G, G, G, G, B, B, G, G, G, G, G, G, G, G, G, B],
        [B, G, G, G, G, R, G, G, G, G, B, B, G, G, G, G, G, G, G, G, G, B],
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // Corner of the corridor.
        { id: '60_45_corridor', label: 'Cell Block South-east', col: 13, row: 13, type: 'patrol_point' },
        // At the winch in the office.
        { id: '60_45_office_winch', label: 'Office Winch', col: 19, row: 2, type: 'generic', tags: ['exit'] },
        // Where the pipes meet.
        { id: '60_45_listening_room', label: 'Listening Room', col: 16, row: 19, type: 'enemySpawn' },
        // Cells along the east side.
        { id: '60_45_cells_east', label: 'East Cells', col: 18, row: 7, type: 'enemySpawn' },
    ],
    network: {
        nodes: [{ id: '60_45_center', position: { kind: 'gridPoint', col: 13, row: 13 }, tags: ['castle'] }],
        edges: [
            ['60_44_center', '60_45_center'],
            ['59_45_center', '60_45_center'],
        ],
    },
};
