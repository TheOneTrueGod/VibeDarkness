/**
 * 59_46 Intake Hall - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * Where prisoners were taken in: one hall with four 2x2 pillars and six holding pens (4x2, 2-wide
 * doorways) facing each other across it, three north and three south. The wing path crosses it on
 * rows 9-11: east to the counting square (60_46), west through the portcullis to the sally port.
 * The winch for the portcullis stands between the pillars. Gates are shut by missions, never here.
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const B = TerrainType.Brick;
const D = TerrainType.Dirt;
const G = TerrainType.Gravel;
const R = TerrainType.Rock;

export const SEGMENT_59_46_INTAKE_HALL: CastleSegment = {
    id: '59_46_intake_hall',
    gridCol: 59,
    gridRow: 46,
    description: 'Where prisoners were counted in. Six holding pens face each other across a pillared hall, and a portcullis at the far end cut the wing off from the wall.',
    terrain: [
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, G, G, G, G, B, B, G, G, G, G, B, B, G, G, G, G, B, B, B],
        [R, R, B, G, G, G, G, B, B, G, G, G, G, B, B, G, G, G, G, B, B, B],
        [R, R, B, B, D, D, B, B, B, B, D, D, B, B, B, B, D, D, B, B, B, B],
        [R, R, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, B, B],
        [B, B, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, B, B],
        [B, B, G, G, G, G, B, B, G, G, G, G, G, G, B, B, G, G, G, G, B, B],
        [B, B, G, G, G, G, B, B, G, G, G, G, G, G, B, B, G, G, G, G, B, B],
        [B, B, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, B, B],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D],
        [B, B, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, B, B],
        [B, B, G, G, G, G, B, B, G, G, G, G, G, G, B, B, G, G, G, G, B, B],
        [B, B, G, G, G, G, B, B, G, G, G, G, G, G, B, B, G, G, G, G, R, R],
        [B, B, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, R, R],
        [B, B, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, R, R],
        [B, B, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, G, B, B],
        [B, B, B, B, D, D, B, B, B, B, D, D, B, B, B, B, D, D, B, B, B, B],
        [B, B, B, G, G, G, G, B, B, G, G, G, G, B, B, G, G, G, G, B, B, B],
        [B, B, B, G, G, G, G, B, B, G, G, G, G, B, B, G, G, G, G, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // The portcullis, 3 wide.
        { id: '59_46_portcullis', label: 'Portcullis', col: 0, row: 10, type: 'generic' },
        // Between the pillars.
        { id: '59_46_winch', label: 'Winch', col: 10, row: 10, type: 'generic' },
        // In the middle pen on the north side.
        { id: '59_46_pens_north', label: 'North Pens', col: 10, row: 2, type: 'enemySpawn' },
        // In the middle pen on the south side.
        { id: '59_46_pens_south', label: 'South Pens', col: 10, row: 20, type: 'enemySpawn' },
        // At the portcullis: where the Intake ends.
        { id: '59_46_exit_west', label: 'Exit: West', col: 1, row: 10, type: 'generic', tags: ['exit'] },
    ],
    network: {
        nodes: [{ id: '59_46_center', position: { kind: 'gridPoint', col: 10, row: 10 }, tags: ['castle'] }],
        edges: [
            ['60_46_center', '59_46_center'],
        ],
    },
};
