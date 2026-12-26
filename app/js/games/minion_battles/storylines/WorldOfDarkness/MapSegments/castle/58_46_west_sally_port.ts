/**
 * 58_46 West Sally Port - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * Lower half of the walk into the prison. From the portcullis (59_46) a passage bends south past a
 * guard niche and back north along the curtain wall, 4 wide, into the drain room (a strip of shallow
 * water across it) and on up to 58_45. The old sally port still opens on the lane: a 2-wide gate
 * through the west curtain with gate towers in the moat and a bridge across it. South, a 2-wide stair
 * leads down to the wall walk (58_47).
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

export const SEGMENT_58_46_WEST_SALLY_PORT: CastleSegment = {
    id: '58_46_west_sally_port',
    gridCol: 58,
    gridRow: 46,
    description: 'A small side gate that let defenders slip out and raid besiegers without opening the main gate. This one crosses the moat on a narrow bridge.',
    terrain: [
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, G, G, G, G, G, B],
        [_, _, _, _, _, _, _, SW, W, W, B, SW, SW, SW, SW, SW, SW, SW, SW, SW, SW, B],
        [_, _, _, _, _, _, _, SW, W, W, B, SW, SW, SW, SW, SW, SW, SW, SW, SW, SW, R],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, G, G, G, G, G, R],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, G, G, G, G, G, R],
        [_, _, _, _, _, _, _, SW, W, W, B, G, G, G, G, G, G, G, G, G, G, B],
        [_, _, _, _, _, _, _, SW, W, W, B, D, D, D, D, B, B, B, B, B, B, B],
        [_, _, _, _, _, _, _, SW, B, B, B, D, D, D, D, R, G, G, G, G, G, B],
        [_, _, _, _, _, _, _, SW, B, B, B, D, D, D, D, R, G, G, G, G, G, B],
        [_, _, _, _, _, _, _, SW, W, W, B, D, D, D, D, R, D, D, D, D, D, D],
        [G, G, G, G, G, G, G, G, G, G, G, D, D, D, D, B, D, D, D, D, D, D],
        [G, G, G, G, G, G, G, G, G, G, G, D, D, D, D, B, D, D, D, D, D, D],
        [_, _, _, _, _, _, _, SW, W, W, B, D, D, D, D, B, G, G, G, G, G, B],
        [_, _, _, _, _, _, _, SW, B, B, B, D, D, D, D, B, B, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, B, B, B, D, D, D, D, B, B, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, D, D, D, D, B, B, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, D, D, D, D, D, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, D, D, D, D, D, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, D, D, D, D, D, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, D, D, D, D, D, D, D, D, D, D, B],
        [_, _, _, _, _, _, _, SW, W, W, B, B, B, B, B, D, D, B, B, B, B, B],
        [_, _, _, _, _, _, _, SW, W, W, B, B, B, B, B, D, D, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // In the gate through the wall.
        { id: '58_46_west_sally_port', label: 'Sally Port', col: 11, row: 10, type: 'generic' },
        // On the bridge over the moat.
        { id: '58_46_west_sally_bridge', label: 'Sally Bridge', col: 8, row: 10, type: 'generic' },
        // On the road outside the moat.
        { id: '58_46_west_sally_approach', label: 'Sally Approach', col: 3, row: 10, type: 'generic' },
        // North side of the drain room, past the water.
        { id: '58_46_drain_room', label: 'Drain Room', col: 15, row: 4, type: 'enemySpawn' },
        // Just inside the passage from the portcullis: where the Long Walk starts.
        { id: '58_46_entry_east', label: 'Entry: East', col: 20, row: 10, type: 'generic', tags: ['entry'] },
    ],
    network: {
        nodes: [{ id: '58_46_center', position: { kind: 'gridPoint', col: 18, row: 10 }, tags: ['castle'] }],
        edges: [
            ['59_46_center', '58_46_center'],
            ['58_45_turn_south', '58_46_center'],
        ],
    },
};
