/**
 * The Crossroads - Chapter 3. The crossroads (61_47) and the great hall north of it (61_46).
 *
 * The party starts round a campfire in the middle of the crossing. Two Thornbinders hold the doorway between
 * the two rooms, two wolf stacks wait under the southern trees, and a Snapjaw is rooted in each of the two
 * bushes either side of the north road. A lone wolf rises from the dark every half round. Dormant crystals (heroes
 * wake them by standing near) are set in the tree trunks and either side of the hall's south door, on top of the
 * castle's wall crystals.
 *
 * Objectives, in turn:
 * 1. Enter the great hall: every hero inside the 4x4 middle of the hall (`CROSSROADS_HALL_CENTRE`).
 *    The wolves stop then, and every crystal in the hall flickers on (`CROSSROADS_HALL_LIGHTS_ON`).
 * 2. Survive the horde: husks and swarmlings pour in through the hall's west, north and east doors, a few
 *    clusters per door, the doors one after another (`CROSSROADS_HORDE`, a `spawnSequence`). Done once the
 *    last cluster is in.
 * 3. Eliminate them: kill every enemy left on the map, and that wins.
 *
 * The great hall is furnished with doodads: feast tables on its long tables, the high table, a carpet runner
 * up the aisle and banners on the end walls.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { ENEMY_DARK_WOLF, ENEMY_HUSK, ENEMY_SWARMLING, ENEMY_THORNBINDER } from '../../../constants/enemyConstants';
import { SNAPJAW_ID } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { doodadLine } from '../../../game/doodads/doodadLine';
import { doodadRun, type DoodadRunPieces } from '../../../game/doodads/doodadRun';
import { DOODAD_RUNS, HALL_RUNNER_DOODAD_ID, WALL_BANNER_DOODAD_ID } from '../../../game/doodads/doodadDefs';
import type { DoodadPlacement } from '../../../game/managers/DoodadManager';
import { ObjectiveType } from '../../objectiveTypes';
import { PARTY_RING_OFFSETS } from '../../missionSpawnHelpers';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../specialTileDefs';
import { spawnLanes, spawnSequence } from '../../spawnSequence';
import type { EnemySpawnDef, SpawnRect, SpawnWaveEntry, SpecialTilePlacement } from '../../types';
import { SEGMENT_61_46_GREAT_HALL } from '../MapSegments/castle/61_46_great_hall';
import { SEGMENT_61_47_CROSSROADS } from '../MapSegments/castle/61_47_crossroads';
import {
    castlePoi,
    castlePoiCell,
    castleRoomLayout,
    defineCastleMission,
    type CastleGroundedNodeTreeSpec,
    type CastlePlacedEnemySpec,
    type CastlePoiRef,
} from './castle/castleMission';
import { darknessSpawn, SEGMENT_SIZE, SWARMLING_STACK_SIZE, WOLF_STACK_SIZE } from './castle/castleSpawnPresets';
import type { TriggerDef } from '../../../game/triggers/triggerTypes';
import { ROUND_DURATION } from '../../../game/gameConstants';

export const CASTLE_CROSSROADS_MISSION_ID = 'castle_crossroads';

const SCRIPT = chapter3Scripts.castle_crossroads;

const ROOMS = [SEGMENT_61_46_GREAT_HALL.id, SEGMENT_61_47_CROSSROADS.id];
const LAYOUT = castleRoomLayout(ROOMS);

type Cell = { col: number; row: number };

/** A segment-local cell in the great hall / the crossroads. */
const hall = (id: string, col: number, row: number): CastlePoiRef => ({ id, col, row, room: SEGMENT_61_46_GREAT_HALL.id });
const crossroads = (id: string, col: number, row: number): CastlePoiRef => ({ id, col, row, room: SEGMENT_61_47_CROSSROADS.id });
/** Mission-global cell of a great hall cell (segment-local). */
const inHall = (col: number, row: number): Cell => castlePoiCell(LAYOUT, hall('hall', col, row));

export const CROSSROADS_ENTER_HALL_OBJECTIVE_ID = 'enter_great_hall';
export const CROSSROADS_SURVIVE_HORDE_OBJECTIVE_ID = 'survive_horde';
export const CROSSROADS_ELIMINATE_OBJECTIVE_ID = 'eliminate_them';

// --- Start ----------------------------------------------------------------
/** The middle of the crossing: the campfire, with the party round it. */
const CROSSING = castlePoi(SEGMENT_61_47_CROSSROADS, '61_47_crossing');
export const CROSSROADS_CAMPFIRE_CELL = castlePoiCell(LAYOUT, CROSSING);

export const CROSSROADS_CAMPFIRE: SpecialTilePlacement = {
    defId: 'Campfire',
    ...CROSSROADS_CAMPFIRE_CELL,
    hp: 5,
    maxHp: 5,
    defendPoint: false,
    tags: { destructible: true },
    emitsLight: { lightAmount: 6, radius: 2.5 },
};

/**
 * Dormant crystals set in the crossroads' tree trunks (Rock), so the open ground has lights to wake as well as
 * the walls (whose crystals `defineCastleMission` spreads as usual).
 */
export const CROSSROADS_TREE_CRYSTAL_CELLS: readonly Cell[] = [
    crossroads('tree_nw', 6, 3),
    crossroads('tree_ne', 17, 4),
    crossroads('tree_east', 18, 7),
    crossroads('tree_sw', 4, 16),
    crossroads('tree_se', 17, 16),
    crossroads('tree_south', 14, 18),
].map((poi) => castlePoiCell(LAYOUT, poi));

/** Dormant crystals in the wall either side of the doorway between the crossroads and the great hall. */
export const CROSSROADS_DOOR_CRYSTAL_CELLS: readonly Cell[] = [inHall(8, 21), inHall(13, 21)];

// --- Waiting enemies ------------------------------------------------------
/** The doorway between the crossroads and the great hall (the hall's south door). */
const CHOKEPOINT_THORNBINDERS: readonly CastlePoiRef[] = [hall('door_thornbinder_w', 10, 21), hall('door_thornbinder_e', 11, 21)];
/**
 * Wolf stacks under the southern crossroads trees. (None start by the west and east roads: the half-round wolves
 * soon fill in there.)
 */
const WOLF_STACK_SPOTS: readonly CastlePoiRef[] = [
    crossroads('wolves_sw', 5, 16),
    crossroads('wolves_se', 18, 16),
];
export const CROSSROADS_WOLF_STACKS = WOLF_STACK_SPOTS.length;

export const CROSSROADS_PLACED_ENEMIES: readonly CastlePlacedEnemySpec[] = [
    ...CHOKEPOINT_THORNBINDERS.map((at) => ({ at, template: ENEMY_THORNBINDER })),
    ...WOLF_STACK_SPOTS.map((at) => ({ at, template: ENEMY_DARK_WOLF, stackSize: WOLF_STACK_SIZE })),
];

/** Snapjaws (the Garden's melee node) rooted in the bushes either side of the north road. */
export const CROSSROADS_SNAPJAWS: readonly CastleGroundedNodeTreeSpec[] = [
    crossroads('bush_ne_snapjaw', 15, 3),
    crossroads('bush_nw_snapjaw', 7, 3),
].map((at) => ({ at, layout: [{ key: 'top', kind: SNAPJAW_ID, parent: null, angleDeg: 0, distancePx: 0 }] }));

// --- Wolves until the hall ------------------------------------------------
/** A lone wolf rises from the dark this often (rounds) until the party enters the great hall. */
export const CROSSROADS_WOLF_INTERVAL_ROUNDS = 0.5;

// --- Objective 1: enter the hall -----------------------------------------
/** Top-left cell of the 4x4 middle of the great hall (mission-global). */
export const CROSSROADS_HALL_CENTRE = { ...inHall(9, 9), width: 4, height: 4 };

/** Every crystal still dormant in the great hall's room flickers on over this many seconds once the party is in. */
export const CROSSROADS_HALL_LIGHTS_FLICKER_SECONDS = 1.5;
export const CROSSROADS_HALL_LIGHTS_TRIGGER_ID = 'crossroads_hall_lights_on';
const HALL_TOP_LEFT = inHall(0, 0);

export const CROSSROADS_HALL_LIGHTS_ON: TriggerDef = {
    id: CROSSROADS_HALL_LIGHTS_TRIGGER_ID,
    events: [{ type: 'everyTick' }],
    conditions: [{ type: 'objectiveCompleted', objectiveId: CROSSROADS_ENTER_HALL_OBJECTIVE_ID }],
    actions: [
        {
            type: 'wakeSpecialTiles',
            defId: WALL_CRYSTAL_TILE_DEFAULTS.defId,
            region: { type: 'rect', ...HALL_TOP_LEFT, width: SEGMENT_SIZE, height: SEGMENT_SIZE },
            flickerSeconds: CROSSROADS_HALL_LIGHTS_FLICKER_SECONDS,
        },
    ],
};

// --- Objective 2: the horde -----------------------------------------------
/**
 * Spawn areas at the great hall's west, north and east doors, reaching a few cells into the hall (mission-global):
 * room for a whole door's horde (13 tokens in about a second) while the first clusters are still standing there.
 */
function hallRect(minCol: number, minRow: number, maxCol: number, maxRow: number): SpawnRect {
    const a = inHall(minCol, minRow);
    const b = inHall(maxCol, maxRow);
    return { minCol: a.col, minRow: a.row, maxCol: b.col, maxRow: b.row };
}
export const CROSSROADS_HORDE_DOORS = {
    west: hallRect(0, 8, 6, 11),
    north: hallRect(8, 0, 13, 4),
    east: hallRect(15, 8, 21, 11),
} as const;

/** Rounds between one cluster and the next through the same door. */
export const CROSSROADS_HORDE_CLUSTER_GAP_ROUNDS = 0.24;
export const CROSSROADS_HORDE_CLUSTER_GAP_SECONDS = CROSSROADS_HORDE_CLUSTER_GAP_ROUNDS * ROUND_DURATION;
/**
 * Seconds between one door starting and the next (west, then north, then east): a third of the cluster gap, so
 * clusters arrive at an even pace, turn about from each door.
 */
export const CROSSROADS_HORDE_DOOR_STAGGER_SECONDS = CROSSROADS_HORDE_CLUSTER_GAP_SECONDS / 3;

function horde(template: EnemySpawnDef, count: number, stackSize?: number): SpawnWaveEntry {
    return {
        characterId: template.characterId,
        name: template.name,
        spawnCount: count,
        ...(stackSize != null && stackSize > 1 ? { stackSize } : {}),
        unitAITreeId: template.unitAITreeId,
    };
}

/** What comes through each door, cluster by cluster: it builds up, peaks, then winds down. */
export const CROSSROADS_HORDE_CLUSTERS: readonly (readonly SpawnWaveEntry[])[] = [
    [horde(ENEMY_SWARMLING, 1), horde(ENEMY_HUSK, 1)],
    [horde(ENEMY_SWARMLING, 2), horde(ENEMY_HUSK, 1)],
    [horde(ENEMY_HUSK, 1), horde(ENEMY_SWARMLING, 3, SWARMLING_STACK_SIZE)],
    [horde(ENEMY_SWARMLING, 2)],
    [horde(ENEMY_SWARMLING, 1, SWARMLING_STACK_SIZE)],
];

export const CROSSROADS_HORDE = spawnSequence({
    id: 'crossroads_horde',
    startWhen: [{ type: 'objectiveCompleted', objectiveId: CROSSROADS_ENTER_HALL_OBJECTIVE_ID }],
    beats: spawnLanes(
        [
            { rect: CROSSROADS_HORDE_DOORS.west, offsetSeconds: 0 },
            { rect: CROSSROADS_HORDE_DOORS.north, offsetSeconds: CROSSROADS_HORDE_DOOR_STAGGER_SECONDS },
            { rect: CROSSROADS_HORDE_DOORS.east, offsetSeconds: 2 * CROSSROADS_HORDE_DOOR_STAGGER_SECONDS },
        ],
        CROSSROADS_HORDE_CLUSTERS,
        CROSSROADS_HORDE_CLUSTER_GAP_SECONDS,
    ),
});

// --- Decoration -----------------------------------------------------------
/** The great hall's furnishings (mission-global). Tables sit on the segment's Brick table runs. */
function hallDoodads(): DoodadPlacement[] {
    const line = (defId: string, from: Cell, to: Cell, step?: number) =>
        doodadLine(defId, inHall(from.col, from.row), inHall(to.col, to.row), step);
    const table = (pieces: DoodadRunPieces, from: Cell, to: Cell) =>
        doodadRun(pieces, inHall(from.col, from.row), inHall(to.col, to.row));
    const tables = [4, 7, 14, 17].flatMap((col) => [
        ...table(DOODAD_RUNS.feastTable, { col, row: 4 }, { col, row: 9 }),
        ...table(DOODAD_RUNS.feastTable, { col, row: 12 }, { col, row: 17 }),
    ]);
    return [
        // The carpet runner up the aisle, from the south door to the high table.
        ...line(HALL_RUNNER_DOODAD_ID, { col: 10, row: 3 }, { col: 10, row: 20 }),
        ...tables,
        // The split high table at the north end.
        ...table(DOODAD_RUNS.highTable, { col: 6, row: 2 }, { col: 8, row: 2 }),
        ...table(DOODAD_RUNS.highTable, { col: 13, row: 2 }, { col: 15, row: 2 }),
        // Banners along the north and south walls.
        ...[2, 5, 16, 19].map((col) => ({ defId: WALL_BANNER_DOODAD_ID, ...inHall(col, 0) })),
        ...[3, 6, 15, 18].map((col) => ({ defId: WALL_BANNER_DOODAD_ID, ...inHall(col, 21) })),
    ];
}

export const CASTLE_CROSSROADS = defineCastleMission({
    id: CASTLE_CROSSROADS_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: ROOMS,
    entry: CROSSING,
    // Round the campfire, which keeps the middle cell.
    partySpawnOffsets: PARTY_RING_OFFSETS,
    // The node sits one tile north of the crossroads, on the great hall tile.
    mapNode: { col: 61, row: 46 },
    spawnPreset: 'castle_scripted',
    specialTiles: [
        CROSSROADS_CAMPFIRE,
        ...[...CROSSROADS_TREE_CRYSTAL_CELLS, ...CROSSROADS_DOOR_CRYSTAL_CELLS].map((cell) => ({ ...WALL_CRYSTAL_TILE_DEFAULTS, ...cell, dormant: true })),
    ],
    placedEnemies: CROSSROADS_PLACED_ENEMIES,
    groundedNodeTrees: CROSSROADS_SNAPJAWS,
    doodads: hallDoodads(),
    objectives: [
        {
            id: CROSSROADS_ENTER_HALL_OBJECTIVE_ID,
            objectiveType: ObjectiveType.ReachLocation,
            label: SCRIPT.objectives.enter_hall,
            toComplete: { type: 'allUnitsNearPosition', ...CROSSROADS_HALL_CENTRE },
        },
        {
            id: CROSSROADS_SURVIVE_HORDE_OBJECTIVE_ID,
            objectiveType: ObjectiveType.Survive,
            label: SCRIPT.objectives.survive_horde,
            requiresCompletedId: CROSSROADS_ENTER_HALL_OBJECTIVE_ID,
            toComplete: CROSSROADS_HORDE.finished,
        },
        {
            id: CROSSROADS_ELIMINATE_OBJECTIVE_ID,
            objectiveType: ObjectiveType.EliminateAll,
            label: SCRIPT.objectives.eliminate,
            requiresCompletedId: CROSSROADS_SURVIVE_HORDE_OBJECTIVE_ID,
            toComplete: { type: 'eliminateAllEnemies' },
        },
    ],
    levelEvents: [
        {
            type: 'continuousSpawn',
            trigger: { intervalRounds: CROSSROADS_WOLF_INTERVAL_ROUNDS },
            untilObjective: CROSSROADS_ENTER_HALL_OBJECTIVE_ID,
            spawns: [darknessSpawn(ENEMY_DARK_WOLF, 1)],
        },
    ],
    triggers: [CROSSROADS_HALL_LIGHTS_ON, ...CROSSROADS_HORDE.triggers],
});
