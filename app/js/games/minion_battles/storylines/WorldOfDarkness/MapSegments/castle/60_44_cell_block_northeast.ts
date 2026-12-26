/**
 * 60_44 Cell Block (North-east) - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * North-east quarter of the cell block (see 59_44): the corridor round the yard, two cells on the
 * north side, a collapsed stretch where a third one was, and cells on the east side. No doors to the
 * throne room or the north stair tower.
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const B = TerrainType.Brick;
const D = TerrainType.Dirt;
const G = TerrainType.Gravel;
const R = TerrainType.Rock;

export const SEGMENT_60_44_CELL_BLOCK_NORTHEAST: CastleSegment = {
    id: '60_44_cell_block_northeast',
    gridCol: 60,
    gridRow: 44,
    description: 'Once the royal solar, a sitting room for the family. The windows are bricked up and the seats under them are bunks.',
    terrain: [
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
        [B, G, G, G, G, B, G, G, G, G, B, B, B, B, B, B, B, B, B, B, B, B],
        [B, G, G, G, G, B, G, G, G, G, B, R, R, R, B, B, B, B, B, B, B, B],
        [B, G, G, G, G, B, G, G, G, G, B, R, R, R, B, B, B, B, B, B, B, B],
        [B, G, G, G, G, B, G, G, G, G, B, R, R, R, B, B, B, B, B, B, B, B],
        [B, B, D, D, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B, B, B, B],
        [G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, B, B, B, B, B, B],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, G, B, B, B, B, B, B],
        [G, G, G, G, G, G, G, G, G, G, G, G, G, G, D, G, B, B, B, B, B, B],
        [G, G, G, G, G, G, G, G, G, G, G, G, G, G, D, G, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, B, B, G, G, D, G, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, B, B, G, G, D, G, B, B, B, B, B, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, D, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, D, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, B, B, B, B, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, D, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, D, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, B, G, G, G, G, B],
        [D, D, D, D, D, D, D, D, D, D, B, B, G, G, D, G, R, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // Corner of the corridor.
        { id: '60_44_corridor', label: 'Cell Block North-east', col: 13, row: 8, type: 'patrol_point' },
        // Cells along the north side.
        { id: '60_44_cells_north', label: 'North Cells', col: 7, row: 2, type: 'enemySpawn' },
        // Cells along the east side.
        { id: '60_44_cells_east', label: 'East Cells', col: 18, row: 13, type: 'enemySpawn' },
    ],
    network: {
        nodes: [{ id: '60_44_center', position: { kind: 'gridPoint', col: 13, row: 8 }, tags: ['castle'] }],
        edges: [],
    },
};
