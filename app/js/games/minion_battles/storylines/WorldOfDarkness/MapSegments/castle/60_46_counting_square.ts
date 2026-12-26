/**
 * 60_46 Bunkhouse and Counting Square - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * Barracks west of the great hall (row 46 is the outdoor-to-indoor transition). The barracks lane
 * (60_47) comes up into one long bunkhouse; two 2-wide doorways, one at either end, lead on into the
 * counting square, where the garrison and later the prisoners were counted. The wing path crosses
 * the square on rows 9-11: west to the intake hall, east to the great hall. No door north.
 * Five 1x1 stone blocks in it carry the rings the prisoners were chained to.
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const B = TerrainType.Brick;
const D = TerrainType.Dirt;
const G = TerrainType.Gravel;
const R = TerrainType.Rock;

export const SEGMENT_60_46_COUNTING_SQUARE: CastleSegment = {
    id: '60_46_counting_square',
    gridCol: 60,
    gridRow: 46,
    description: 'The garrison slept in one long bunkhouse and was counted in the square outside it, morning and night. Later the garrison was gone and the counting went on.',
    terrain: [
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [R, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [R, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, R],
        [R, D, D, D, D, B, D, D, D, D, D, D, D, D, D, D, B, D, D, D, D, R],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, R],
        [B, D, D, D, D, D, D, D, D, D, B, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, B, D, D, D, D, D, D, D, D, D, D, B, D, D, D, D, B],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [B, B, B, B, D, D, B, B, B, B, B, R, R, R, B, B, D, D, B, B, B, B],
        [B, B, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, B, B],
        [B, B, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, B, B],
        [B, B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B, B],
        [B, B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B, B],
        [B, B, G, G, G, G, G, G, G, G, D, D, G, G, G, G, G, G, G, G, B, B],
        [B, B, G, G, G, G, G, G, G, G, D, D, G, G, G, G, G, G, G, G, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // Middle of the counting square, below the block in its centre.
        { id: '60_46_counting_square', label: 'Counting Square', col: 10, row: 7, type: 'patrol_point' },
        // West end of the bunkhouse.
        { id: '60_46_bunks_west', label: 'West Bunks', col: 4, row: 15, type: 'enemySpawn' },
        // East end of the bunkhouse.
        { id: '60_46_bunks_east', label: 'East Bunks', col: 17, row: 15, type: 'enemySpawn' },
        // Just inside the door from the barracks lane: where the Intake starts.
        { id: '60_46_entry_south', label: 'Entry: South', col: 10, row: 19, type: 'generic', tags: ['entry'] },
    ],
    network: {
        nodes: [{ id: '60_46_center', position: { kind: 'gridPoint', col: 10, row: 10 }, tags: ['castle'] }],
        edges: [
            ['61_46_center', '60_46_center'],
        ],
    },
};
