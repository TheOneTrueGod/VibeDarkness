/**
 * 61_44 Throne Room - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * Boss arena. Two rows of slim pillars close along the middle aisle, and at its north end the dais with
 * the throne: 4 cells wide, so its middle is on the line between cols 10 and 11, as the aisle's is.
 * No side doors: the checkered hall (61_45) is the only way in. A secret 1-wide door behind the
 * throne leads to the royal treasury. Everything else mirrors across the aisle.
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 * Generated with terrain/mapTools-style painting on one castle-wide canvas, so seams always line up.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const B = TerrainType.Brick;
const D = TerrainType.Dirt;

export const SEGMENT_61_44_THRONE_ROOM: CastleSegment = {
    id: '61_44_throne_room',
    gridCol: 61,
    gridRow: 44,
    description: 'The formal hall where the ruler sat in state to receive envoys, hear petitions and pass judgement. The throne stands on a raised platform at the far end.',
    terrain: [
        [B, B, B, B, B, B, B, B, B, B, D, B, B, B, B, B, B, B, B, B, B, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, B, B, B, B, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, B, B, B, B, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, B, D, D, D, D, D, D, B, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, B, D, D, D, D, D, D, B, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, B, D, D, D, D, D, D, B, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // In front of the throne.
        { id: '61_44_throne', label: 'Throne', col: 10, row: 4, type: 'generic', tags: ['boss'] },
        // On the aisle, face to face with whoever sits there.
        { id: '61_44_audience', label: 'Before the Throne', col: 10, row: 9, type: 'generic', tags: ['entry'] },
        // On the aisle, mid-hall.
        { id: '61_44_throne_hall', label: 'Throne Hall', col: 10, row: 14, type: 'patrol_point' },
        // Dark-crystal light spot, west of the dais.
        { id: '61_44_throne_brazier_west', label: 'West Brazier', col: 5, row: 7, type: 'crystal', tags: ['dark'] },
        // Dark-crystal light spot, east of the dais.
        { id: '61_44_throne_brazier_east', label: 'East Brazier', col: 16, row: 7, type: 'crystal', tags: ['dark'] },
        // Behind the west colonnade.
        { id: '61_44_throne_colonnade_west', label: 'West Colonnade', col: 1, row: 8, type: 'enemySpawn' },
        // Behind the east colonnade.
        { id: '61_44_throne_colonnade_east', label: 'East Colonnade', col: 20, row: 8, type: 'enemySpawn' },
        // On the aisle just inside the south door.
        { id: '61_44_entry_south', label: 'Entry: South', col: 10, row: 20, type: 'generic', tags: ['entry'] },
    ],
    network: {
        nodes: [{ id: '61_44_center', position: { kind: 'gridPoint', col: 10, row: 12 }, tags: ['castle'] }],
        edges: [
            ['61_45_center', '61_44_center'],
        ],
    },
};
