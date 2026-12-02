/**
 * The Castle Courtyard — Chapter 3, second mission. Picks up where The Lonely Castle ends: the party
 * starts on the moat bridge of the castle gate (61_49), with the courtyard (61_48) beyond the gate yard.
 *
 * Four swarm nests are already placed: two in the courtyard's northern corners and one in each gate
 * alcove. Destroying all four wins, and the objective counts them as they fall. At the start a
 * Thornbinder rises once behind the party on the approach south of the moat. One wolf stack rises
 * there every round from the start; from round 2 a second wolf stack and a slime join that wave.
 * Two wolves wait in the entrance corridor, just north of the husk that paces it.
 *
 * Husks — the castle's former residents — are there from the start, still walking their old rounds
 * in the gate yard and courtyard (`sentryPatrol` AI). They ignore the party until hurt or until
 * someone bumps into one, then wake every Husk nearby.
 */

import type { GameEngine } from '../../../game/GameEngine';
import { ObjectiveType } from '../../objectiveTypes';
import { BaseMissionDef, type InitializeGameStateParams } from '../../BaseMissionDef';
import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import type {
    BattleObjectiveDef,
    EnemySpawnDef,
    LevelEvent,
    MissionMapLayout,
    PlayerSpawnPoint,
    SpecialTilePlacement,
} from '../../types';
import { CELL_SIZE, type TerrainGrid } from '../../../terrain/TerrainGrid';
import { ROUND_DURATION } from '../../../game/gameConstants';
import { DarknessLevel } from '../../../game/darknessLevels';
import { castleWallCrystals } from './castle/castleMission';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../specialTileDefs';
import { ENEMY_DARK_WOLF, ENEMY_HUSK, ENEMY_THORNBINDER } from '../../../constants/enemyConstants';
import { SLIME } from '../../../game/units/dark_animals/slime';
import { SWARM_NEST_CHARACTER_ID } from '../../../game/lanternite/swarmNestTick';
import { castleMapPosition } from '../chapter3Map';
import {
    CASTLE_APPROACH_ZONE,
    CASTLE_GATE_SEGMENT_ID,
    MOAT_BRIDGE,
} from '../MapSegments/61_49_castle_gate';
import {
    CASTLE_COURTYARD_SEGMENT_ID,
    COURTYARD_NORTHEAST,
    COURTYARD_NORTHWEST,
} from '../MapSegments/61_48_castle_courtyard';
import {
    cellCentre,
    darknessSpawn,
    onMission,
    SEGMENT_SIZE,
    SWARMLING_STACK_SIZE,
    WOLF_STACK_SIZE,
} from './011_the_lonely_castle';

export const THE_CASTLE_COURTYARD_MISSION_ID = 'the_castle_courtyard';

/** [tileRow][tileCol]: the courtyard above the gate. */
export const THE_CASTLE_COURTYARD_LAYOUT: MissionMapLayout = [
    [{ kind: 'segment', id: CASTLE_COURTYARD_SEGMENT_ID }],
    [{ kind: 'segment', id: CASTLE_GATE_SEGMENT_ID }],
];

const COLS = SEGMENT_SIZE;
const ROWS = SEGMENT_SIZE * 2;

/** Layout slots of the castle segments. */
const COURTYARD_SLOT = { tileCol: 0, tileRow: 0 } as const;
const GATE_SLOT = { tileCol: 0, tileRow: 1 } as const;

/** Middle of the moat bridge, where the party arrives. */
export const BRIDGE_CAMPFIRE_CELL = onMission(GATE_SLOT.tileCol, GATE_SLOT.tileRow, MOAT_BRIDGE);
export const NORTHWEST_NEST_CELL = onMission(COURTYARD_SLOT.tileCol, COURTYARD_SLOT.tileRow, COURTYARD_NORTHWEST);
export const NORTHEAST_NEST_CELL = onMission(COURTYARD_SLOT.tileCol, COURTYARD_SLOT.tileRow, COURTYARD_NORTHEAST);
/** Centre of the west gate alcove (global col 3, row 29). */
export const WEST_ALCOVE_NEST_CELL = onMission(GATE_SLOT.tileCol, GATE_SLOT.tileRow, { col: 3, row: 7 });
/** Centre of the east gate alcove (global col 17, row 29). */
export const EAST_ALCOVE_NEST_CELL = onMission(GATE_SLOT.tileCol, GATE_SLOT.tileRow, { col: 17, row: 7 });
/** Every swarm nest the party has to destroy. */
export const COURTYARD_NEST_CELLS = [
    NORTHWEST_NEST_CELL,
    NORTHEAST_NEST_CELL,
    WEST_ALCOVE_NEST_CELL,
    EAST_ALCOVE_NEST_CELL,
] as const;
/** Denominator on the Destroy Spawners objective. */
export const COURTYARD_SPAWNER_TOTAL = COURTYARD_NEST_CELLS.length;

/** The rest of the 2-wide bridge around its middle, then the road just south of it. */
export const BRIDGE_PLAYER_SPAWN_POINTS: PlayerSpawnPoint[] = [
    { col: BRIDGE_CAMPFIRE_CELL.col + 1, row: BRIDGE_CAMPFIRE_CELL.row },
    { col: BRIDGE_CAMPFIRE_CELL.col, row: BRIDGE_CAMPFIRE_CELL.row - 1 },
    { col: BRIDGE_CAMPFIRE_CELL.col + 1, row: BRIDGE_CAMPFIRE_CELL.row - 1 },
    { col: BRIDGE_CAMPFIRE_CELL.col, row: BRIDGE_CAMPFIRE_CELL.row + 1 },
    { col: BRIDGE_CAMPFIRE_CELL.col + 1, row: BRIDGE_CAMPFIRE_CELL.row + 1 },
    { col: BRIDGE_CAMPFIRE_CELL.col, row: BRIDGE_CAMPFIRE_CELL.row + 2 },
    { col: BRIDGE_CAMPFIRE_CELL.col + 1, row: BRIDGE_CAMPFIRE_CELL.row + 2 },
];

// --- Tuning --------------------------------------------------------------
/** Nests spawn swarmling stacks (tokens of `SWARMLING_STACK_SIZE`); the cap counts tokens. 4 × 2 = 8 swarmlings. */
export const NEST_MAX_SWARMLINGS = 4;
/** Each nest bursts twice per round. */
export const NEST_SPAWN_INTERVAL_SEC = ROUND_DURATION / 2;
/** One stack of 2 per burst: the same 4 swarmlings a round as two lone ones per burst. */
export const NEST_SPAWN_COUNT = 1;
/** One wolf stack rises every round from round 1 (each stack is `WOLF_STACK_SIZE` wolves). */
export const APPROACH_WAVE_OPENING_START_ROUND = 1;
export const APPROACH_WAVE_OPENING_WOLVES = 1;
/** From round 2, a second wolf stack and the slime join, and that pair repeats every round. */
export const APPROACH_WAVE_START_ROUND = 2;
export const APPROACH_WAVE_WOLVES = 1;
/** Slimes that rise with the round-2 approach wave. */
export const APPROACH_WAVE_SLIMES = 1;
/**
 * Two wolves in the gate passage, one cell north of the corridor husk (local row 8).
 * The husk stands on the seam between these columns, between the wolves and the bridge.
 */
export const CORRIDOR_WOLF_CELLS = [
    onMission(GATE_SLOT.tileCol, GATE_SLOT.tileRow, { col: 10, row: 7 }),
    onMission(GATE_SLOT.tileCol, GATE_SLOT.tileRow, { col: 11, row: 7 }),
] as const;

/** A Husk's patrol: it spawns on `from` and paces back and forth to `to` (segment-local cells). */
export interface HuskRoute {
    slot: { tileCol: number; tileRow: number };
    from: { col: number; row: number };
    to: { col: number; row: number };
    /** Further waypoints after `to`. The spawn cell is prepended unless `startAtSpawn` is false. */
    also?: readonly { col: number; row: number }[];
    /** Walk the seam east of `col` — the centre of a 2-wide corridor — instead of cell centres. */
    alongCorridorCenter?: boolean;
    /** Default true. False keeps the spawn cell off the waypoint loop (a start in the middle of a longer route). */
    startAtSpawn?: boolean;
}

/** Where the castle's Husks walk their rounds. One Husk per route. */
export const HUSK_ROUTES: readonly HuskRoute[] = [
    // West alcove: along the building's south face, and along the gate tower (the inner wall).
    { slot: GATE_SLOT, from: { col: 2, row: 5 }, to: { col: 5, row: 5 } },
    { slot: GATE_SLOT, from: { col: 6, row: 6 }, to: { col: 6, row: 8 } },
    // East alcove, the mirror of the west.
    { slot: GATE_SLOT, from: { col: 19, row: 5 }, to: { col: 16, row: 5 } },
    { slot: GATE_SLOT, from: { col: 15, row: 6 }, to: { col: 15, row: 8 } },
    // Entrance corridor: spawn on the centre line near global row 30, and pace the gate passage.
    {
        slot: GATE_SLOT,
        from: { col: 10, row: 8 },
        to: { col: 10, row: 6 },
        also: [{ col: 10, row: 11 }],
        alongCorridorCenter: true,
        startAtSpawn: false,
    },
    // Courtyard: one down each aisle beside the fountain (starting at opposite ends), one along the keep wall.
    { slot: COURTYARD_SLOT, from: { col: 7, row: 19 }, to: { col: 7, row: 4 } },
    { slot: COURTYARD_SLOT, from: { col: 14, row: 4 }, to: { col: 14, row: 19 } },
    { slot: COURTYARD_SLOT, from: { col: 4, row: 5 }, to: { col: 17, row: 5 } },
    // Gaps between the pillars, and between the pillars and the side walls. Scattered, not one in every gap.
    { slot: COURTYARD_SLOT, from: { col: 6, row: 8 }, to: { col: 6, row: 10 } },
    { slot: COURTYARD_SLOT, from: { col: 15, row: 14 }, to: { col: 15, row: 13 } },
    { slot: COURTYARD_SLOT, from: { col: 6, row: 13 }, to: { col: 6, row: 14 } },
    { slot: COURTYARD_SLOT, from: { col: 2, row: 7 }, to: { col: 4, row: 7 } },
    { slot: COURTYARD_SLOT, from: { col: 19, row: 12 }, to: { col: 17, row: 12 } },
    { slot: COURTYARD_SLOT, from: { col: 19, row: 16 }, to: { col: 17, row: 16 } },
];

export const OBJECTIVE_DESTROY_SPAWNERS = 'destroy_spawners';

function swarmNest(cell: { col: number; row: number }): EnemySpawnDef {
    return {
        characterId: SWARM_NEST_CHARACTER_ID,
        name: 'Swarmling Spawner',
        position: cellCentre(cell),
        teamId: 'enemy',
        abilities: [],
        aiSettings: { minRange: 0, maxRange: 0 },
        unitAITreeId: 'lanterniteNestIdle',
        swarmNest: {
            maxSwarmlings: NEST_MAX_SWARMLINGS,
            spawnIntervalSec: NEST_SPAWN_INTERVAL_SEC,
            spawnCount: NEST_SPAWN_COUNT,
            spawnStackSize: SWARMLING_STACK_SIZE,
            spawnAITreeId: 'hunt',
        },
    };
}

export const THE_CASTLE_COURTYARD_LEVEL_EVENTS: LevelEvent[] = [
    // Once only, a Thornbinder rises behind the party, outside the castle south of the moat.
    {
        type: 'spawnWave',
        trigger: { atRound: 1 },
        spawns: [darknessSpawn(ENEMY_THORNBINDER, 1, { spawnZoneId: CASTLE_APPROACH_ZONE.id })],
        emittedMessage: 'Something stirs in the courtyard beyond the gate.',
    },
    // One wolf stack every round from the start, south of the moat.
    {
        type: 'continuousSpawn',
        trigger: { intervalRounds: 1, startRound: APPROACH_WAVE_OPENING_START_ROUND },
        spawns: [
            darknessSpawn(ENEMY_DARK_WOLF, APPROACH_WAVE_OPENING_WOLVES, {
                spawnZoneId: CASTLE_APPROACH_ZONE.id,
                stackSize: WOLF_STACK_SIZE,
            }),
        ],
    },
    // From round 2, a second wolf stack and a slime rise there every round.
    {
        type: 'continuousSpawn',
        trigger: { intervalRounds: 1, startRound: APPROACH_WAVE_START_ROUND },
        spawns: [
            darknessSpawn(ENEMY_DARK_WOLF, APPROACH_WAVE_WOLVES, {
                spawnZoneId: CASTLE_APPROACH_ZONE.id,
                stackSize: WOLF_STACK_SIZE,
            }),
            darknessSpawn(SLIME, APPROACH_WAVE_SLIMES, { spawnZoneId: CASTLE_APPROACH_ZONE.id }),
        ],
    },
    {
        type: 'victoryCheck',
        trigger: { afterRound: 1 },
        conditions: [{ type: 'objectiveCompleted', objectiveId: OBJECTIVE_DESTROY_SPAWNERS }],
    },
];

export const THE_CASTLE_COURTYARD_OBJECTIVES: BattleObjectiveDef[] = [
    {
        id: OBJECTIVE_DESTROY_SPAWNERS,
        objectiveType: ObjectiveType.KillTarget,
        label: chapter3Scripts.the_castle_courtyard.objectives.destroy_spawners,
        progress: {
            type: 'unitsKilled',
            unitCharacterId: SWARM_NEST_CHARACTER_ID,
            total: COURTYARD_SPAWNER_TOTAL,
        },
        toComplete: { type: 'unitDead', unitCharacterId: SWARM_NEST_CHARACTER_ID },
    },
];

export const THE_CASTLE_COURTYARD_SPECIAL_TILES: SpecialTilePlacement[] = [];

/** Wall crystals the greedy spread had on the gate, moved onto the alcove towers. */
export const COURTYARD_MOVED_WALL_CRYSTALS = [
    { from: { col: 1, row: 28 }, to: { col: 7, row: 28 } },
    { from: { col: 17, row: 31 }, to: { col: 14, row: 28 } },
] as const;

/** Extra capturable crystals, in mission-global cells. */
export const COURTYARD_ADDED_WALL_CRYSTALS = [
    { col: 1, row: 12 },
    { col: 20, row: 17 },
    { col: 13, row: 3 },
    { col: 12, row: 28 },
    onMission(GATE_SLOT.tileCol, GATE_SLOT.tileRow, { col: 9, row: 6 }),
    onMission(COURTYARD_SLOT.tileCol, COURTYARD_SLOT.tileRow, { col: 8, row: 3 }),
    onMission(COURTYARD_SLOT.tileCol, COURTYARD_SLOT.tileRow, { col: 20, row: 12 }),
] as const;

/** Gate-mouth crystals that start awake. 61_49 local row 11, cols 9 and 12. */
export const COURTYARD_ALWAYS_LIT_CRYSTALS = [
    onMission(GATE_SLOT.tileCol, GATE_SLOT.tileRow, { col: 9, row: 11 }),
    onMission(GATE_SLOT.tileCol, GATE_SLOT.tileRow, { col: 12, row: 11 }),
] as const;

/**
 * One crystal on each courtyard pillar, on the brick cell that faces the pool.
 * West pillars use their east face; east pillars use their west face.
 */
export const COURTYARD_POOL_COLUMN_LIGHTS = [
    { col: 6, row: 7 },
    { col: 6, row: 12 },
    { col: 6, row: 16 },
    { col: 15, row: 7 },
    { col: 15, row: 12 },
    { col: 15, row: 16 },
] as const;

export const COURTYARD_PINNED_WALL_CRYSTALS = [
    ...COURTYARD_MOVED_WALL_CRYSTALS.map((move) => move.to),
    ...COURTYARD_ADDED_WALL_CRYSTALS,
    ...COURTYARD_POOL_COLUMN_LIGHTS,
];

function cellKey(cell: { col: number; row: number }): string {
    return `${cell.col},${cell.row}`;
}

/** Auto-spread wall crystals, with the mission's pinned crystals forced on and the moved-away cells left dark. */
function courtyardWallCrystals(grid: TerrainGrid): SpecialTilePlacement[] {
    const pinned = COURTYARD_PINNED_WALL_CRYSTALS.map((cell) => ({ ...WALL_CRYSTAL_TILE_DEFAULTS, ...cell }));
    const alwaysLit = COURTYARD_ALWAYS_LIT_CRYSTALS.map((cell) => ({
        ...WALL_CRYSTAL_TILE_DEFAULTS,
        ...cell,
        dormant: false as const,
    }));
    const removed = new Set(COURTYARD_MOVED_WALL_CRYSTALS.map((move) => cellKey(move.from)));
    const reserved = new Set([...COURTYARD_PINNED_WALL_CRYSTALS, ...COURTYARD_ALWAYS_LIT_CRYSTALS].map(cellKey));
    const auto = castleWallCrystals(grid, undefined, [...THE_CASTLE_COURTYARD_SPECIAL_TILES, ...pinned, ...alwaysLit]);
    return [
        ...auto.filter((cell) => !removed.has(cellKey(cell)) && !reserved.has(cellKey(cell))),
        ...pinned,
        ...alwaysLit,
    ];
}

/** World point a Husk walks. Corridor routes use the seam east of the named column. */
function routePoint(route: HuskRoute, cell: { col: number; row: number }): { x: number; y: number } {
    const global = onMission(route.slot.tileCol, route.slot.tileRow, cell);
    const centre = cellCentre(global);
    if (!route.alongCorridorCenter) return centre;
    return { x: (global.col + 1) * CELL_SIZE, y: centre.y };
}

function corridorWolves(): EnemySpawnDef[] {
    return CORRIDOR_WOLF_CELLS.map((cell) => ({
        ...ENEMY_DARK_WOLF,
        position: cellCentre(cell),
    }));
}

function castleHusks(): EnemySpawnDef[] {
    return HUSK_ROUTES.map((route) => ({
        ...ENEMY_HUSK,
        position: routePoint(route, route.from),
        unitAITreeId: 'sentryPatrol',
        sentryPatrol: {
            waypoints: [route.to, ...(route.also ?? [])].map((cell) => routePoint(route, cell)),
            ...(route.startAtSpawn === false ? { startAtSpawn: false } : {}),
            ...(route.alongCorridorCenter ? { exactWaypoints: true } : {}),
        },
    }));
}

export class TheCastleCourtyardMission extends BaseMissionDef {
    static readonly missionId = THE_CASTLE_COURTYARD_MISSION_ID;
    static readonly nameStr = chapter3Scripts.the_castle_courtyard.name;

    campaignId = 'world_of_darkness';
    missionId = TheCastleCourtyardMission.missionId;
    name = TheCastleCourtyardMission.nameStr;
    mapPosition = castleMapPosition(61, 48.5); // the gate / courtyard seam
    missionType = 'battle' as const;
    description = chapter3Scripts.the_castle_courtyard.description;

    mapLayout = THE_CASTLE_COURTYARD_LAYOUT;
    segmentIds = [CASTLE_GATE_SEGMENT_ID, CASTLE_COURTYARD_SEGMENT_ID];

    worldWidth = COLS * CELL_SIZE;
    worldHeight = ROWS * CELL_SIZE;

    enemies: EnemySpawnDef[] = [];
    battleObjectives = THE_CASTLE_COURTYARD_OBJECTIVES;
    levelEvents: LevelEvent[] = THE_CASTLE_COURTYARD_LEVEL_EVENTS;
    specialTiles: SpecialTilePlacement[] = THE_CASTLE_COURTYARD_SPECIAL_TILES;
    playerSpawnPoints: PlayerSpawnPoint[] = BRIDGE_PLAYER_SPAWN_POINTS;

    lightLevelEnabled = true;
    globalLightLevel = DarknessLevel.FULL_DARKNESS;

    override initializeGameState(engine: GameEngine, params: InitializeGameStateParams): void {
        // The nests are there from the start, so the kill objective never sees an empty courtyard.
        this.enemies = [
            ...COURTYARD_NEST_CELLS.map(swarmNest),
            ...castleHusks(),
            ...corridorWolves(),
        ];
        // Dormant wall crystals along the gate and courtyard walls. Two at the gate mouth start lit.
        const grid = params.terrainManager?.grid ?? this.createTerrain();
        this.specialTiles = [
            ...THE_CASTLE_COURTYARD_SPECIAL_TILES,
            ...courtyardWallCrystals(grid),
        ];
        super.initializeGameState(engine, params);
    }
}

export const THE_CASTLE_COURTYARD = new TheCastleCourtyardMission();
