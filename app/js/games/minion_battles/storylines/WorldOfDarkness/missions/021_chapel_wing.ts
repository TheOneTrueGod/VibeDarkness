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
import {
    ALTAR_DOODAD_ID,
    CANDLE_STAND_DOODAD_ID,
    CHAPEL_EMBLEM_DOODAD_ID,
    HALL_RUNNER_DOODAD_ID,
} from '../../../game/doodads/doodadDefs';
import { pewDoodads } from '../../../game/doodads/pew';
import type { DoodadPlacement } from '../../../game/managers/DoodadManager';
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

/** The chapel's centre line: the aisle's middle row, which everything in the chapel mirrors across. */
export const CHAPEL_AXIS_ROW = 10;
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
export const CHAPEL_CROSS_CORNER_CELLS: readonly Cell[] = mirrored([
    inAltarRoom(6, CHAPEL_AXIS_ROW - 2),
    inAltarRoom(9, CHAPEL_AXIS_ROW - 2),
]);

/** The Corrupted Crystal before the altar; purifying it starts the ambush. */
export const CHAPEL_ALTAR_CRYSTAL_CELL: Cell = inAltarRoom(15, CHAPEL_AXIS_ROW);

/** Where the purify objective's exclamation mark stands: one tile east of the corrupted crystal. */
export const CHAPEL_PURIFY_MARKER_CELL: Cell = { col: CHAPEL_ALTAR_CRYSTAL_CELL.col + 1, row: CHAPEL_ALTAR_CRYSTAL_CELL.row };

/** Top-left cell of the 3x3 Brick altar block. */
export const CHAPEL_ALTAR_TOP_LEFT: Cell = inAltarRoom(16, CHAPEL_AXIS_ROW - 1);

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
/** Pew columns (mission-global): six in the nave and two in the altar room, each 3 tiles deep either side of the aisle. */
const PEW_COLS = [9, 11, 13, 15, 17, 19].map((c) => inNave(c, 0).col).concat([1, 3].map((c) => inAltarRoom(c, 0).col));
const PEW_ROWS = [6, 7, 8, 12, 13, 14];
export const CHAPEL_PEW_CELLS: readonly Cell[] = PEW_COLS.flatMap((col) => PEW_ROWS.map((row) => ({ col, row })));
/** Each pew backs onto the chapel wall and is capped at its end facing the aisle. */
const chapelPews = (): DoodadPlacement[] =>
    PEW_COLS.flatMap((col) => [...pewDoodads(col, 6, 8, { south: true }), ...pewDoodads(col, 12, 14, { north: true })]);

/** Centre of the cross: the rose inlay's top-left (2x2, shifted half a row to sit on the aisle's middle). */
export const CHAPEL_CROSS_CENTRE: Cell = inAltarRoom(7, CHAPEL_AXIS_ROW - 1);
/** Where the onslaught objective's exclamation mark stands: the middle of the rose inlay, the heart of the open cross. */
export const CHAPEL_ONSLAUGHT_MARKER_POINT = {
    x: cellCentre({ col: CHAPEL_CROSS_CENTRE.col, row: CHAPEL_AXIS_ROW }).x + CELL_SIZE / 2,
    y: cellCentre({ col: CHAPEL_CROSS_CENTRE.col, row: CHAPEL_AXIS_ROW }).y,
};

/** Aisle carpet: from inside the west door to the foot of the dais, round the inlay; these columns are worn through. */
const AISLE_FIRST_COL = inNave(7, 0).col;
const AISLE_LAST_COL = inAltarRoom(13, 0).col;
export const CHAPEL_AISLE_CARPET_GAPS: readonly number[] = [8, 12, 13, 18, 24, 33];
/** Transept carpet rows (cols of the cross centre, top-left col); these rows are worn through. */
const TRANSEPT_ROWS = [4, 5, 6, 7, 8, 12, 13, 14, 15, 16];
export const CHAPEL_TRANSEPT_CARPET_GAPS: readonly number[] = [6, 13, 16];
/** Dais carpet: a 2-wide strip across the dais before the altar. */
const DAIS_COL = inAltarRoom(14, 0).col;
const DAIS_ROWS = [8, 9, 10, 11, 12];
export const CHAPEL_DAIS_CARPET_GAPS: readonly number[] = [12];

/** Candle stands at the four corners of the cross and either side of the dais. */
export const CHAPEL_CANDLE_STAND_CELLS: readonly Cell[] = [
    ...CHAPEL_CROSS_CORNER_CELLS,
    ...mirrored([inAltarRoom(14, CHAPEL_AXIS_ROW - 3)]),
];

function chapelDoodads(): DoodadPlacement[] {
    const inlayCols = new Set([CHAPEL_CROSS_CENTRE.col, CHAPEL_CROSS_CENTRE.col + 1]);
    const aisle: DoodadPlacement[] = [];
    for (let col = AISLE_FIRST_COL; col <= AISLE_LAST_COL; col++) {
        if (inlayCols.has(col) || CHAPEL_AISLE_CARPET_GAPS.includes(col)) continue;
        // Turned to run along the aisle (1 col x 2 rows), shifted half a row to sit centred on the middle row.
        aisle.push({ defId: HALL_RUNNER_DOODAD_ID, col, row: CHAPEL_AXIS_ROW - 1, rotation: 90, offset: { cols: 0, rows: 0.5 } });
    }
    const transept = TRANSEPT_ROWS.filter((row) => !CHAPEL_TRANSEPT_CARPET_GAPS.includes(row)).map((row) => ({
        defId: HALL_RUNNER_DOODAD_ID,
        col: CHAPEL_CROSS_CENTRE.col,
        row,
    }));
    const dais = DAIS_ROWS.filter((row) => !CHAPEL_DAIS_CARPET_GAPS.includes(row)).map((row) => ({
        defId: HALL_RUNNER_DOODAD_ID,
        col: DAIS_COL,
        row,
    }));
    return [
        ...chapelPews(),
        { defId: ALTAR_DOODAD_ID, ...CHAPEL_ALTAR_TOP_LEFT },
        ...aisle,
        ...transept,
        ...dais,
        { defId: CHAPEL_EMBLEM_DOODAD_ID, ...CHAPEL_CROSS_CENTRE, offset: { cols: 0, rows: 0.5 } },
        ...CHAPEL_CANDLE_STAND_CELLS.map((c) => ({ defId: CANDLE_STAND_DOODAD_ID, ...c })),
    ];
}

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
    doodads: chapelDoodads(),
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
