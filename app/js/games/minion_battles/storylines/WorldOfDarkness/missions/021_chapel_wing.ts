/**
 * The Chapel Wing - Chapter 3. From the great hall's east door (reached from the crossroads) into the chapel
 * yard (62_46 nave, 63_46 altar), the first mission of the wizard tower branch.
 *
 * The party comes in at the nave's west door, lit by two crystals in its jambs. The pew ends beside the aisle hold
 * dormant crystals, as do the candle stands at the corners of the cross (heroes wake them by standing near). Wolf stacks sleep in the gaps between the pews
 * (`CHAPEL_PEW_WOLVES`, sentries that wake when a hero comes close), and two lone wolves rise from the dark every
 * half round until the chapel is purified (`CHAPEL_WOLF_STREAM`).
 *
 * Objectives, in turn:
 * 1. Purify the chapel: hold the Corrupted Crystal before the altar for a round (as in The Kennels). An
 *    exclamation mark stands one tile east of it.
 * 2. The ambush, the moment it is purified (`CHAPEL_AMBUSH`):
 *    - every lit wall crystal flickers off, and none can be woken again (`extinguishSpecialTiles` with `lock`);
 *    - the purified crystal becomes a cave Crystal giving DayLight over a small area round the altar
 *      (`CHAPEL_ALTAR_CRYSTAL_CONVERSION`);
 *    - the two crystals flanking the altar, locked until now, flicker on with a wide FireLight;
 *    - the onslaught (`CHAPEL_ONSLAUGHT`) pours out of three spawn boxes (north transept, south transept, the
 *      west arm of the cross), a token every 0.2 s somewhere: a slime, swarmlings around a lone husk, two wolf
 *      packs and a slime, then one more husk from the north and south boxes. "Survive the onslaught (n/total)" counts them killed.
 * 3. Leave through the gap in the north wall above the north transept, once the onslaught is dead.
 *
 * The chapel is furnished with doodads: pews, the altar, a worn carpet up the aisle, the transept and the dais,
 * a rose inlay at the centre of the cross, and candle stands.
 */

import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { ENEMY_DARK_WOLF, ENEMY_HUSK, ENEMY_SWARMLING, SLIME } from '../../../constants/enemyConstants';
import type { TriggerDef } from '../../../game/triggers/triggerTypes';
import { UnitTag } from '../../../game/units/unitTag';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { ObjectiveType } from '../../objectiveTypes';
import {
    CORRUPTED_CRYSTAL_TILE_DEFAULTS,
    WALL_CRYSTAL_LIGHT_AMOUNT,
    WALL_CRYSTAL_TILE_DEFAULTS,
} from '../../specialTileDefs';
import { spawnLanes, spawnSequence, type SpawnSequenceBeat } from '../../spawnSequence';
import type {
    EnemySpawnDef,
    LevelEventContinuousSpawn,
    LevelEventConvertSpecialTile,
    SpawnRect,
    SpawnWaveEntry,
    SpecialTilePlacement,
} from '../../types';
import { SEGMENT_62_46_CHAPEL_NAVE } from '../MapSegments/castle/62_46_chapel_nave';
import { SEGMENT_63_46_CHAPEL_ALTAR } from '../MapSegments/castle/63_46_chapel_altar';
import {
    castlePoi,
    castlePoiCell,
    castleRoomLayout,
    defineCastleMission,
    type CastlePlacedEnemySpec,
} from './castle/castleMission';
import { cellCentre, darknessSpawn, SWARMLING_STACK_SIZE, WOLF_STACK_SIZE } from './castle/castleSpawnPresets';
import {
    CHAPEL_ALTAR_BLOCK,
    CHAPEL_AXIS_ROW,
    CHAPEL_CROSS_CORNERS,
    CHAPEL_CROSS_MIDDLE,
    chapelDoodads,
    chapelPewCells,
} from './castle/roomDoodads';

export { CHAPEL_AXIS_ROW };

export const CHAPEL_WING_MISSION_ID = 'chapel_wing';

const SCRIPT = chapter3Scripts.chapel_wing;

const ROOMS = [SEGMENT_62_46_CHAPEL_NAVE.id, SEGMENT_63_46_CHAPEL_ALTAR.id];
const LAYOUT = castleRoomLayout(ROOMS);

type Cell = { col: number; row: number };

/** Mission-global cell of a nave cell (segment-local). */
const inNave = (col: number, row: number): Cell =>
    castlePoiCell(LAYOUT, { id: 'nave', col, row, room: SEGMENT_62_46_CHAPEL_NAVE.id });
/** Mission-global cell of an altar-room cell (segment-local). */
const inAltarRoom = (col: number, row: number): Cell =>
    castlePoiCell(LAYOUT, { id: 'altar', col, row, room: SEGMENT_63_46_CHAPEL_ALTAR.id });

/** Where the two chapel rooms start on this mission's map. */
const NAVE_TOP_LEFT = inNave(0, 0);
const ALTAR_ROOM_TOP_LEFT = inAltarRoom(0, 0);

/** A cell and its mirror across the aisle (the cell itself when it is on the axis). */
const mirrored = (cells: readonly Cell[]): Cell[] =>
    cells.flatMap((c) => (c.row === CHAPEL_AXIS_ROW ? [c] : [c, { col: c.col, row: 2 * CHAPEL_AXIS_ROW - c.row }]));

export const CHAPEL_PURIFY_OBJECTIVE_ID = 'purify_chapel';
export const CHAPEL_ONSLAUGHT_OBJECTIVE_ID = 'survive_onslaught';

// --- Crystals -------------------------------------------------------------
/**
 * Lit wall crystals in the jambs of the west door, either side of the opening, so their light falls on the
 * party's spawn just inside it (set deeper in the wall, the stone hid it).
 */
export const CHAPEL_ENTRY_CRYSTAL_CELLS: readonly Cell[] = mirrored([inNave(0, CHAPEL_AXIS_ROW - 2)]);

/**
 * Dormant crystals set in the pew ends beside the aisle (the pew row nearest it), mirrored across the aisle, so
 * the party can wake them from the aisle without threading the pews.
 */
export const CHAPEL_PEW_CRYSTAL_CELLS: readonly Cell[] = mirrored(
    [inNave(9, 0), inNave(13, 0), inNave(17, 0), inAltarRoom(3, 0)].map((c) => ({ col: c.col, row: CHAPEL_AXIS_ROW - 2 })),
);

/** The four corners of the chapel's cross: a candle stand on each, with a dormant crystal set in it. */
export const CHAPEL_CROSS_CORNER_CELLS: readonly Cell[] = CHAPEL_CROSS_CORNERS.map((c) => inAltarRoom(c.col, c.row));

/** The Corrupted Crystal before the altar; purifying it starts the ambush. */
export const CHAPEL_ALTAR_CRYSTAL_CELL: Cell = inAltarRoom(15, CHAPEL_AXIS_ROW);

/** Where the purify objective's exclamation mark stands: one tile east of the corrupted crystal. */
export const CHAPEL_PURIFY_MARKER_CELL: Cell = { col: CHAPEL_ALTAR_CRYSTAL_CELL.col + 1, row: CHAPEL_ALTAR_CRYSTAL_CELL.row };

/** Top-left cell of the 3x3 Brick altar block. */
export const CHAPEL_ALTAR_TOP_LEFT: Cell = inAltarRoom(CHAPEL_ALTAR_BLOCK.col, CHAPEL_ALTAR_BLOCK.row);

/** Crystals either side of the altar: locked dark until the ambush, then lit with a wide FireLight. */
export const CHAPEL_ALTAR_FLANK_CELLS: readonly Cell[] = mirrored([inAltarRoom(17, CHAPEL_AXIS_ROW - 2)]);
/** FireLight radius of the altar flank crystals (a wall crystal's is `WALL_CRYSTAL_LIGHT_RADIUS`). */
export const CHAPEL_ALTAR_FLANK_LIGHT_RADIUS = 5;

/** DayLight of the purified altar crystal: it hurts dark creatures, but only right round the altar. */
export const CHAPEL_ALTAR_DAYLIGHT_AMOUNT = 6;
/** Tiles (rounded Euclidean) of full DayLight round the purified crystal: about a 5x5 area. */
export const CHAPEL_ALTAR_DAYLIGHT_RADIUS = 2;

const WALL_CRYSTAL = (cell: Cell, dormant: boolean): SpecialTilePlacement => ({ ...WALL_CRYSTAL_TILE_DEFAULTS, ...cell, dormant });

const CHAPEL_SPECIAL_TILES: SpecialTilePlacement[] = [
    ...CHAPEL_ENTRY_CRYSTAL_CELLS.map((c) => WALL_CRYSTAL(c, false)),
    ...CHAPEL_PEW_CRYSTAL_CELLS.map((c) => WALL_CRYSTAL(c, true)),
    ...CHAPEL_CROSS_CORNER_CELLS.map((c) => WALL_CRYSTAL(c, true)),
    { ...CORRUPTED_CRYSTAL_TILE_DEFAULTS, ...CHAPEL_ALTAR_CRYSTAL_CELL },
    ...CHAPEL_ALTAR_FLANK_CELLS.map((c) => ({
        ...WALL_CRYSTAL(c, true),
        emitsLight: { lightAmount: WALL_CRYSTAL_LIGHT_AMOUNT, radius: CHAPEL_ALTAR_FLANK_LIGHT_RADIUS, lightType: 'FireLight' as const },
        activationLocked: true,
    })),
];

// --- Wolves ---------------------------------------------------------------
/** Rounds between wolves rising from the dark until the chapel is purified. */
export const CHAPEL_WOLF_STREAM_INTERVAL_ROUNDS = 0.5;
/** Lone wolves (one-creature tokens) rising each time. */
export const CHAPEL_WOLF_STREAM_COUNT = 2;

/** The passive stream: lone wolves from the dark every half round, stopping once the defence starts. */
export const CHAPEL_WOLF_STREAM: LevelEventContinuousSpawn = {
    type: 'continuousSpawn',
    trigger: { intervalRounds: CHAPEL_WOLF_STREAM_INTERVAL_ROUNDS },
    untilObjective: CHAPEL_PURIFY_OBJECTIVE_ID,
    spawns: [darknessSpawn(ENEMY_DARK_WOLF, CHAPEL_WOLF_STREAM_COUNT)],
};

/**
 * Wolf stacks asleep in the gaps between the pews (`sentryPatrol` with no route: they stand guard). A hero who
 * comes close, is seen, bumps or hurts one wakes it for good, and it wakes the sleepers round it.
 */
export const CHAPEL_PEW_WOLF_CELLS: readonly Cell[] = [inNave(12, 7), inNave(16, 13), inNave(20, 6), inAltarRoom(2, 12)];
export const CHAPEL_PEW_WOLVES: readonly CastlePlacedEnemySpec[] = CHAPEL_PEW_WOLF_CELLS.map((c, i) => ({
    // The cells are mission-global; the nave is the top-left room, so its local frame is the mission's.
    at: { id: `chapel_pew_wolf_${i}`, ...c, room: SEGMENT_62_46_CHAPEL_NAVE.id },
    template: { ...ENEMY_DARK_WOLF, unitAITreeId: 'sentryPatrol', sentryPatrol: { waypoints: [] } },
    stackSize: WOLF_STACK_SIZE,
}));

// --- The ambush -----------------------------------------------------------
export const CHAPEL_AMBUSH_TRIGGER_ID = 'chapel_ambush';
/** Seconds over which every lit wall crystal stutters out. */
export const CHAPEL_LIGHTS_OUT_FLICKER_SECONDS = 1.5;
/** Seconds over which the altar flank crystals flicker on. */
export const CHAPEL_ALTAR_LIGHTS_FLICKER_SECONDS = 0.5;

const flankRows = CHAPEL_ALTAR_FLANK_CELLS.map((c) => c.row);
const flankCols = CHAPEL_ALTAR_FLANK_CELLS.map((c) => c.col);
/** Just the two flank crystals. */
const ALTAR_FLANK_REGION = {
    type: 'rect' as const,
    col: Math.min(...flankCols),
    row: Math.min(...flankRows),
    width: Math.max(...flankCols) - Math.min(...flankCols) + 1,
    height: Math.max(...flankRows) - Math.min(...flankRows) + 1,
};

/** Fires the first tick the altar is purified: every wall crystal goes dark for good, then the altar's come on. */
export const CHAPEL_AMBUSH: TriggerDef = {
    id: CHAPEL_AMBUSH_TRIGGER_ID,
    events: [{ type: 'everyTick' }],
    conditions: [{ type: 'objectiveCompleted', objectiveId: CHAPEL_PURIFY_OBJECTIVE_ID }],
    actions: [
        {
            type: 'extinguishSpecialTiles',
            defId: WALL_CRYSTAL_TILE_DEFAULTS.defId,
            flickerSeconds: CHAPEL_LIGHTS_OUT_FLICKER_SECONDS,
            lock: true,
        },
        // The wake still lights locked tiles: the lock only stops proximity activation.
        {
            type: 'wakeSpecialTiles',
            defId: WALL_CRYSTAL_TILE_DEFAULTS.defId,
            region: ALTAR_FLANK_REGION,
            flickerSeconds: CHAPEL_ALTAR_LIGHTS_FLICKER_SECONDS,
        },
    ],
};

/** The purified crystal becomes a cave Crystal with a small DayLight, as the purify objective completes. */
export const CHAPEL_ALTAR_CRYSTAL_CONVERSION: LevelEventConvertSpecialTile = {
    type: 'convertSpecialTile',
    trigger: { atRound: 1 },
    afterObjective: CHAPEL_PURIFY_OBJECTIVE_ID,
    ...CHAPEL_ALTAR_CRYSTAL_CELL,
    replacementDefId: 'Crystal',
    replacementTile: {
        hp: 1,
        maxHp: 1,
        emitsLight: { lightAmount: CHAPEL_ALTAR_DAYLIGHT_AMOUNT, radius: CHAPEL_ALTAR_DAYLIGHT_RADIUS, lightType: 'DayLight' },
    },
};

// --- The onslaught --------------------------------------------------------
function altarRect(minCol: number, minRow: number, maxCol: number, maxRow: number): SpawnRect {
    const a = inAltarRoom(minCol, minRow);
    const b = inAltarRoom(maxCol, maxRow);
    return { minCol: a.col, minRow: a.row, maxCol: b.col, maxRow: b.row };
}

/** Where the onslaught rises (mission-global): outside both transept doors and in the west arm of the cross. */
export const CHAPEL_ONSLAUGHT_BOXES = {
    north: altarRect(5, 1, 10, 2),
    south: altarRect(5, 18, 10, 20),
    west: altarRect(0, 9, 4, 11),
} as const;

/** Seconds between one cluster and the next from the same box. */
export const CHAPEL_ONSLAUGHT_CLUSTER_GAP_SECONDS = 0.6;
/** Seconds between the boxes' turns (north, south, west): with three boxes, a token every 0.2 s somewhere. */
export const CHAPEL_ONSLAUGHT_BOX_STAGGER_SECONDS = CHAPEL_ONSLAUGHT_CLUSTER_GAP_SECONDS / 3;
/** Creatures per slime token. */
export const CHAPEL_SLIME_STACK_SIZE = 2;

function onslaughtToken(template: EnemySpawnDef, stackSize = 1): SpawnWaveEntry {
    return {
        characterId: template.characterId,
        name: template.name,
        spawnCount: 1,
        ...(stackSize > 1 ? { stackSize } : {}),
        unitAITreeId: template.unitAITreeId,
        unitTags: [UnitTag.ObjectiveTarget],
    };
}

/**
 * What comes out of every box, one token a cluster: a slime, a swarmling, a lone husk, another swarmling, then two
 * wolf packs, and a last slime.
 */
export const CHAPEL_ONSLAUGHT_CLUSTERS: readonly (readonly SpawnWaveEntry[])[] = [
    [onslaughtToken(SLIME, CHAPEL_SLIME_STACK_SIZE)],
    [onslaughtToken(ENEMY_SWARMLING, SWARMLING_STACK_SIZE)],
    [onslaughtToken(ENEMY_HUSK)],
    [onslaughtToken(ENEMY_SWARMLING, SWARMLING_STACK_SIZE)],
    [onslaughtToken(ENEMY_DARK_WOLF, WOLF_STACK_SIZE)],
    [onslaughtToken(ENEMY_DARK_WOLF, WOLF_STACK_SIZE)],
    [onslaughtToken(SLIME, CHAPEL_SLIME_STACK_SIZE)],
];
/** The last cluster, from the north and south boxes only. */
export const CHAPEL_ONSLAUGHT_HUSK_CLUSTER: readonly SpawnWaveEntry[] = [onslaughtToken(ENEMY_HUSK)];

const LANES = [
    { rect: CHAPEL_ONSLAUGHT_BOXES.north, offsetSeconds: 0 },
    { rect: CHAPEL_ONSLAUGHT_BOXES.south, offsetSeconds: CHAPEL_ONSLAUGHT_BOX_STAGGER_SECONDS },
    { rect: CHAPEL_ONSLAUGHT_BOXES.west, offsetSeconds: 2 * CHAPEL_ONSLAUGHT_BOX_STAGGER_SECONDS },
];
const HUSK_START_SECONDS = CHAPEL_ONSLAUGHT_CLUSTERS.length * CHAPEL_ONSLAUGHT_CLUSTER_GAP_SECONDS;

const ONSLAUGHT_BEATS: SpawnSequenceBeat[] = [
    ...spawnLanes(LANES, CHAPEL_ONSLAUGHT_CLUSTERS, CHAPEL_ONSLAUGHT_CLUSTER_GAP_SECONDS),
    ...spawnLanes(
        LANES.filter((l) => l.rect !== CHAPEL_ONSLAUGHT_BOXES.west).map((l) => ({ ...l, offsetSeconds: l.offsetSeconds + HUSK_START_SECONDS })),
        [CHAPEL_ONSLAUGHT_HUSK_CLUSTER],
        CHAPEL_ONSLAUGHT_CLUSTER_GAP_SECONDS,
    ),
];

/** Tokens in the whole onslaught (each a unit, or a unit stack): what "Survive the onslaught" counts. */
export const CHAPEL_ONSLAUGHT_TOTAL = ONSLAUGHT_BEATS.reduce(
    (n, beat) => n + beat.spawns.reduce((m, s) => m + (s.spawnCount ?? 1), 0),
    0,
);

export const CHAPEL_ONSLAUGHT = spawnSequence({
    id: 'chapel_onslaught',
    startWhen: [{ type: 'objectiveCompleted', objectiveId: CHAPEL_PURIFY_OBJECTIVE_ID }],
    beats: ONSLAUGHT_BEATS,
});

// --- Decoration -----------------------------------------------------------
/** The furniture itself is `castle/roomDoodads.ts`: The Last Light is set in the same chapel. */
export const CHAPEL_PEW_CELLS: readonly Cell[] = chapelPewCells(NAVE_TOP_LEFT, ALTAR_ROOM_TOP_LEFT);

/** Centre of the cross (the rose inlay). */
export const CHAPEL_CROSS_CENTRE: Cell = inAltarRoom(CHAPEL_CROSS_MIDDLE.col, CHAPEL_CROSS_MIDDLE.row);
/** Where the onslaught objective's exclamation mark stands: the middle of the rose inlay, the heart of the open cross. */
export const CHAPEL_ONSLAUGHT_MARKER_POINT = {
    x: cellCentre({ col: CHAPEL_CROSS_CENTRE.col, row: CHAPEL_AXIS_ROW }).x + CELL_SIZE / 2,
    y: cellCentre({ col: CHAPEL_CROSS_CENTRE.col, row: CHAPEL_AXIS_ROW }).y,
};

export const CHAPEL_WING = defineCastleMission({
    id: CHAPEL_WING_MISSION_ID,
    name: SCRIPT.name,
    description: SCRIPT.description,
    preMissionStory: SCRIPT.preMissionStory,
    rooms: ROOMS,
    entry: castlePoi(SEGMENT_62_46_CHAPEL_NAVE, '62_46_entry_west'),
    exit: castlePoi(SEGMENT_63_46_CHAPEL_ALTAR, '63_46_exit_north'),
    exitLabel: SCRIPT.objectives.reach_exit,
    exitAfterObjective: CHAPEL_ONSLAUGHT_OBJECTIVE_ID,
    // No preset waves or opening: the mission brings its own wolf stream and the sleeping wolves in the pews.
    spawnPreset: 'castle_scripted',
    wallCrystals: false,
    specialTiles: CHAPEL_SPECIAL_TILES,
    doodads: chapelDoodads(NAVE_TOP_LEFT, ALTAR_ROOM_TOP_LEFT),
    placedEnemies: CHAPEL_PEW_WOLVES,
    objectives: [
        {
            id: CHAPEL_PURIFY_OBJECTIVE_ID,
            objectiveType: ObjectiveType.Activate,
            label: SCRIPT.objectives.purify_chapel,
            toComplete: { type: 'allSpecialTilesActive', defId: CORRUPTED_CRYSTAL_TILE_DEFAULTS.defId },
            showObjectiveMarker: { enable: true, target: { type: 'position', ...cellCentre(CHAPEL_PURIFY_MARKER_CELL) }, showOffscreen: true },
        },
        {
            id: CHAPEL_ONSLAUGHT_OBJECTIVE_ID,
            objectiveType: ObjectiveType.Survive,
            label: SCRIPT.objectives.survive_onslaught,
            requiresCompletedId: CHAPEL_PURIFY_OBJECTIVE_ID,
            progress: { type: 'unitsWithTagKilled', tag: UnitTag.ObjectiveTarget, total: CHAPEL_ONSLAUGHT_TOTAL },
            toComplete: { type: 'objectiveProgressAtLeast', objectiveId: CHAPEL_ONSLAUGHT_OBJECTIVE_ID, fraction: 1 },
            showObjectiveMarker: { enable: true, target: { type: 'position', ...CHAPEL_ONSLAUGHT_MARKER_POINT }, showOffscreen: true },
        },
    ],
    levelEvents: [CHAPEL_WOLF_STREAM, CHAPEL_ALTAR_CRYSTAL_CONVERSION],
    triggers: [CHAPEL_AMBUSH, ...CHAPEL_ONSLAUGHT.triggers],
});
