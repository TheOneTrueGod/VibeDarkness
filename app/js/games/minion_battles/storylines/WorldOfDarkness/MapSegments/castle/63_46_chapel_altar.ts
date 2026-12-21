/**
 * 63_46 Chapel Altar - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * East half of the chapel yard. The chapel is old stone (Rock): the transept (2-wide doors north
 * and south into the churchyard), the last two stone pews of the nave (rows 6-8 and 12-14), and
 * the chancel with a Dirt dais round the altar. The altar itself is the one Brick block in the
 * chapel (cols 16-18, rows 9-11). The aisle and transept floors cross in a "+" of Dirt (cols 7-8
 * and rows 9-11). Outside, a 2-wide gap in the north wall (cols 7-8) straight above the north
 * transept door opens onto the castle's north (a dead end on the castle canvas: 63_45's south wall
 * is solid, so the gap only serves missions whose map ends here). Grass aprons lie outside both
 * transept doors (rows 1-2 north, 18-20 south). The east path (cols 19-20) runs from the
 * headstones down past a 2-wide door east to the breach (64_46). The south outer wall is Brick.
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

export const SEGMENT_63_46_CHAPEL_ALTAR: CastleSegment = {
    id: '63_46_chapel_altar',
    gridCol: 63,
    gridRow: 46,
    description: 'The chancel at the far end of the chapel, holding the altar, where the priest led services.',
    terrain: [
        [B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B, B, B, B],
        [_, _, _, _, _, _, _, D, D, _, _, _, _, _, _, _, _, _, _, _, _, B],
        [_, R, _, _, _, _, _, D, D, _, _, _, _, _, _, _, _, _, _, _, _, B],
        [_, _, _, _, R, R, R, D, D, R, R, R, R, _, _, R, _, _, R, _, _, B],
        [_, _, _, _, R, G, G, D, D, G, G, G, R, _, _, _, _, _, _, _, _, B],
        [R, R, R, R, R, G, G, D, D, G, G, G, R, _, _, _, _, _, _, _, _, B],
        [G, R, G, R, G, G, G, D, D, G, G, G, R, R, R, R, R, R, R, _, _, B],
        [G, R, G, R, G, G, G, D, D, G, G, G, G, G, G, G, G, G, R, _, _, B],
        [G, R, G, R, G, G, G, D, D, G, G, G, G, G, D, D, D, D, R, _, _, B],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B, B, B, _, _, B],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B, B, B, D, D, D],
        [D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, D, B, B, B, D, D, D],
        [G, R, G, R, G, G, G, D, D, G, G, G, G, G, D, D, D, D, R, D, D, B],
        [G, R, G, R, G, G, G, D, D, G, G, G, G, G, G, G, G, G, R, D, D, B],
        [G, R, G, R, G, G, G, D, D, G, G, G, R, R, R, R, R, R, R, D, D, B],
        [R, R, R, R, R, G, G, D, D, G, G, G, R, _, _, _, _, _, _, D, D, B],
        [_, _, _, _, R, G, G, D, D, G, G, G, R, _, _, R, _, _, R, D, D, B],
        [_, _, _, _, R, R, R, D, D, R, R, R, R, _, _, _, _, _, _, D, D, B],
        [_, R, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, D, D, B],
        [_, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, B],
        [_, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, B],
        [B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // Before the altar.
        { id: '63_46_chapel_altar', label: 'Altar', col: 14, row: 10, type: 'generic' },
        // South arm of the transept.
        { id: '63_46_chapel_transept', label: 'Transept', col: 8, row: 15, type: 'patrol_point' },
        // North arm of the transept.
        { id: '63_46_transept_north', label: 'North Transept', col: 6, row: 4, type: 'enemySpawn' },
        // Among the headstones north of the chancel.
        { id: '63_46_churchyard_east', label: 'East Churchyard', col: 17, row: 2, type: 'enemySpawn' },
        // At the door to the east breach.
        { id: '63_46_exit_east', label: 'Exit: East', col: 20, row: 10, type: 'generic', tags: ['exit'] },
        // Just inside the gap in the north wall, above the north transept door: where the chapel-wing mission ends.
        { id: '63_46_exit_north', label: 'Exit: North', col: 7, row: 1, type: 'generic', tags: ['exit'] },
    ],
    network: {
        nodes: [
            { id: '63_46_crossing', position: { kind: 'gridPoint', col: 8, row: 10 }, tags: ['castle'] },
            // Foot of the east path, in the south churchyard.
            { id: '63_46_center', position: { kind: 'gridPoint', col: 19, row: 18 }, tags: ['castle'] },
        ],
        edges: [
            ['62_46_nave', '63_46_crossing'],
            ['63_46_crossing', '63_46_center'],
            ['62_46_center', '63_46_center'],
        ],
    },
};
