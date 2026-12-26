/**
 * 59_44 Cell Block (North-west) - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * North-west quarter of the cell block (59-60 x 44-45), built inside what were the king's own rooms:
 * a 4-wide corridor runs all the way round a walled yard (20x20, its gate in the south wall), with
 * cells along the outside. The old velvet cell is in this corner, behind a 1-wide door of its own.
 * The boss fight uses the yard (`missions/castle/gaolYardLayout.ts`).
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const B = TerrainType.Brick;
const D = TerrainType.Dirt;
const G = TerrainType.Gravel;
const R = TerrainType.Rock;

export const SEGMENT_59_44_CELL_BLOCK_NORTHWEST: CastleSegment = {
    id: '59_44_cell_block_northwest',
    gridCol: 59,
    gridRow: 44,
    description: "The king's own bedroom, turned into a cell block. Four paces of corridor all the way round a yard, and a cell on every side of it. One of them is lined with velvet.",
    terrain: [
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
        [B, G, G, G, G, B, B, G, G, G, G, B, G, G, G, G, B, G, G, G, G, B],
        [B, G, G, G, G, B, B, G, G, G, G, B, G, G, G, G, B, G, G, G, G, B],
        [B, G, G, G, G, B, B, G, G, G, G, B, G, G, G, G, R, G, G, G, G, B],
        [B, G, G, G, G, B, B, G, G, G, G, B, G, G, G, G, R, G, G, G, G, B],
        [B, G, G, G, G, B, B, B, D, D, B, B, B, D, D, B, B, B, D, D, B, B],
        [B, G, G, G, G, D, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G],
        [B, B, B, B, B, B, G, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [B, B, B, B, B, R, G, D, G, G, G, G, G, G, G, G, G, G, G, G, G, G],
        [B, B, B, B, B, R, G, D, G, G, G, G, G, G, G, G, G, G, G, G, G, G],
        [B, B, B, B, B, R, G, D, G, G, B, B, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, G, D, G, G, B, B, B, B, B, B, B, B, B, B, B, B],
        [B, G, G, G, G, B, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, D, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, D, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, B, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, B, B, B, B, B, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, B, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, D, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, D, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, G, G, G, G, B, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
        [B, B, B, B, B, B, G, D, G, G, B, B, D, D, D, D, D, D, D, D, D, D],
    ],
    pointsOfInterest: [
        // Corner of the corridor.
        { id: '59_44_corridor', label: 'Cell Block North-west', col: 8, row: 8, type: 'patrol_point' },
        // In the cell the king kept for himself.
        { id: '59_44_velvet_cell', label: 'Velvet Cell', col: 2, row: 3, type: 'generic' },
        // Cells along the north side.
        { id: '59_44_cells_north', label: 'North Cells', col: 9, row: 2, type: 'enemySpawn' },
        // Cells along the west side.
        { id: '59_44_cells_west', label: 'West Cells', col: 2, row: 13, type: 'enemySpawn' },
        // In the yard, at its top: the boss spot.
        { id: '59_44_boss', label: 'Prison Yard', col: 21, row: 16, type: 'generic', tags: ['boss'] },
    ],
    network: {
        nodes: [{ id: '59_44_center', position: { kind: 'gridPoint', col: 8, row: 8 }, tags: ['castle'] }],
        edges: [
            ['60_44_center', '59_44_center'],
        ],
    },
};
