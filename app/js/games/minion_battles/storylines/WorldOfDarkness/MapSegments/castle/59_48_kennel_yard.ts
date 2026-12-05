/**
 * 59_48 Kennel Yard - part of the castle around the 61_49 gate (see castle/index.ts for the plan).
 *
 * South-west quarter of the training ring: six kennels (2x2 Brick huts, each with a dirt run on its
 * east side) scattered over the grass, a pond beside the main north-south path, a thicket and a
 * few boulders. A Gravel loop (along row 2, down col 2 and back along row 13) joins the three west
 * kennels to the main path, with a spur to the middle kennel's run. 2-wide door south to the
 * storerooms (59_49).
 *
 * The Kennels (`018_kennels_and_range`) is played here: kennels 1-3 (the west three) hold its
 * corrupted crystals (`59_48_kennel_{n}` at the foot of the hut's run, by the gate; `59_48_kennel_{n}_run`
 * at its top), and the
 * other three are wolf dens (`enemySpawn` POIs tagged `wolf_den`, on their runs).
 * No light spots unless listed in the POIs: the castle is meant to be dark.
 * Generated with terrain/mapTools-style painting on one castle-wide canvas, so seams always line up.
 */

import { TerrainType } from '../../../../terrain/TerrainType';
import type { CastleSegment } from './castleSegment';
import { CASTLE_WOLF_DEN_TAG } from '../../missions/castle/castleSpawnPresets';

const _ = TerrainType.Grass;
const B = TerrainType.Brick;
const D = TerrainType.Dirt;
const G = TerrainType.Gravel;
const R = TerrainType.Rock;
const SW = TerrainType.ShallowWater;
const T = TerrainType.ThickGrass;
const W = TerrainType.Water;

/** Top-left Brick cell of every kennel hut (each 2x2): kennels 1-3 (the west three), then the dens. */
export const KENNEL_YARD_HUTS = [
    { col: 9, row: 6 }, // kennel 1: the middle one
    { col: 3, row: 3 }, // kennel 2: north-west
    { col: 3, row: 10 }, // kennel 3: west
    { col: 18, row: 5 }, // den: north-east
    { col: 5, row: 17 }, // den: south-west
    { col: 17, row: 17 }, // den: south-east
] as const;

/** A kennel's run is the 1x2 Dirt strip east of its hut: wolves come out at its top, the crystal sits at its foot. */
const hutRun = (i: number) => ({ col: KENNEL_YARD_HUTS[i]!.col + 2, row: KENNEL_YARD_HUTS[i]!.row });
const hutCrystal = (i: number) => ({ col: KENNEL_YARD_HUTS[i]!.col + 2, row: KENNEL_YARD_HUTS[i]!.row + 1 });

export const SEGMENT_59_48_KENNEL_YARD: CastleSegment = {
    id: '59_48_kennel_yard',
    gridCol: 59,
    gridRow: 48,
    description: "An open yard for the castle's hounds, kept for hunting and as guard dogs, with kennels scattered across it and a kennel master to look after them.",
    terrain: [
        [B, _, _, _, _, _, _, _, D, D, D, D, D, D, D, D, _, _, _, _, _, _],
        [B, _, _, _, _, _, _, _, _, _, _, _, _, _, D, D, _, _, _, _, _, _],
        [B, _, G, G, G, G, G, G, G, G, G, G, G, G, D, D, _, _, _, _, _, _],
        [B, _, G, B, B, D, _, _, _, _, _, _, _, _, D, D, _, _, _, _, _, _],
        [B, _, G, B, B, D, _, R, _, _, _, _, R, R, D, D, _, _, _, _, _, _],
        [B, _, G, _, _, _, _, _, _, _, _, _, _, _, D, D, _, _, B, B, D, _],
        [B, _, G, _, _, _, _, _, _, B, B, D, _, _, D, D, _, _, B, B, D, _],
        [B, _, G, _, _, _, _, _, _, B, B, D, G, G, D, D, _, _, _, _, _, _],
        [B, _, G, _, _, _, _, _, _, _, _, _, _, _, D, D, _, _, _, R, _, _],
        [B, _, G, _, _, _, _, _, _, _, _, SW, SW, SW, D, D, _, _, T, T, T, _],
        [B, _, G, B, B, D, _, _, _, _, SW, W, W, SW, D, D, _, T, T, T, T, T],
        [B, _, G, B, B, D, _, _, R, _, SW, W, W, SW, D, D, _, T, T, T, T, T],
        [B, _, G, _, _, _, _, _, _, _, _, SW, SW, _, D, D, _, _, T, T, T, _],
        [B, _, G, G, G, G, G, G, G, G, G, G, G, G, D, D, _, _, _, _, _, _],
        [B, _, _, _, _, _, _, _, _, _, D, D, D, D, D, D, D, D, D, D, D, D],
        [B, _, _, _, _, _, _, _, _, _, D, D, D, D, D, D, D, D, D, D, D, D],
        [B, _, _, _, _, _, _, _, _, _, D, D, _, _, _, _, _, _, _, _, _, _],
        [B, _, _, _, _, B, B, D, _, _, D, D, _, _, _, _, _, B, B, D, _, _],
        [B, _, _, _, _, B, B, D, _, _, D, D, _, _, _, _, _, B, B, D, _, _],
        [B, _, G, R, _, _, _, _, _, _, D, D, _, G, R, R, _, _, _, _, R, _],
        [B, _, _, G, _, _, _, _, _, _, D, D, _, _, G, G, _, _, _, _, _, _],
        [B, B, B, B, B, B, B, B, B, B, D, D, B, B, B, B, B, B, B, B, B, B],
    ],
    pointsOfInterest: [
        // On the path between the kennels.
        { id: '59_48_kennel_run', label: 'Kennel Run', col: 14, row: 10, type: 'patrol_point' },
        // Behind the west kennels.
        { id: '59_48_kennels_west', label: 'West Kennels', col: 2, row: 8, type: 'enemySpawn' },
        // In the thicket on the east side.
        { id: '59_48_thicket', label: 'Thicket', col: 19, row: 11, type: 'enemySpawn' },
        // Just inside the south door from the storerooms.
        { id: '59_48_entry_south', label: 'Entry: South', col: 10, row: 19, type: 'generic', tags: ['entry'] },
        // North-east, by the main path down from the archery green: where The Kennels starts.
        { id: '59_48_entry_northeast', label: 'Entry: North-east', col: 17, row: 2, type: 'generic', tags: ['entry'] },
        // On the gravel path north of the kennels.
        { id: '59_48_north_path', label: 'North Path', col: 9, row: 2, type: 'generic' },
        // Kennels 1-3: the crystal at the foot of the run, by the cage gate, and the top of the run.
        ...[0, 1, 2].flatMap((i) => [
            { id: `59_48_kennel_${i + 1}`, label: `Kennel ${i + 1}`, ...hutCrystal(i), type: 'generic' as const },
            { id: `59_48_kennel_${i + 1}_run`, label: `Kennel ${i + 1} Run`, ...hutRun(i), type: 'generic' as const },
        ]),
        // Wolf dens: the other three kennels' runs.
        ...(['northeast', 'southwest', 'southeast'] as const).map((name, i) => ({
            id: `59_48_den_${name}`,
            label: `Wolf Den (${name})`,
            ...hutRun(i + 3),
            type: 'enemySpawn' as const,
            tags: [CASTLE_WOLF_DEN_TAG],
        })),
    ],
    network: {
        nodes: [{ id: '59_48_center', position: { kind: 'gridPoint', col: 14, row: 14 }, tags: ['castle'] }],
        edges: [
            ['59_48_center', '60_48_center'],
        ],
    },
};
