/**
 * 59_45 Cell Block (South-west) - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * South-west quarter of the cell block (see 59_44), with its only way in: a 3-wide door west, from
 * the winch room at the end of the Long Walk (58_45). The yard's gate opens south onto the corridor
 * on the seam with 60_45.
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const B = TerrainType.Brick;
const D = TerrainType.Dirt;
const G = TerrainType.Gravel;
const R = TerrainType.Rock;

export const SEGMENT_59_45_CELL_BLOCK_SOUTHWEST: CastleSegment = {
    id: '59_45_cell_block_southwest',
    gridCol: 59,
    gridRow: 45,
    description: 'The door from the Long Walk opens here, onto the corridor round the yard. Everyone who was brought up came past these cells first.',
    terrain: [
        [B, B, B, B, B, R, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, B, B, B, B, R, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [D, D, D, D, D, D, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [D, D, D, D, D, D, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [D, D, D, D, D, D, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, B, B, B, B, B, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, B, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, D, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, D, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, B, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, B, B, B, B, B, G, D, G, G, B, B, B, B, B, B, B, B, B, B, D, D],
        [B, G, G, G, G, B, G, D, G, G, B, B, B, B, B, B, B, B, B, B, D, D],
        [B, G, G, G, G, D, G, D, G, G, G, G, G, G, G, G, G, G, G, G, G, G],
        [B, G, G, G, G, D, G, D, G, G, G, G, G, G, G, G, G, G, G, G, G, G],
        [B, G, G, G, G, B, G, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [B, B, B, B, B, B, R, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G],
        [B, B, B, B, B, B, R, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G],
        [B, B, B, B, B, B, B, B, D, D, B, B, B, D, D, B, B, B, D, D, B, B],
        [B, B, B, B, B, B, B, G, G, G, G, B, G, G, G, G, B, G, G, G, G, B],
        [B, B, B, B, B, B, B, G, G, G, G, B, G, G, G, G, B, G, G, G, G, B],
        [B, B, B, B, B, B, B, G, G, G, G, B, G, G, G, G, B, G, G, G, G, B],
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // Corner of the corridor.
        { id: '59_45_corridor', label: 'Cell Block South-west', col: 8, row: 13, type: 'patrol_point' },
        // Cells along the west side.
        { id: '59_45_cells_west', label: 'West Cells', col: 2, row: 7, type: 'enemySpawn' },
        // Cells along the south side.
        { id: '59_45_cells_south', label: 'South Cells', col: 9, row: 19, type: 'enemySpawn' },
        // In front of the gate into the yard.
        { id: '59_45_yard_gate', label: 'Yard Gate', col: 21, row: 13, type: 'generic' },
        // Just inside the door from the Long Walk.
        { id: '59_45_entry_west', label: 'Entry: West', col: 1, row: 3, type: 'generic', tags: ['entry'] },
    ],
    network: {
        nodes: [{ id: '59_45_center', position: { kind: 'gridPoint', col: 8, row: 13 }, tags: ['castle'] }],
        edges: [
            ['59_44_center', '59_45_center'],
            ['58_45_turn_north', '59_45_center'],
        ],
    },
};
