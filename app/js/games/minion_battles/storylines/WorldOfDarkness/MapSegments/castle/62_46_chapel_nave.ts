/**
 * 62_46 Chapel Nave - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * West half of the chapel yard (62-63 x 46, painted as one outdoor space). The chapel is built of
 * old stone (Rock), unlike the Brick of the castle walls round it. The nave runs east from a 3-wide
 * west door; stone pews 3 tiles deep (rows 6-8 and 12-14) stand against the north and south walls
 * either side of a 3-wide aisle (rows 9-11). A yew and headstones stand in the north churchyard.
 * The south churchyard holds a pond (Water, ShallowWater rim) where the old road ran; the west path
 * (cols 2-3) ends at its shore, and a shallow edge along the chapel wall still lets you round it.
 * 3-wide door west to the great hall. The south outer wall is Brick.
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 * Generated with terrain/mapTools-style painting on one castle-wide canvas, so seams always line up.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const _ = TerrainType.Grass;
const B = TerrainType.Brick;
const D = TerrainType.Dirt;
const G = TerrainType.Gravel;
const R = TerrainType.Rock;
const SW = TerrainType.ShallowWater;
const T = TerrainType.ThickGrass;
const W = TerrainType.Water;

export const SEGMENT_62_46_CHAPEL_NAVE: CastleSegment = {
    id: '62_46_chapel_nave',
    gridCol: 62,
    gridRow: 46,
    description: 'The nave is the main body of a chapel, where the household gathered for services. The chapel stands in its own churchyard, where members of the household were buried.',
    terrain: [
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
        [B, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _],
        [B, _, T, T, T, T, _, _, R, _, _, R, _, _, R, _, _, R, _, _, R, _],
        [B, _, T, R, R, T, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _],
        [B, _, T, R, R, T, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _],
        [B, _, T, T, T, T, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R],
        [B, _, _, _, _, _, R, G, G, R, G, R, G, R, G, R, G, R, G, R, G, G],
        [B, _, _, _, _, _, R, G, G, R, G, R, G, R, G, R, G, R, G, R, G, G],
        [B, _, _, _, _, _, R, G, G, R, G, R, G, R, G, R, G, R, G, R, G, G],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [B, _, D, D, _, _, R, G, G, R, G, R, G, R, G, R, G, R, G, R, G, G],
        [B, _, D, D, _, _, R, G, G, R, G, R, G, R, G, R, G, R, G, R, G, G],
        [B, _, D, D, _, _, R, G, G, R, G, R, G, R, G, R, G, R, G, R, G, G],
        [B, _, D, D, _, _, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R, R],
        [B, _, D, D, _, _, _, _, SW, SW, SW, SW, SW, _, _, _, _, _, _, _, _, _],
        [B, _, D, D, _, _, SW, SW, W, W, W, W, W, SW, SW, _, _, _, _, _, _, _],
        [B, _, D, D, D, SW, W, W, W, W, W, W, W, W, SW, SW, _, R, _, _, R, _],
        [B, _, _, _, _, SW, SW, W, W, W, W, W, W, W, SW, _, _, _, _, _, _, _],
        [B, _, _, _, _, _, _, SW, SW, SW, SW, SW, SW, _, _, _, _, _, _, _, _, _],
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // Nave aisle.
        { id: '62_46_chapel_nave', label: 'Chapel Nave', col: 11, row: 10, type: 'patrol_point' },
        // Among the north pews.
        { id: '62_46_chapel_pews_north', label: 'North Pews', col: 10, row: 7, type: 'enemySpawn' },
        // Among the south pews.
        { id: '62_46_chapel_pews_south', label: 'South Pews', col: 16, row: 13, type: 'enemySpawn' },
        // Churchyard south of the nave, east of the pond among the headstones.
        { id: '62_46_churchyard', label: 'Churchyard', col: 18, row: 17, type: 'enemySpawn' },
        // Just inside the door from the great hall: where the chapel-wing mission starts.
        { id: '62_46_entry_west', label: 'Entry: West', col: 1, row: 10, type: 'generic', tags: ['entry'] },
    ],
    network: {
        nodes: [
            // Where the west path meets the pond shore.
            { id: '62_46_center', position: { kind: 'gridPoint', col: 3, row: 18 }, tags: ['castle'] },
            { id: '62_46_nave', position: { kind: 'gridPoint', col: 11, row: 10 }, tags: ['castle'] },
        ],
        edges: [
            ['61_46_center', '62_46_center'],
            ['62_46_center', '62_46_nave'],
        ],
    },
};
