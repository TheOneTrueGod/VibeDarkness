/**
 * Displacer — chapter 2 boss fight after the second campsite.
 * Layout: the 59_50 east-mouth cave (home tile, where the party starts) west of the 0_0 dirt circle.
 * Light braziers ring the arena (the Displacer Spirit eats them); the boss waits at the centre. Two wolves start
 * just inside the circle and two more arrive every round.
 * The cave's crystals are corrupted: their light fades to nothing over the first two rounds, and the spirit never
 * eats it. DayLight does not burn dark creatures here (Gentle Light).
 */

import { KNOWLEDGE_COMPLETED_CHAPTER_2 } from '../../../../../accountKnowledge';
import { BaseMissionDef } from '../../BaseMissionDef';
import { ObjectiveType } from '../../objectiveTypes';
import { NINJUTSU_DISABLED } from '../../../game/ninjutsu/ninjutsuConfig';
import { DarknessLevel } from '../../../game/darknessLevels';
import type {
    BattleObjectiveDef,
    EnemySpawnDef,
    LevelEvent,
    MissionMapLayout,
    SpawnWaveEntry,
    SpecialTilePlacement,
} from '../../types';
import { ENEMY_DARK_WOLF, ENEMY_DISPLACER_SPIRIT } from '../../../constants/enemyConstants';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { WOD_CH2_MAP_X_COL1, WOD_CH2_MAP_Y_ROW1 } from '../chapter2Map';
import { DARKNESS_UPGRADE_NODE_EMPOWERED_SPIRITS } from '../../../../../researchTrees/trees/darkness_upgrades';
import { gentleDayLightModifier } from '../../../worldModifiers/presets';
import {
    CRYSTAL_TILE_DEFAULTS,
    DARK_CRYSTAL_TILE_DEFAULTS,
} from '../MapSegments/50_50_crystal_cave';
import {
    EAST_CAVE_CRYSTAL_POINTS,
    EAST_CAVE_SEGMENT_ID,
    EAST_CAVE_SIZE,
} from '../MapSegments/59_50_east_cave';
import {
    BOSS_ARENA_SEGMENT_ID,
    BOSS_ARENA_SIZE,
    BOSS_ARENA_CENTER,
    BOSS_ARENA_CIRCLE_WEST_COL,
    ARENA_RING_SPAWN_POINTS,
    rightmostArenaRingSpawnPoints,
} from '../MapSegments/0_0_boss_arena';

import { chapter2Scripts } from '../../../../../storylines/worldOfDarkness/chapter2.script';

export const DISPLACER_MISSION_ID = 'displacer';
export const DISPLACER_NAME = chapter2Scripts.displacer.name;

/** The home cave (where the party starts) on the left, the arena on the right. */
export const DISPLACER_LAYOUT: MissionMapLayout = [
    [{ kind: 'spawn' }, { kind: 'segment', id: BOSS_ARENA_SEGMENT_ID }],
];

/** The arena sits east of the 59_50 cave. */
export const DISPLACER_ARENA_ORIGIN_COL = EAST_CAVE_SIZE;

const COLS = EAST_CAVE_SIZE + BOSS_ARENA_SIZE;
const ROWS = BOSS_ARENA_SIZE;
const WORLD_WIDTH = COLS * CELL_SIZE;
const WORLD_HEIGHT = ROWS * CELL_SIZE;

/** Arena-local cell → mission cell. */
export function arenaCell(cell: { col: number; row: number }): { col: number; row: number } {
    return { col: cell.col + DISPLACER_ARENA_ORIGIN_COL, row: cell.row };
}

function gridToWorld(col: number, row: number): { x: number; y: number } {
    return { x: col * CELL_SIZE + CELL_SIZE / 2, y: row * CELL_SIZE + CELL_SIZE / 2 };
}

export const OPENING_WOLF_COUNT = 2;
export const ROUND_WOLF_COUNT = 2;
/** First round the recurring wolf spawn fires (the opening wolves cover round 1). */
export const ROUND_WOLF_START_ROUND = 2;
/** Spawn radius (tiles) around the east ring point where reinforcement wolves appear. */
export const ROUND_WOLF_SPAWN_RADIUS_TILES = 2;

/** Lights on every Arena Ring point. */
/** Light Eater removes 3 per bite, so a strength-4 light survives one bite (at 1) and is extinguished by the second. */
export const ARENA_LIGHT_AMOUNT = 4;
export const ARENA_LIGHT_RADIUS = 3;
export const ARENA_LIGHT_HP = 5;

const ARENA_CENTRE = arenaCell(BOSS_ARENA_CENTER);
const CENTRE_WORLD = gridToWorld(ARENA_CENTRE.col, ARENA_CENTRE.row);

/** Two wolves just inside the west edge of the circle, facing the cave mouth (mission cells). */
export const OPENING_WOLF_SPOTS: readonly { col: number; row: number }[] = [
    arenaCell({ col: BOSS_ARENA_CIRCLE_WEST_COL + 3, row: BOSS_ARENA_CENTER.row - 2 }),
    arenaCell({ col: BOSS_ARENA_CIRCLE_WEST_COL + 3, row: BOSS_ARENA_CENTER.row + 2 }),
];

const OPENING_WOLVES: EnemySpawnDef[] = OPENING_WOLF_SPOTS.map((spot) => ({
    ...ENEMY_DARK_WOLF,
    position: gridToWorld(spot.col, spot.row),
}));

/** The boss stands at the centre of the circle. */
const DISPLACER_BOSS: EnemySpawnDef = {
    ...ENEMY_DISPLACER_SPIRIT,
    position: CENTRE_WORLD,
};

/** The rightmost ring point has no crystal; the per-round wolves still spawn around it (mission cell). */
export const DISPLACER_EAST_RING_POINT = arenaCell(rightmostArenaRingSpawnPoints(1)[0]!);

/** Ring points that hold a dark crystal (every ring point except the east one), in mission cells. */
export const DISPLACER_CRYSTAL_POINTS = ARENA_RING_SPAWN_POINTS.map(arenaCell).filter(
    (pt) => pt.col !== DISPLACER_EAST_RING_POINT.col || pt.row !== DISPLACER_EAST_RING_POINT.row,
);

const LIGHT_TILES: SpecialTilePlacement[] = DISPLACER_CRYSTAL_POINTS.map((pt) => ({
    // Dark crystal graphic only: no colorFilter and normal light, so Light Eater can still devour it.
    defId: 'DarkCrystal',
    col: pt.col,
    row: pt.row,
    // Explicit maxHp: BaseMissionDef only defaults it to 5 for Campfires, and hp > maxHp inflates the
    // emitted light (scale = 0.5 + 0.5 * hp/maxHp, i.e. 3x for hp 5 / maxHp 1 -> strength 12).
    hp: ARENA_LIGHT_HP,
    maxHp: ARENA_LIGHT_HP,
    emitsLight: { lightAmount: ARENA_LIGHT_AMOUNT, radius: ARENA_LIGHT_RADIUS },
}));

// --- Corrupted cave crystals ------------------------------------------------
/** Rounds the cave crystals take to fade from full light to none. */
export const CAVE_CRYSTAL_FADE_ROUNDS = 2;
/** How often (rounds) the cave crystals dim a step. */
export const CAVE_CRYSTAL_FADE_INTERVAL_ROUNDS = 0.25;
const CAVE_CRYSTAL_LIGHT = CRYSTAL_TILE_DEFAULTS.emitsLight!;

/**
 * The cave's six crystals, corrupted (dark crystal look and tint) but still glowing with the cave's light at
 * first. The light loses an equal step every quarter round and is gone after {@link CAVE_CRYSTAL_FADE_ROUNDS};
 * the Displacer Spirit never eats it (`lightDrainImmune`).
 */
export const DISPLACER_CAVE_CRYSTAL_TILES: SpecialTilePlacement[] = Object.values(EAST_CAVE_CRYSTAL_POINTS).map(
    (pt) => ({
        defId: DARK_CRYSTAL_TILE_DEFAULTS.defId,
        colorFilter: DARK_CRYSTAL_TILE_DEFAULTS.colorFilter,
        col: pt.col,
        row: pt.row,
        lightDrainImmune: true,
        emitsLight: {
            ...CAVE_CRYSTAL_LIGHT,
            decayInterval: CAVE_CRYSTAL_FADE_INTERVAL_ROUNDS,
            decayRate:
                CAVE_CRYSTAL_LIGHT.lightAmount / (CAVE_CRYSTAL_FADE_ROUNDS / CAVE_CRYSTAL_FADE_INTERVAL_ROUNDS),
        },
    }),
);

function roundWolfSpawns(): SpawnWaveEntry[] {
    const world = gridToWorld(DISPLACER_EAST_RING_POINT.col, DISPLACER_EAST_RING_POINT.row);
    return [
        {
            characterId: ENEMY_DARK_WOLF.characterId,
            name: ENEMY_DARK_WOLF.name,
            spawnBehaviour: 'anywhere',
            spawnTarget: { x: world.x, y: world.y, radius: ROUND_WOLF_SPAWN_RADIUS_TILES },
            spawnCount: ROUND_WOLF_COUNT,
            unitAITreeId: ENEMY_DARK_WOLF.unitAITreeId!,
        },
    ];
}

const LEVEL_EVENTS: LevelEvent[] = [
    {
        type: 'continuousSpawn',
        trigger: { intervalRounds: 1, startRound: ROUND_WOLF_START_ROUND },
        spawns: roundWolfSpawns(),
    },
    {
        type: 'victoryCheck',
        trigger: { afterRound: 0 },
        conditions: [{ type: 'unitDead', unitCharacterId: ENEMY_DISPLACER_SPIRIT.characterId }],
        missionResult: 'victory',
    },
];

const BATTLE_OBJECTIVES: BattleObjectiveDef[] = [
    {
        id: 'defeat_displacer',
        objectiveType: ObjectiveType.KillTarget,
        label: chapter2Scripts.displacer.objectives.defeat_displacer,
        toComplete: { type: 'unitDead', unitCharacterId: ENEMY_DISPLACER_SPIRIT.characterId },
    },
];

export class DisplacerMission extends BaseMissionDef {
    mapLayout = DISPLACER_LAYOUT;
    spawnSegmentId = EAST_CAVE_SEGMENT_ID;
    segmentIds = [EAST_CAVE_SEGMENT_ID, BOSS_ARENA_SEGMENT_ID];

    missionId = DISPLACER_MISSION_ID;
    /** Chapter 2 grid — row 1 col 1, right after the last campsite on the path. */
    mapPosition = { x: WOD_CH2_MAP_X_COL1, y: WOD_CH2_MAP_Y_ROW1 };
    missionType = 'boss' as const;
    description = chapter2Scripts.displacer.description;
    preMissionStory = chapter2Scripts.displacer.preMissionStory;
    /** First Darkness Upgrade: the Displacer Spirit's power empowers the slimes (and sweetens future victories). */
    completionRewards = {
        darknessUpgradeIds: [DARKNESS_UPGRADE_NODE_EMPOWERED_SPIRITS],
        knowledgeKeys: [KNOWLEDGE_COMPLETED_CHAPTER_2],
    };
    campaignId = 'world_of_darkness';
    name = DISPLACER_NAME;
    worldWidth = WORLD_WIDTH;
    worldHeight = WORLD_HEIGHT;
    enemies: EnemySpawnDef[] = [DISPLACER_BOSS, ...OPENING_WOLVES];
    levelEvents: LevelEvent[] = LEVEL_EVENTS;
    battleObjectives = BATTLE_OBJECTIVES;
    specialTiles: SpecialTilePlacement[] = [...LIGHT_TILES, ...DISPLACER_CAVE_CRYSTAL_TILES];
    lightLevelEnabled = true;
    globalLightLevel = DarknessLevel.FULL_DARKNESS;
    ninjutsuPools = { shadow: NINJUTSU_DISABLED };
    /** The cave crystals' DayLight never burns the dark creatures (and so never pulses). */
    override worldModifiers = [gentleDayLightModifier()];
    // No playerSpawnPoints: the party starts on the home cave's spawn points.
}

export const DISPLACER = new DisplacerMission();
