/**
 * Grounded node trees on a castle mission: they grow at battle start with grounded tops and no Garden Heart, and the
 * `castle_garden` preset stacks the road wave's swarmling without changing `castle_standard`.
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../../game/GameObject';
import { TerrainManager } from '../../../../terrain/TerrainManager';
import { registerWorldOfDarknessSegments } from '../../registerSegments';
import { COURTYARD_ENTRY_SOUTH } from '../../MapSegments/61_48_castle_courtyard';
import { SEGMENT_61_47_CROSSROADS } from '../../MapSegments/castle/61_47_crossroads';
import { getNodeGroundAnchor } from '../../../../game/units/components/nodeTree';
import { THORNSPITTER_ID, POD_MORTAR_ID, CREEPER_ID } from '../../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import type { GardenNodeSpec } from '../../../../game/gardenHeart/gardenTreeLayouts';
import { UnitTag } from '../../../../game/units/unitTag';
import { ENEMY_DARK_WOLF, ENEMY_SWARMLING } from '../../../../constants/enemyConstants';
import { castlePoi, defineCastleMission, type CastleMission } from './castleMission';
import { CASTLE_SPAWN_PRESETS, SWARMLING_STACK_SIZE, WOLF_STACK_SIZE, roadDarknessWave } from './castleSpawnPresets';
import '../../../../abilities/AbilityRegistry';

registerWorldOfDarknessSegments();

const CROSSROADS = '61_47_crossroads';
const COURTYARD = '61_48_castle_courtyard';
const ENTRY = { id: '61_48_entry_south', ...COURTYARD_ENTRY_SOUTH };
const CROSSING = castlePoi(SEGMENT_61_47_CROSSROADS, '61_47_crossing');
const EXIT = castlePoi(SEGMENT_61_47_CROSSROADS, '61_47_exit_north');

const LONE: readonly GardenNodeSpec[] = [{ key: 'spit', kind: THORNSPITTER_ID, parent: null, angleDeg: 0, distancePx: 0 }];
const CHAIN: readonly GardenNodeSpec[] = [
    { key: 'knot', kind: POD_MORTAR_ID, parent: null, angleDeg: 0, distancePx: 0 },
    { key: 'bud', kind: CREEPER_ID, parent: 'knot', angleDeg: 90, distancePx: 96 },
];

const GARDEN_MISSION = defineCastleMission({
    id: 'test_castle_grounded',
    name: 'Grounded',
    description: 'Two grounded trees.',
    rooms: [COURTYARD, CROSSROADS],
    entry: ENTRY,
    exit: EXIT,
    spawnPreset: 'castle_garden',
    groundedNodeTrees: [
        { at: CROSSING, layout: LONE },
        { at: { ...CROSSING, col: CROSSING.col + 2 }, layout: CHAIN },
    ],
});

function initMission(mission: CastleMission): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    const terrainManager = new TerrainManager(mission.createTerrain());
    const composed = mission.composeMap();
    mission.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    return engine;
}

describe('castle groundedNodeTrees', () => {
    it('grows every tree at battle start with grounded tops and no Garden Heart', () => {
        const engine = initMission(GARDEN_MISSION);
        const nodes = engine.units.filter((u) => u.tags.includes(UnitTag.GardenNode));
        expect(nodes).toHaveLength(LONE.length + CHAIN.length);
        expect(engine.units.some((u) => u.characterId === 'garden_heart')).toBe(false);
        const grounded = nodes.filter((u) => getNodeGroundAnchor(u) !== null);
        expect(grounded).toHaveLength(2); // one top per tree; the chain's bud hangs from its knot
    });

    it('fails fast on a tree rooted in a room the mission does not have', () => {
        expect(() =>
            defineCastleMission({
                id: 'test_castle_bad_tree',
                name: 'Bad',
                description: 'Bad.',
                rooms: [COURTYARD, CROSSROADS],
                entry: ENTRY,
                exit: EXIT,
                spawnPreset: 'castle_garden',
                groundedNodeTrees: [{ at: { id: '59_44_boss', col: 1, row: 1 }, layout: LONE }],
            }),
        ).toThrow(/not one of the rooms/);
    });

    it('castle_garden stacks both the wolf and the swarmling at 2', () => {
        const roadWave = CASTLE_SPAWN_PRESETS.castle_garden.waves.find((w) => w.intervalRounds === 1)!;
        const wolf = roadWave.spawns.find((s) => s.characterId === ENEMY_DARK_WOLF.characterId)!;
        const swarmling = roadWave.spawns.find((s) => s.characterId === ENEMY_SWARMLING.characterId)!;
        expect(wolf.stackSize).toBe(WOLF_STACK_SIZE);
        expect(swarmling.stackSize).toBe(SWARMLING_STACK_SIZE);
        expect(WOLF_STACK_SIZE).toBe(2);
        expect(SWARMLING_STACK_SIZE).toBe(2);
    });

    it('castle_standard keeps its lone swarmling', () => {
        const roadWave = CASTLE_SPAWN_PRESETS.castle_standard.waves.find((w) => w.intervalRounds === 1)!;
        expect(roadWave.spawns.find((s) => s.characterId === ENEMY_SWARMLING.characterId)!.stackSize).toBeUndefined();
        expect(roadDarknessWave().find((s) => s.characterId === ENEMY_SWARMLING.characterId)!.stackSize).toBeUndefined();
    });
});
