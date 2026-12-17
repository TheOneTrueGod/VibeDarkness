/**
 * 61_45 Chasm Bridge - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * The checkered hall: a walled trap room between the great hall (61_46, south) and the throne room
 * (61_44, north). An 8x8 board (cols / rows 7-14, Dirt under the board's square doodads) walled in
 * by solid Brick right up to its edge. Two 2-wide corridors (cols 10-11) run north and south through
 * the masonry onto the board, so the only way to the throne is across it. (The Great Hall mission shuts
 * both with barred gates; the segment itself stays open for the rest of the castle.)
 * The id and file name keep the old chasm-bridge name so saves, POIs and network edges still match.
 * No light spots unless listed in the POIs: the castle is meant to be dark (the mission lights the board).
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';

const B = TerrainType.Brick;
const D = TerrainType.Dirt;

export const SEGMENT_61_45_CHASM_BRIDGE: CastleSegment = {
    id: '61_45_chasm_bridge',
    gridCol: 61,
    gridRow: 45,
    description: 'A former great hall whose floor was relaid as a vast checkered board, walled in right to its edge. It sits between the keep door and the throne, and nobody crosses it unchallenged.',
    terrain: [
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, D, D, D, D, D, D, D, D, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, D, D, D, D, D, D, D, D, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, D, D, D, D, D, D, D, D, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, D, D, D, D, D, D, D, D, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, D, D, D, D, D, D, D, D, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, D, D, D, D, D, D, D, D, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, D, D, D, D, D, D, D, D, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, D, D, D, D, D, D, D, D, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // North end of the north corridor, at the throne room door.
        { id: '61_45_exit_north', label: 'Exit: North', col: 10, row: 1, type: 'generic', tags: ['exit'] },
        // South end of the south corridor, the door from the great hall.
        { id: '61_45_entry_south', label: 'Entry: South', col: 10, row: 20, type: 'generic', tags: ['entry'] },
        // The board's back rank (d1): where the party arrives, lined up along rank 1.
        { id: '61_45_board_back_rank', label: 'Board: back rank (d1)', col: 10, row: 14, type: 'generic' },
        // The board's top-left square (a8); the board is 8x8 from here.
        { id: '61_45_board_a8', label: 'Board: top-left square', col: 7, row: 7, type: 'generic' },
    ],
    network: {
        nodes: [{ id: '61_45_center', position: { kind: 'gridPoint', col: 10, row: 10 }, tags: ['castle'] }],
        edges: [
            ['61_46_center', '61_45_center'],
        ],
    },
};
