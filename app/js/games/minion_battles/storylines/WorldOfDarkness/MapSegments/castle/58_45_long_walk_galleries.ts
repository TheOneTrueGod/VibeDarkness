/**
 * 58_45 The Long Walk (Galleries) - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * Upper half of the walk into the prison: one straight lane, 5 wide, running north beside a row of
 * open cells, from the drain room (58_46) to the winch room and the 3-wide door east into the cell
 * block (59_45). That door is the only way into the cell block. The guards' own stair (2 wide) climbs
 * out of the winch room to 58_44.
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const _ = TerrainType.Grass;
const B = TerrainType.Brick;
const D = TerrainType.Dirt;
const G = TerrainType.Gravel;
const R = TerrainType.Rock;
const SW = TerrainType.ShallowWater;
const W = TerrainType.Water;

export const SEGMENT_58_45_LONG_WALK_GALLERIES: CastleSegment = {
    id: '58_45_long_walk_galleries',
    gridCol: 58,
    gridRow: 45,
    description: 'A long lane beside a row of open cells, climbing to a winch room. Prisoners were walked up it one at a time, and everything in it could be reached from the wall above.',
    terrain: [
        [_, _, _, _, _, _, _, SW, W, W, B, B, B, D, D, B, B, B, B, B, B, B],
        [_, _, _, _, _, _, _, SW, W, W, B, B, B, D, D, B, B, B, B, B, B, B],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, B, D, D, D, D, D, D],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, D, D, D, D, D, D, D],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, D, D, D, D, D, D, D],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, B, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, B, B, B, B, B, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, D, D, D, D, D, R],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, D, D, D, D, D, R],
        [_, _, _, _, _, _, _, SW, W, W, B, B, B, B, B, B, D, D, D, D, D, R],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, D, D, D, D, D, R],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, B, B, B, B, B, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, B, B, B, B, B, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, B, B, B, B, B, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, G, G, G, G, G, B],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, G, G, G, G, G, B],
    ],
    pointsOfInterest: [
        // Halfway up the lane.
        { id: '58_45_long_run', label: 'Long Walk', col: 18, row: 11, type: 'patrol_point' },
        // In the middle cell beside the lane.
        { id: '58_45_lane_cells', label: 'Lane Cells', col: 13, row: 12, type: 'enemySpawn' },
        // At the winch that opens the way out.
        { id: '58_45_winch_room', label: 'Winch Room', col: 12, row: 4, type: 'enemySpawn' },
        // At the door into the cell block: where the Long Walk ends.
        { id: '58_45_exit_east', label: 'Exit: East', col: 20, row: 3, type: 'generic', tags: ['exit'] },
    ],
    network: {
        nodes: [
            { id: '58_45_center', position: { kind: 'gridPoint', col: 18, row: 11 }, tags: ['castle'] },
            { id: '58_45_turn_north', position: { kind: 'gridPoint', col: 18, row: 3 }, tags: ['castle'] },
            { id: '58_45_turn_south', position: { kind: 'gridPoint', col: 18, row: 19 }, tags: ['castle'] },
        ],
        edges: [
            ['58_44_center', '58_45_turn_north'],
            ['58_45_center', '58_45_turn_north'],
            ['58_45_center', '58_45_turn_south'],
        ],
    },
};
