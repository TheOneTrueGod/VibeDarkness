/**
 * defineCastleMission - one preset for every chapter 3 castle mission.
 *
 * A castle mission names its rooms (segment ids whose `{col}_{row}_` prefix is the world-grid
 * address), where the party comes in, and optionally where it leaves, a boss and extra objectives.
 * Everything else is derived:
 *
 * - `mapLayout` from the room addresses (north-west room top left, `null` for gaps), `segmentIds`
 *   and the world size;
 * - the party's spawn: a 4x2 block of open, reachable cells at the entry (or `partySpawnOffsets`);
 * - a reach-the-exit objective, extra reach objectives, the boss's objective, and one victory check
 *   that needs all of them (plus `victoryAlsoRequires`);
 * - spawn cadence from a `castleSpawnPresets` preset (waves stop when the exit is reached) and its
 *   opening enemies at the rooms' `enemySpawn` POIs;
 * - dormant wall crystals spread along the walls (`CASTLE_WALL_CRYSTAL_SPOTS`, placed from the
 *   composed terrain at battle start; heroes wake them by standing near);
 * - placed enemies (`placedEnemies`): enemies waiting at fixed POI cells, alongside the preset's opening;
 * - grounded Garden node trees (`groundedNodeTrees`): Thornspitters, Pod Mortars and the like rooted in the ground
 *   at POIs and grown at battle start, as ordinary enemies for tag-based objectives (no Garden Heart);
 * - full darkness, and the Mission Map position (the centre of the rooms, or `mapNode`; none for
 *   `mapNode: null`, as quest missions use).
 *
 * POIs are passed as `CastlePoiRef`s (use `castlePoi` to pick one off a segment). Their room comes
 * from `room`, or else from the `{col}_{row}_` prefix of the POI id, so mission objectives resolve
 * without the segment registry (missions are built at import time, before segments register).
 */

import type { GameEngine } from '../../../../game/GameEngine';
import { BaseMissionDef, type InitializeGameStateParams, type MissionTerrainOverride } from '../../../BaseMissionDef';
import { ObjectiveType } from '../../../objectiveTypes';
import type {
    BattleObjectiveDef,
    EnemySpawnDef,
    LevelEvent,
    MissionMapLayout,
    MissionType,
    PlayerSpawnPoint,
    SpecialTilePlacement,
    VictoryCondition,
} from '../../../types';
import type { PostMissionStoryDef, PreMissionStoryDef } from '../../../storyTypes';
import type { TriggerDef } from '../../../../game/triggers/triggerTypes';
import type { DoodadPlacement } from '../../../../game/managers/DoodadManager';
import type { DirectorConfig } from '../../../../game/directors/directorConfig';
import { growGroundedGardenTree, type GardenGrowContext } from '../../../../game/gardenHeart/growGardenTree';
import type { GardenNodeSpec } from '../../../../game/gardenHeart/gardenTreeLayouts';
import type { GroundStemDeath } from '../../../../game/units/components/nodeTree';
import type { MapSegmentPOI } from '../../../../terrain/segmentSchema';
import { CELL_SIZE, type TerrainGrid } from '../../../../terrain/TerrainGrid';
import { DarknessLevel } from '../../../../game/darknessLevels';
import { setBattleVariable } from '../../../../game/battleVariables';
import { openCellsNear, PARTY_BLOCK_OFFSETS } from '../../../missionSpawnHelpers';
import { getSpecialTileDef, WALL_CRYSTAL_LIGHT_RADIUS, WALL_CRYSTAL_TILE_DEFAULTS } from '../../../specialTileDefs';
import { wallLightSpots, type WallLightSpotOptions } from '../../../../terrain/mapTools/wallLightSpots';
import { castleCellMapPosition, castleMapPosition } from '../../chapter3Map';
import { placeholderBossSetup, type CastleBossSetup } from './castleBosses';
import {
    CASTLE_SPAWN_PRESETS,
    castleOpeningEnemies,
    castlePresetLevelEvents,
    cellCentre,
    SEGMENT_SIZE,
    type CastleSpawnPresetDef,
    type CastleSpawnPresetId,
} from './castleSpawnPresets';

type GridCell = { col: number; row: number };

/** A POI in one of the mission's rooms: segment-local `col` / `row`. */
export interface CastlePoiRef {
    id: string;
    col: number;
    row: number;
    /** Segment id of the room it is in. Omit when the POI id starts with the room's `{col}_{row}_`. */
    room?: string;
}

/** Reach-a-place objective: every living hero within `CASTLE_REACH_RADIUS_TILES` of `reach`. */
export interface CastleReachObjectiveSpec {
    id: string;
    label: string;
    reach: CastlePoiRef;
}

export type CastleObjectiveSpec = CastleReachObjectiveSpec | BattleObjectiveDef;

export type CastleBossSpec =
    /** PLACEHOLDER BOSS: an Alpha Wolf at `poi`; its escort is the spawn preset's opening. */
    | { kind: 'placeholder'; poi: CastlePoiRef; label?: string }
    /** Any other boss: `setup` gets the mission-global cell of `poi` (e.g. `courtMagicianBossSetup`). */
    | { kind: 'custom'; poi: CastlePoiRef; setup: (centre: GridCell) => CastleBossSetup };

/** Moves one generated wall crystal to another wall cell. */
export interface WallCrystalMove {
    from: GridCell;
    to: GridCell;
}

/** A tree of Garden nodes tethered to the ground at a castle cell. */
export interface CastleGroundedNodeTreeSpec {
    /** Where the tree is rooted (segment-local POI ref with `room`, like every other castle cell). */
    at: CastlePoiRef;
    /** The tree, as in the Garden Heart's layouts; `parent: null` nodes are tethered to the ground at `at`. */
    layout: readonly GardenNodeSpec[];
    stemDeath?: GroundStemDeath;
}

/** An enemy waiting at a castle cell when the battle starts (e.g. Thornbinders guarding a cluster of plants). */
export interface CastlePlacedEnemySpec {
    /** Where it stands (segment-local POI ref with `room`). Needed unless `position` is set. */
    at?: CastlePoiRef;
    /** Exact world point it stands on (e.g. a corner where rooms meet); wins over `at`. */
    position?: { x: number; y: number };
    /** Leave it where it is put, even on blocked ground. Default: moved to the nearest open cell. */
    keepOnBlockedGround?: boolean;
    template: EnemySpawnDef;
    /** Creatures in the token (a unit stack) when > 1. */
    stackSize?: number;
}

export interface CastleMissionConfig {
    id: string;
    name: string;
    description: string;
    /** Segment ids of the rooms, each named `{col}_{row}_…`. */
    rooms: readonly string[];
    /** Where the party arrives. */
    entry: CastlePoiRef;
    /**
     * Offsets from `entry` the party's spawn cells are taken from first (open, reachable ones, in order).
     * Default `PARTY_BLOCK_OFFSETS` (a 4x2 block); `PARTY_ROW_OFFSETS` lines the party up along a row.
     */
    partySpawnOffsets?: readonly (readonly [number, number])[];
    /** Where the party leaves; adds the reach-exit objective and stops the waves there. */
    exit?: CastlePoiRef;
    /** Objective label for the exit. */
    exitLabel?: string;
    /** The exit objective stays hidden and cannot complete until this objective completes (e.g. a hold-the-altar beat). */
    exitAfterObjective?: string;
    /** More objectives, all needed to win (reach specs are resolved against the rooms). */
    objectives?: readonly CastleObjectiveSpec[];
    /** Conditions victory needs on top of the objectives, e.g. a closing beat that plays after the last one completes. */
    victoryAlsoRequires?: readonly VictoryCondition[];
    /** Battle variables set at battle start, before directors are created (see `game/battleVariables.ts`). */
    initialBattleVariables?: Readonly<Record<string, number>>;
    spawnPreset: CastleSpawnPresetId;
    boss?: CastleBossSpec;
    /** Garden nodes rooted in the ground, grown at battle start (`growGroundedGardenTree`). */
    groundedNodeTrees?: readonly CastleGroundedNodeTreeSpec[];
    /** Enemies placed at fixed cells at battle start, on top of the spawn preset's opening enemies. */
    placedEnemies?: readonly CastlePlacedEnemySpec[];
    /**
     * World-grid tile (fractions allowed) for the Mission Map node. Default: centre of the rooms.
     * `null`: no node on the campaign map (quest-only missions, played through a quest bank).
     */
    mapNode?: GridCell | null;
    /** Put the Mission Map node on this POI's cell instead (wins over `mapNode`), e.g. the middle of a pit. */
    mapNodePoi?: CastlePoiRef;
    isSideMission?: boolean;
    /** Unfinished: non-admins cannot select or host it from the Mission Map (pass `MISSION_MAP_DISABLED`). */
    disabled?: boolean;
    /** Draw the Mission Map node as this type (fill and icon); see `IBaseMissionDef.mapNodeType`. */
    mapNodeType?: MissionType;
    /** Story shown before the battle (copy lives in the chapter or quest script). */
    preMissionStory?: PreMissionStoryDef;
    /** Story shown after victory, e.g. a scavenging quest's Hunger recovery and reward choice. */
    postMissionStory?: PostMissionStoryDef;
    /** Granted when the battle starts (see `MissionDef.startRewards`), e.g. the Garden Heart's `Reactions`. */
    startRewards?: { knowledgeKeys?: string[] };
    /** Light everywhere without a lamp (`DarknessLevel`). Default full darkness, where nothing is seen and standing hurts. */
    globalLightLevel?: number;
    /** Special tiles (lights, crystals) on mission-global cells, e.g. from `mirrorFourWays`. */
    specialTiles?: readonly SpecialTilePlacement[];
    /** Map doodads (flavour pictures) on mission-global cells, e.g. kennel cages on their huts. */
    doodads?: readonly DoodadPlacement[];
    /** Cells repainted on this mission's map only (mission-global), e.g. gates shut across shared corridors. */
    terrainOverrides?: readonly MissionTerrainOverride[];
    /** Directors (see `MissionBattleConfig.directors`), e.g. a `chessBoard` director on mission-global cells. */
    directors?: readonly DirectorConfig[];
    /**
     * Dormant wall crystals along the walls (heroes wake them by standing near). Default
     * `CASTLE_WALL_CRYSTAL_SPOTS`; pass options to override parts of it, or `false` for none.
     */
    wallCrystals?: Partial<WallLightSpotOptions> | false;
    /** Wall cells (mission-global) left without a wall crystal. */
    wallCrystalExcludedCells?: readonly GridCell[];
    /**
     * Nudges for generated wall crystals (mission-global wall cells): the crystal picked at `from` stands at `to`
     * instead. Every other crystal keeps its place. A move whose `from` holds no crystal does nothing.
     */
    movedWallCrystals?: readonly WallCrystalMove[];
    /** Extra wall crystals (mission-global wall cells) on top of the generated ones, which keep their places. */
    addedWallCrystals?: readonly GridCell[];
    /**
     * Wall crystals within this many tiles (Chebyshev) of the party's entry start awake and lit, so the party
     * arrives in light. Default: none (every wall crystal starts dormant).
     */
    litWallCrystalsNearEntryTiles?: number;
    /** Level events added after the preset's waves and before the victory check (e.g. a trigger-gated continuous spawn). */
    levelEvents?: readonly LevelEvent[];
    /** Mission triggers (see `game/triggers/`); level events can gate on them with `afterTrigger`. */
    triggers?: readonly TriggerDef[];
}

/**
 * Wall crystal spread for castle rooms: most of the floor lit at full strength, small dark pockets
 * left between crystals (their falloff still dimly reaches into them).
 */
export const CASTLE_WALL_CRYSTAL_SPOTS: Omit<WallLightSpotOptions, 'existingLights'> = {
    radius: WALL_CRYSTAL_LIGHT_RADIUS,
    targetCoverage: 0.7,
    minSpacing: 6,
    minNewCells: 6,
};

/**
 * Wall crystal placements for a composed castle map (`wallLightSpots` over its terrain).
 * Lights in `existing` count as lit floor, except beacons (`litWhileDormant`), which only mark a spot.
 * `excludedCells` are wall cells the mission wants left dark: a crystal picked there is dropped.
 */
export function castleWallCrystals(
    grid: TerrainGrid,
    options: Omit<WallLightSpotOptions, 'existingLights'> = CASTLE_WALL_CRYSTAL_SPOTS,
    existing: readonly SpecialTilePlacement[] = [],
    excludedCells: readonly GridCell[] = [],
): SpecialTilePlacement[] {
    const existingLights = existing
        .filter((t) => t.emitsLight && !getSpecialTileDef(t.defId)?.litWhileDormant)
        .map((t) => ({ col: t.col, row: t.row }));
    const taken = new Set([...existing, ...excludedCells].map((t) => `${t.col},${t.row}`));
    // A wall crystal never shares a cell with a tile the mission placed (e.g. a crystal set in a hut wall).
    const spots = wallLightSpots(grid, { ...options, existingLights }).filter((c) => !taken.has(`${c.col},${c.row}`));
    return spots.map((cell) => ({
        ...WALL_CRYSTAL_TILE_DEFAULTS,
        col: cell.col,
        row: cell.row,
    }));
}

export const CASTLE_EXIT_OBJECTIVE_ID = 'reach_exit';
/** Chebyshev radius (tiles) around a reach POI that counts as arrived. */
export const CASTLE_REACH_RADIUS_TILES = 2;
/** Spawn cells handed to the party (one per hero; more heroes reuse them). */
export const CASTLE_PARTY_SPAWN_COUNT = PARTY_BLOCK_OFFSETS.length;
// TODO(story): placeholder labels until each mission passes its own copy.
export const CASTLE_DEFAULT_EXIT_LABEL = 'Find the way on';
export const CASTLE_DEFAULT_BOSS_LABEL = 'Defeat the beast';

/** World-grid address from a `{col}_{row}_…` id (segment or POI). */
export function parseSegmentAddress(id: string): GridCell | null {
    const m = /^(\d+)_(\d+)(?:_|$)/.exec(id);
    return m ? { col: Number(m[1]), row: Number(m[2]) } : null;
}

/** The POI `poiId` from a segment's POI list, tagged with the segment as its room. */
export function castlePoi(
    segment: { id: string; pointsOfInterest: readonly MapSegmentPOI[] },
    poiId: string,
): CastlePoiRef {
    const poi = segment.pointsOfInterest.find((p) => p.id === poiId);
    if (!poi) throw new Error(`castlePoi: ${segment.id} has no POI ${poiId}`);
    return { id: poi.id, col: poi.col, row: poi.row, room: segment.id };
}

/** Mission Map position of a POI: its cell inside its room's world-grid tile (see `castleCellMapPosition`). */
export function castlePoiMapPosition(poi: CastlePoiRef): { x: number; y: number } {
    const address = parseSegmentAddress(poi.room ?? poi.id);
    if (!address) throw new Error(`castlePoiMapPosition: no room for POI ${poi.id} (set room)`);
    return castleCellMapPosition(address.col, address.row, poi.col, poi.row);
}

/** Rooms placed by grid address: the layout matrix plus the block's north-west address and size. */
export interface CastleRoomLayout {
    layout: MissionMapLayout;
    col0: number;
    row0: number;
    cols: number;
    rows: number;
}

export function castleRoomLayout(rooms: readonly string[]): CastleRoomLayout {
    if (rooms.length === 0) throw new Error('castleRoomLayout: no rooms');
    const placed = rooms.map((id) => {
        const address = parseSegmentAddress(id);
        if (!address) throw new Error(`castleRoomLayout: room id ${id} does not start with {col}_{row}_`);
        return { id, ...address };
    });
    const col0 = Math.min(...placed.map((r) => r.col));
    const row0 = Math.min(...placed.map((r) => r.row));
    const cols = Math.max(...placed.map((r) => r.col)) - col0 + 1;
    const rows = Math.max(...placed.map((r) => r.row)) - row0 + 1;
    const layout: MissionMapLayout = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
    for (const r of placed) {
        const slot = layout[r.row - row0]!;
        if (slot[r.col - col0] != null) throw new Error(`castleRoomLayout: two rooms at ${r.col}_${r.row}`);
        slot[r.col - col0] = { kind: 'segment', id: r.id };
    }
    return { layout, col0, row0, cols, rows };
}

/** Mission-global cell of a POI in one of the layout's rooms. */
export function castlePoiCell(rooms: CastleRoomLayout, poi: CastlePoiRef): GridCell {
    const address = parseSegmentAddress(poi.room ?? poi.id);
    if (!address) throw new Error(`castlePoiCell: no room for POI ${poi.id} (set room)`);
    const tileCol = address.col - rooms.col0;
    const tileRow = address.row - rooms.row0;
    if (rooms.layout[tileRow]?.[tileCol] == null) {
        throw new Error(`castlePoiCell: POI ${poi.id} is in ${address.col}_${address.row}, which is not one of the rooms`);
    }
    return { col: tileCol * SEGMENT_SIZE + poi.col, row: tileRow * SEGMENT_SIZE + poi.row };
}

function reachObjective(id: string, label: string, cell: GridCell): BattleObjectiveDef {
    return {
        id,
        objectiveType: ObjectiveType.ReachLocation,
        label,
        toComplete: { type: 'allUnitsNearPosition', col: cell.col, row: cell.row, maxDistance: CASTLE_REACH_RADIUS_TILES },
    };
}

/** Moves each enemy standing on blocked ground to the nearest open cell. */
function onOpenGround(grid: TerrainGrid, enemies: EnemySpawnDef[]): EnemySpawnDef[] {
    return enemies.map((e) => {
        const cell = grid.worldToGrid(e.position.x, e.position.y);
        if (grid.isPassable(e.position.x, e.position.y)) return e;
        const open = openCellsNear(grid, cell, 1)[0];
        return open ? { ...e, position: cellCentre(open) } : e;
    });
}

export class CastleMission extends BaseMissionDef {
    campaignId = 'world_of_darkness';
    missionId: string;
    name: string;
    description: string;
    missionType: 'battle' | 'boss';
    /** Absent for quest-only missions (`mapNode: null`). */
    mapPosition?: { x: number; y: number };

    mapLayout: MissionMapLayout;
    segmentIds: string[];
    worldWidth: number;
    worldHeight: number;

    enemies: EnemySpawnDef[] = [];
    battleObjectives: BattleObjectiveDef[];
    levelEvents: LevelEvent[];
    triggers?: TriggerDef[];
    playerSpawnPoints?: PlayerSpawnPoint[];
    preMissionStory?: PreMissionStoryDef;
    postMissionStory?: PostMissionStoryDef;
    startRewards?: { knowledgeKeys?: string[] };

    lightLevelEnabled = true;
    globalLightLevel: number;

    /** The rooms as placed (layout plus the block's grid address). */
    readonly rooms: CastleRoomLayout;
    readonly spawnPreset: CastleSpawnPresetDef;
    /** Mission-global cells of the entry, the exit and the boss. */
    readonly entryCell: GridCell;
    readonly exitCell: GridCell | null;
    readonly bossCell: GridCell | null;
    private readonly bossSetup: CastleBossSetup | null;
    /** Grounded node trees with their mission-global root cells. */
    private readonly groundedTrees: readonly { cell: GridCell; spec: CastleGroundedNodeTreeSpec }[];
    /** Special tiles from the config; wall crystals are added to these at battle start. */
    private readonly configSpecialTiles: readonly SpecialTilePlacement[];
    /** Placed enemies with their world positions. */
    private readonly placedEnemies: readonly { enemy: EnemySpawnDef; keepOnBlockedGround: boolean }[];
    private readonly wallCrystalExcludedCells: readonly GridCell[];
    private readonly movedWallCrystals: readonly WallCrystalMove[];
    private readonly addedWallCrystals: readonly GridCell[];
    private readonly initialBattleVariables: Readonly<Record<string, number>>;
    private readonly wallCrystalSpots: Omit<WallLightSpotOptions, 'existingLights'> | null;
    private readonly litWallCrystalsNearEntryTiles: number | null;
    private readonly partySpawnOffsets: readonly (readonly [number, number])[];

    constructor(config: CastleMissionConfig) {
        super();
        this.missionId = config.id;
        this.name = config.name;
        this.description = config.description;
        this.isSideMission = config.isSideMission;
        this.disabled = config.disabled;
        this.mapNodeType = config.mapNodeType;
        this.preMissionStory = config.preMissionStory;
        this.postMissionStory = config.postMissionStory;
        this.startRewards = config.startRewards;
        this.globalLightLevel = config.globalLightLevel ?? DarknessLevel.FULL_DARKNESS;
        this.configSpecialTiles = config.specialTiles ?? [];
        if (this.configSpecialTiles.length) this.specialTiles = [...this.configSpecialTiles];
        if (config.doodads?.length) this.doodads = [...config.doodads];
        if (config.terrainOverrides?.length) this.terrainOverrides = [...config.terrainOverrides];
        if (config.directors?.length) this.directors = [...config.directors];
        this.wallCrystalSpots =
            config.wallCrystals === false ? null : { ...CASTLE_WALL_CRYSTAL_SPOTS, ...config.wallCrystals };
        this.litWallCrystalsNearEntryTiles = config.litWallCrystalsNearEntryTiles ?? null;
        this.partySpawnOffsets = config.partySpawnOffsets ?? PARTY_BLOCK_OFFSETS;
        this.wallCrystalExcludedCells = config.wallCrystalExcludedCells ?? [];
        this.movedWallCrystals = config.movedWallCrystals ?? [];
        this.addedWallCrystals = config.addedWallCrystals ?? [];
        this.initialBattleVariables = config.initialBattleVariables ?? {};

        this.rooms = castleRoomLayout(config.rooms);
        this.mapLayout = this.rooms.layout;
        this.segmentIds = [...config.rooms];
        this.worldWidth = this.rooms.cols * SEGMENT_SIZE * CELL_SIZE;
        this.worldHeight = this.rooms.rows * SEGMENT_SIZE * CELL_SIZE;
        if (config.mapNodePoi) {
            this.mapPosition = castlePoiMapPosition(config.mapNodePoi);
        } else if (config.mapNode !== null) {
            const addresses = config.rooms.map((id) => parseSegmentAddress(id)!);
            const centre = config.mapNode ?? {
                col: addresses.reduce((n, a) => n + a.col, 0) / addresses.length,
                row: addresses.reduce((n, a) => n + a.row, 0) / addresses.length,
            };
            this.mapPosition = castleMapPosition(centre.col, centre.row);
        }

        this.entryCell = castlePoiCell(this.rooms, config.entry);
        this.exitCell = config.exit ? castlePoiCell(this.rooms, config.exit) : null;
        this.bossCell = config.boss ? castlePoiCell(this.rooms, config.boss.poi) : null;
        this.bossSetup = this.resolveBoss(config.boss);
        this.groundedTrees = (config.groundedNodeTrees ?? []).map((spec) => ({
            cell: castlePoiCell(this.rooms, spec.at),
            spec,
        }));
        this.placedEnemies = (config.placedEnemies ?? []).map(({ at, position, keepOnBlockedGround, template, stackSize }) => {
            if (!position && !at) throw new Error(`defineCastleMission ${config.id}: a placed enemy needs \`at\` or \`position\``);
            return {
                enemy: {
                    ...template,
                    position: position ? { ...position } : cellCentre(castlePoiCell(this.rooms, at!)),
                    ...(stackSize != null && stackSize > 1 ? { stackSize } : {}),
                },
                keepOnBlockedGround: keepOnBlockedGround ?? false,
            };
        });
        this.missionType = this.bossSetup ? 'boss' : 'battle';

        const objectives: BattleObjectiveDef[] = [];
        if (this.exitCell) {
            const exitObjective = reachObjective(CASTLE_EXIT_OBJECTIVE_ID, config.exitLabel ?? CASTLE_DEFAULT_EXIT_LABEL, this.exitCell);
            // ObjectiveManager only evaluates revealed objectives, and a requiresCompletedId one is revealed once its prerequisite completes.
            if (config.exitAfterObjective) exitObjective.requiresCompletedId = config.exitAfterObjective;
            objectives.push(exitObjective);
        }
        for (const spec of config.objectives ?? []) {
            objectives.push('reach' in spec ? reachObjective(spec.id, spec.label, castlePoiCell(this.rooms, spec.reach)) : spec);
        }
        objectives.push(...(this.bossSetup?.objectives ?? []));
        if (objectives.length === 0) throw new Error(`defineCastleMission ${config.id}: needs an exit, a boss or an objective`);
        this.battleObjectives = objectives;

        if (config.triggers?.length) this.triggers = [...config.triggers];
        this.spawnPreset = CASTLE_SPAWN_PRESETS[config.spawnPreset];
        this.levelEvents = [
            ...castlePresetLevelEvents(this.spawnPreset, {
                untilObjective: this.exitCell ? CASTLE_EXIT_OBJECTIVE_ID : undefined,
            }),
            ...(config.levelEvents ?? []),
            {
                type: 'victoryCheck',
                trigger: { afterRound: 0 },
                conditions: [
                    ...objectives.map((o) => ({ type: 'objectiveCompleted' as const, objectiveId: o.id })),
                    ...(config.victoryAlsoRequires ?? []),
                ],
            },
        ];
    }

    private resolveBoss(boss: CastleBossSpec | undefined): CastleBossSetup | null {
        if (!boss || !this.bossCell) return null;
        if (boss.kind === 'placeholder') return placeholderBossSetup(this.bossCell, boss.label ?? CASTLE_DEFAULT_BOSS_LABEL);
        return boss.setup(this.bossCell);
    }

    /** Grows the grounded node trees at their cells, turned to face the party's entry. */
    private growGroundedTrees(engine: GameEngine): void {
        if (this.groundedTrees.length === 0) return;
        const faceToward = cellCentre(this.entryCell);
        for (const { cell, spec } of this.groundedTrees) {
            growGroundedGardenTree(engine as unknown as GardenGrowContext, cellCentre(cell), spec.layout, {
                stemDeath: spec.stemDeath,
                faceToward,
            });
        }
    }

    /** Applies `movedWallCrystals` and `addedWallCrystals` to the generated crystals. */
    private adjustWallCrystals(crystals: SpecialTilePlacement[]): SpecialTilePlacement[] {
        const moved = crystals.map((c) => {
            const move = this.movedWallCrystals.find(({ from }) => from.col === c.col && from.row === c.row);
            return move ? { ...c, ...move.to } : c;
        });
        const taken = new Set(moved.map((c) => `${c.col},${c.row}`));
        const added = this.addedWallCrystals.filter((c) => !taken.has(`${c.col},${c.row}`));
        return [...moved, ...added.map((cell) => ({ ...WALL_CRYSTAL_TILE_DEFAULTS, ...cell }))];
    }

    /** Wall crystals within `litWallCrystalsNearEntryTiles` of the entry, set to start awake. */
    private lightCrystalsNearEntry(crystals: SpecialTilePlacement[]): SpecialTilePlacement[] {
        const range = this.litWallCrystalsNearEntryTiles;
        if (range == null) return crystals;
        const { col, row } = this.entryCell;
        return crystals.map((c) =>
            Math.max(Math.abs(c.col - col), Math.abs(c.row - row)) <= range ? { ...c, dormant: false } : c,
        );
    }

    override initializeGameState(engine: GameEngine, params: InitializeGameStateParams): void {
        const grid = params.terrainManager?.grid ?? this.createTerrain();
        this.playerSpawnPoints = openCellsNear(grid, this.entryCell, CASTLE_PARTY_SPAWN_COUNT, this.partySpawnOffsets);
        // Rebuilt every battle from the composed terrain (the mission def is shared across battles).
        const wallCrystals = this.wallCrystalSpots
            ? this.lightCrystalsNearEntry(
                  this.adjustWallCrystals(
                      castleWallCrystals(grid, this.wallCrystalSpots, this.configSpecialTiles, this.wallCrystalExcludedCells),
                  ),
              )
            : [];
        const tiles = [...this.configSpecialTiles, ...wallCrystals];
        this.specialTiles = tiles.length ? tiles : undefined;
        const pois = params.terrainSegmentPOIs ?? this.composeMap()?.pois ?? [];
        // Opening enemies only use spawn points this mission's own terrain leaves open (overrides may wall some off).
        const spawnCells = pois
            .filter((p) => p.type === 'enemySpawn')
            .map((p) => ({ col: p.col, row: p.row }))
            .filter((c) => {
                const { x, y } = cellCentre(c);
                return grid.isPassable(x, y);
            });
        this.enemies = [
            ...onOpenGround(grid, [
                ...(this.bossSetup?.enemies ?? []),
                ...castleOpeningEnemies(this.spawnPreset, spawnCells, this.entryCell),
            ]),
            ...this.placedEnemies.flatMap(({ enemy, keepOnBlockedGround }) =>
                keepOnBlockedGround ? [enemy] : onOpenGround(grid, [enemy]),
            ),
        ];
        // Before super: directors are created there and may read these.
        for (const [id, value] of Object.entries(this.initialBattleVariables)) setBattleVariable(engine, id, value);
        super.initializeGameState(engine, params);
        this.growGroundedTrees(engine);
        this.bossSetup?.onMissionStart?.(engine);
    }
}

/** A castle mission from its rooms, entry, exit, preset and boss (see the file header). */
export function defineCastleMission(config: CastleMissionConfig): CastleMission {
    return new CastleMission(config);
}
