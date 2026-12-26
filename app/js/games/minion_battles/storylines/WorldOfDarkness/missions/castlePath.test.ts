/**
 * Chapter 3 castle missions (built with `defineCastleMission`): each builds its terrain, is
 * registered, wires its objectives and copy, and unlocks in order on the storyline.
 */

import { describe, it, expect } from 'vitest';
import type { MissionResult } from '../../../../../types';
import { KNOWLEDGE_COMBOS } from '../../../../../accountKnowledge';
import { NODE_KNIFE_COMBO, WEAPONS_TREE_ID } from '../../../../../researchTrees/trees/weaponTreeIds';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { CELL_SIZE, type TerrainGrid } from '../../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../terrain/TerrainType';
import { ENEMY_ALPHA_WOLF, ENEMY_COURT_CRYSTAL, ENEMY_COURT_MAGICIAN, ENEMY_DARK_WOLF, ENEMY_FAMILIAR_RAVEN, ENEMY_HUSK } from '../../../constants/enemyConstants';
import { ROUND_DURATION } from '../../../game/gameConstants';
import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { MISSION_MAP } from '../../index';
import { getUnlockedMissionIds, getNextVictoryMissionId, getSideMissionIds } from '../../unlock';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import { WorldOfDarknessStoryline } from '../WorldOfDarkness';
import { TUTORIAL_COMBOS } from '../tutorials';
import { castleMapPosition, sideBySideMapPositions, WOD_CH3_MIN_NODE_GAP_PX } from '../chapter3Map';
import { KENNEL_YARD_HUTS, SEGMENT_59_48_KENNEL_YARD } from '../MapSegments/castle/59_48_kennel_yard';
import { SEGMENT_60_48_SPARRING_PIT } from '../MapSegments/castle/60_48_sparring_pit';
import { SEGMENT_59_47_ARCHERY_GREEN } from '../MapSegments/castle/59_47_archery_green';
import { SEGMENT_59_44_CELL_BLOCK_NORTHWEST } from '../MapSegments/castle/59_44_cell_block_northwest';
import { SEGMENT_59_45_CELL_BLOCK_SOUTHWEST } from '../MapSegments/castle/59_45_cell_block_southwest';
import { SEGMENT_58_45_LONG_WALK_GALLERIES } from '../MapSegments/castle/58_45_long_walk_galleries';
import { SEGMENT_58_46_WEST_SALLY_PORT } from '../MapSegments/castle/58_46_west_sally_port';
import { SEGMENT_59_46_INTAKE_HALL } from '../MapSegments/castle/59_46_intake_hall';
import { SEGMENT_60_44_CELL_BLOCK_NORTHEAST } from '../MapSegments/castle/60_44_cell_block_northeast';
import { SEGMENT_60_45_CELL_BLOCK_SOUTHEAST } from '../MapSegments/castle/60_45_cell_block_southeast';
import { SEGMENT_60_46_COUNTING_SQUARE } from '../MapSegments/castle/60_46_counting_square';
import {
    CAMPSITE_CH3_CROSSROADS,
    CAMPSITE_CH3_CROSSROADS_MISSION_ID,
    CAMPSITE_CH3_RESEARCH_MAX_TIER,
    CAMPSITE_CH3_RESEARCH_MIN_TIER,
    CAMPSITE_CH3_TRAINING,
    CAMPSITE_CH3_TRAINING_MISSION_ID,
    CAMPSITE_CH3_WALLS,
    CAMPSITE_CH3_WALLS_MISSION_ID,
    type CampsiteMission,
    CAMPSITE_CH3_TRAINING_HUNGER_RECOVERY,
    CAMPSITE_CH3_TRAINING_UPGRADE_OFFERS,
} from '../questMissions/campsite';
import { CORE_UPGRADE_TRAINING_TIER, TRAINING_TREE_ID } from '../../../../../researchTrees/trees/training';
import {
    CASTLE_EXIT_OBJECTIVE_ID,
    castlePoi,
    castlePoiCell,
    castlePoiMapPosition,
    type CastleMission,
} from './castle/castleMission';
import { MAGICIAN_FAMILIAR_RESPAWN_SECONDS } from './castle/wizardsTowerCast';
import {
    COURT_CRYSTAL_COUNT,
    COURT_MAGICIAN_OBJECTIVE_ID,
    JAILOR_OBJECTIVE_ID,
    PLACEHOLDER_BOSS_OBJECTIVE_ID,
} from './castle/castleBosses';
import { CASTLE_SPAWN_PRESETS } from './castle/castleSpawnPresets';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { CASTLE_CROSSROADS, CASTLE_CROSSROADS_MISSION_ID } from './014_castle_crossroads';
import { GREAT_HALL, GREAT_HALL_MISSION_ID } from './015_great_hall';
import { THE_KINGS_COURT, THE_KINGS_COURT_MISSION_ID } from './016_the_kings_court';
import {
    TRAINING_GROUNDS,
    TRAINING_GROUNDS_CRYSTAL_CELLS,
    TRAINING_GROUNDS_MISSION_ID,
    TRAINING_GROUNDS_WOLF_CELLS,
    TRAINING_GROUNDS_WOLF_STACK_SIZE,
    TRAINING_GROUNDS_WOLF_STACKS,
} from './017_training_grounds';
import {
    KENNEL_CRYSTAL_CELLS,
    KENNELS_AND_RANGE,
    KENNELS_AND_RANGE_MISSION_ID,
    KENNELS_HUSK_ROUND,
    KENNELS_HUSK_SPAWN_POI_ID,
} from './018_kennels_and_range';
import { OVERGROWN_GARDEN, OVERGROWN_GARDEN_MISSION_ID } from './019_overgrown_garden';
import { GARDEN_HEART, GARDEN_HEART_MISSION_ID } from './020_garden_heart';
import { CORE_UPGRADE_CH3_GARDEN_MISSION_ID, CORE_UPGRADE_CH3_TOWER_MISSION_ID } from '../questMissions/coreUpgrade';
import { CHAPEL_WING, CHAPEL_WING_MISSION_ID } from './021_chapel_wing';
import { EAST_WALL_WALK, EAST_WALL_WALK_MISSION_ID } from './022_east_wall_walk';
import { WIZARDS_TOWER, WIZARDS_TOWER_MISSION_ID } from './023_wizards_tower';
import { WIZARDS_TOWER_WEST, WIZARDS_TOWER_WEST_MISSION_ID } from './029_wizards_tower_west';
import { COURT_MAGICIAN_TOWER, COURT_MAGICIAN_TOWER_MISSION_ID } from './024_court_magician_tower';
import { GREAT_CIRCLE_POINT_TILES, isInGreatCircle, WIZARDS_TOWER_CENTRE_PX } from './castle/wizardsTowerLayout';
import { BARRACKS_WING, BARRACKS_WING_MISSION_ID } from './025_barracks_wing';
import { WEST_WALL_WALK, WEST_WALL_WALK_MISSION_ID } from './026_west_wall_walk';
import { ROYAL_CHAMBERS, ROYAL_CHAMBERS_MISSION_ID } from './027_royal_chambers';
import { ROYAL_BEDCHAMBER, ROYAL_BEDCHAMBER_MISSION_ID } from './028_royal_bedchamber';

registerWorldOfDarknessSegments();

type Cell = { col: number; row: number };

/**
 * Walking missions: from the entry to the exit. (The Overgrown Garden and The Training Grounds have no exit; The
 * Crossroads, The Great Hall and The Chapel Wing are scripted fights, see `014_castle_crossroads.test.ts`,
 * `015_great_hall.test.ts` and `021_chapel_wing.test.ts`.)
 */
const WALKS: { mission: CastleMission; script: { objectives: { reach_exit: string } } }[] = [
    { mission: EAST_WALL_WALK, script: chapter3Scripts.east_wall_walk },
    { mission: BARRACKS_WING, script: chapter3Scripts.barracks_wing },
    { mission: WEST_WALL_WALK, script: chapter3Scripts.west_wall_walk },
    { mission: ROYAL_CHAMBERS, script: chapter3Scripts.royal_chambers },
];
/**
 * Placeholder-boss missions (an Alpha Wolf on the boss POI). The Garden Heart and the Royal Bedchamber have their own
 * fights (`castle/gardenHeartMission.test.ts`, `castle/gaolYard.test.ts`).
 */
const PLACEHOLDER_BOSSES: { mission: CastleMission; script: { objectives: { defeat_boss: string } } }[] = [
    { mission: THE_KINGS_COURT, script: chapter3Scripts.the_kings_court },
];
const CASTLE_MISSIONS: CastleMission[] = [
    CASTLE_CROSSROADS, GREAT_HALL, THE_KINGS_COURT, TRAINING_GROUNDS, KENNELS_AND_RANGE,
    OVERGROWN_GARDEN, GARDEN_HEART, CHAPEL_WING, EAST_WALL_WALK, WIZARDS_TOWER, WIZARDS_TOWER_WEST, COURT_MAGICIAN_TOWER,
    BARRACKS_WING, WEST_WALL_WALK, ROYAL_CHAMBERS, ROYAL_BEDCHAMBER,
];
const CH3_CAMPSITES: CampsiteMission[] = [CAMPSITE_CH3_TRAINING, CAMPSITE_CH3_WALLS];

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
    engine.registerBattleObjectives(mission.battleObjectives ?? []);
    return engine;
}

/** True when `to` can be walked to from `from` (4-neighbour, passable cells). */
function walkable(grid: TerrainGrid, from: Cell, to: Cell): boolean {
    const open = (c: number, r: number) => c >= 0 && r >= 0 && c < grid.width && r < grid.height && TERRAIN_PROPERTIES[grid.get(c, r)].passable;
    const seen = new Set<number>([from.row * grid.width + from.col]);
    const queue: Cell[] = [from];
    for (let i = 0; i < queue.length; i++) {
        const { col, row } = queue[i]!;
        if (col === to.col && row === to.row) return true;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const c = col + dc;
            const r = row + dr;
            const k = r * grid.width + c;
            if (!open(c, r) || seen.has(k)) continue;
            seen.add(k);
            queue.push({ col: c, row: r });
        }
    }
    return false;
}

function victory(missionId: string): MissionResult {
    return { missionId, result: 'victory' };
}

/** A clean run up to the end of The Castle Courtyard (chapter 3 opens after Displacer). */
const THROUGH_COURTYARD: MissionResult[] = ['displacer', 'campsite_ch3', 'east_of_the_cave', 'the_castle_courtyard'].map(victory);

describe('chapter 3 castle main path', () => {
    it('registers every mission and builds its terrain from the castle segments', () => {
        for (const mission of [...CASTLE_MISSIONS, ...CH3_CAMPSITES]) {
            expect(MISSION_MAP[mission.missionId], mission.missionId).toBe(mission);
        }
        for (const mission of CASTLE_MISSIONS) {
            const composed = mission.composeMap()!;
            expect(composed.cols, mission.missionId).toBe(mission.worldWidth / CELL_SIZE);
            expect(composed.rows, mission.missionId).toBe(mission.worldHeight / CELL_SIZE);
            const grid = mission.createTerrain();
            expect(grid.width).toBe(composed.cols);
            expect(TERRAIN_PROPERTIES[grid.get(mission.entryCell.col, mission.entryCell.row)].passable, mission.missionId).toBe(true);
        }
    });

    it('takes names, descriptions and objective labels from the chapter 3 script', () => {
        expect(CASTLE_CROSSROADS.name).toBe(chapter3Scripts.castle_crossroads.name);
        expect(GREAT_HALL.description).toBe(chapter3Scripts.great_hall.description);
        expect(THE_KINGS_COURT.preMissionStory).toBe(chapter3Scripts.the_kings_court.preMissionStory);
        for (const { mission, script } of WALKS) {
            expect(mission.battleObjectives.find((o) => o.id === CASTLE_EXIT_OBJECTIVE_ID)?.label).toBe(script.objectives.reach_exit);
        }
        for (const { mission, script } of PLACEHOLDER_BOSSES) {
            expect(mission.battleObjectives.map((o) => [o.id, o.label]), mission.missionId).toEqual([
                [PLACEHOLDER_BOSS_OBJECTIVE_ID, script.objectives.defeat_boss],
            ]);
        }
        expect(GARDEN_HEART.battleObjectives.map((o) => [o.id, o.label])).toEqual([
            [PLACEHOLDER_BOSS_OBJECTIVE_ID, chapter3Scripts.garden_heart.objectives.defeat_boss],
        ]);
        expect(ROYAL_BEDCHAMBER.battleObjectives.map((o) => [o.id, o.label])).toEqual([
            [JAILOR_OBJECTIVE_ID, chapter3Scripts.royal_bedchamber.objectives.defeat_boss],
        ]);
        expect(WIZARDS_TOWER.battleObjectives.map((o) => [o.id, o.label])).toEqual(
            Object.entries(chapter3Scripts.wizards_tower.objectives),
        );
        expect(WIZARDS_TOWER_WEST.battleObjectives.map((o) => [o.id, o.label])).toEqual(
            Object.entries(chapter3Scripts.wizards_tower_west.objectives),
        );
        expect(COURT_MAGICIAN_TOWER.battleObjectives.map((o) => [o.id, o.label])).toEqual([
            [COURT_MAGICIAN_OBJECTIVE_ID, chapter3Scripts.court_magician_tower.objectives.defeat_court_magician],
        ]);
    });

    it('walking missions run their cadence and the exit can be walked to from the entry', () => {
        for (const { mission } of WALKS) {
            // The prison wing is scripted: its enemies and cells are its own, with no castle waves.
            const scripted = [BARRACKS_WING, WEST_WALL_WALK, ROYAL_CHAMBERS].includes(mission);
            const preset = scripted ? CASTLE_SPAWN_PRESETS.castle_scripted : CASTLE_SPAWN_PRESETS.castle_standard;
            expect(mission.spawnPreset, mission.missionId).toBe(preset);
            expect(mission.missionType).toBe('battle');
            expect(walkable(mission.createTerrain(), mission.entryCell, mission.exitCell!), mission.missionId).toBe(true);
        }
    });

    it("the king's court is a placeholder Alpha Wolf on the boss spot, reachable from the entry", () => {
        for (const { mission } of PLACEHOLDER_BOSSES) {
            const id = mission.missionId;
            expect(mission.missionType, id).toBe('boss');
            expect(mission.exitCell, id).toBeNull();
            expect(walkable(mission.createTerrain(), mission.entryCell, mission.bossCell!), id).toBe(true);
            const engine = initMission(mission);
            const bosses = engine.units.filter((u) => u.characterId === ENEMY_ALPHA_WOLF.characterId);
            expect(bosses, id).toHaveLength(1);
            const b = bosses[0]!;
            expect({ col: Math.floor(b.x / CELL_SIZE), row: Math.floor(b.y / CELL_SIZE) }, id).toEqual(mission.bossCell);
            // castle_boss: the opening escort, and no waves.
            expect(engine.units.filter((u) => u.characterId === 'dark_wolf'), id).toHaveLength(CASTLE_SPAWN_PRESETS.castle_boss.openingMax);
            expect(mission.levelEvents.some((e) => e.type === 'continuousSpawn'), id).toBe(false);
            engine.destroy();
        }
    });

    it('nodes sit on their castle tiles on the Mission Map', () => {
        expect(CASTLE_CROSSROADS.mapPosition).toEqual(castleMapPosition(61, 46));
        expect(GREAT_HALL.mapPosition).toEqual(castleMapPosition(61, 45));
        expect(THE_KINGS_COURT.mapPosition).toEqual(castleMapPosition(61, 44));
        const ch3 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch3')!;
        expect(ch3.missionIds).toEqual(expect.arrayContaining([
            CASTLE_CROSSROADS_MISSION_ID, GREAT_HALL_MISSION_ID, THE_KINGS_COURT_MISSION_ID,
        ]));
        // The rest spot after the crossroads was taken off the map.
        expect(ch3.missionIds).not.toContain(CAMPSITE_CH3_CROSSROADS_MISSION_ID);
    });

    it('every chapter 3 castle campsite but the training one grants rank 11-12 core research', () => {
        for (const campsite of CH3_CAMPSITES.filter((c) => c !== CAMPSITE_CH3_TRAINING)) {
            const slots = campsite.postMissionStory.phrases.flatMap((p) => (p.type === 'choice' ? p.researchRewardSlots ?? [] : []));
            expect(slots.length, campsite.missionId).toBeGreaterThan(0);
            for (const slot of slots) {
                expect(slot).toMatchObject({ tag: 'core', minTier: CAMPSITE_CH3_RESEARCH_MIN_TIER, maxTier: CAMPSITE_CH3_RESEARCH_MAX_TIER });
            }
        }
    });

    it('the training campsite recovers Hunger, then offers up to six Training upgrades to pick one from', () => {
        const phrases = CAMPSITE_CH3_TRAINING.postMissionStory.phrases.filter((p) => p.type !== 'dialogue');
        expect(phrases.map((p) => p.type)).toEqual(['recover_hunger_auto', 'choice']);
        expect(phrases[0]).toEqual({ type: 'recover_hunger_auto', amount: CAMPSITE_CH3_TRAINING_HUNGER_RECOVERY });
        const slots = phrases[1]!.type === 'choice' ? phrases[1]!.researchRewardSlots ?? [] : [];
        expect(slots).toHaveLength(CAMPSITE_CH3_TRAINING_UPGRADE_OFFERS);
        expect(CAMPSITE_CH3_TRAINING_UPGRADE_OFFERS).toBe(6);
        for (const slot of slots) {
            expect(slot).toMatchObject({
                treeId: TRAINING_TREE_ID,
                random: true,
                omitWhenUnavailable: true,
                minTier: CORE_UPGRADE_TRAINING_TIER,
                maxTier: CORE_UPGRADE_TRAINING_TIER,
            });
        }
    });

    it("the kennels, the training grounds, the training campsite, the chapel wing and both halves of the wizard's tower are playable from the Mission Map", () => {
        for (const mission of [KENNELS_AND_RANGE, TRAINING_GROUNDS, CAMPSITE_CH3_TRAINING, CHAPEL_WING, WIZARDS_TOWER, WIZARDS_TOWER_WEST]) {
            expect(mission.disabled, mission.missionId).toBeFalsy();
        }
    });

    it('unlocks crossroads -> great hall -> king in order, with no campsite after the crossroads', () => {
        const unlockedAfter = (results: MissionResult[]) => getUnlockedMissionIds(WorldOfDarknessStoryline, results);

        let unlocked = unlockedAfter(THROUGH_COURTYARD);
        expect(unlocked.has(CASTLE_CROSSROADS_MISSION_ID)).toBe(true);
        for (const id of [CAMPSITE_CH3_CROSSROADS_MISSION_ID, GREAT_HALL_MISSION_ID, THE_KINGS_COURT_MISSION_ID]) {
            expect(unlocked.has(id), id).toBe(false);
        }

        unlocked = unlockedAfter([...THROUGH_COURTYARD, victory(CASTLE_CROSSROADS_MISSION_ID)]);
        expect(unlocked.has(GREAT_HALL_MISSION_ID)).toBe(true);
        expect(unlocked.has(CAMPSITE_CH3_CROSSROADS_MISSION_ID)).toBe(false);
        expect(unlocked.has(THE_KINGS_COURT_MISSION_ID)).toBe(false);

        unlocked = unlockedAfter([...THROUGH_COURTYARD, victory(CASTLE_CROSSROADS_MISSION_ID), victory(GREAT_HALL_MISSION_ID)]);
        expect(unlocked.has(THE_KINGS_COURT_MISSION_ID)).toBe(true);

        // Continue after the crossroads goes on up the main path.
        expect(getNextVictoryMissionId(CASTLE_CROSSROADS_MISSION_ID, [WorldOfDarknessStoryline])).toBe(GREAT_HALL_MISSION_ID);
        expect(getNextVictoryMissionId('the_castle_courtyard', [WorldOfDarknessStoryline])).toBe(KENNELS_AND_RANGE_MISSION_ID);
    });

    it('Continue after the courtyard goes to Kennels and Range, which goes on to the training grounds', () => {
        expect(TRAINING_GROUNDS.isSideMission).toBe(true);
        expect(KENNELS_AND_RANGE.isSideMission).toBeFalsy();
        expect(KENNELS_AND_RANGE.missionType).toBe('battle');
        expect(KENNELS_AND_RANGE.mapNodeType).toBeUndefined();
        expect(getSideMissionIds('the_castle_courtyard', [WorldOfDarknessStoryline])).toEqual([]);
        expect(getNextVictoryMissionId('the_castle_courtyard', [WorldOfDarknessStoryline])).toBe(KENNELS_AND_RANGE_MISSION_ID);
        expect(getNextVictoryMissionId(KENNELS_AND_RANGE_MISSION_ID, [WorldOfDarknessStoryline])).toBe(TRAINING_GROUNDS_MISSION_ID);
    });

    it('unlocks the courtyard -> kennels and range -> the training grounds and the training campsite', () => {
        const unlockedAfter = (results: MissionResult[]) => getUnlockedMissionIds(WorldOfDarknessStoryline, results, []);
        const fork = [TRAINING_GROUNDS_MISSION_ID, CAMPSITE_CH3_TRAINING_MISSION_ID];

        let unlocked = unlockedAfter(THROUGH_COURTYARD);
        expect(unlocked.has(KENNELS_AND_RANGE_MISSION_ID)).toBe(true);
        for (const id of fork) expect(unlocked.has(id), id).toBe(false);

        unlocked = unlockedAfter([...THROUGH_COURTYARD, victory(KENNELS_AND_RANGE_MISSION_ID)]);
        for (const id of fork) expect(unlocked.has(id), id).toBe(true);
        // The training branch does not open the main path.
        expect(unlocked.has(GREAT_HALL_MISSION_ID)).toBe(false);
    });

    it('opens Kennels and Range straight from the courtyard, with no quest gate', () => {
        const gates = (WorldOfDarknessStoryline.edges ?? []).filter((e) => e.toMissionId === KENNELS_AND_RANGE_MISSION_ID);
        expect(gates).toEqual([{ fromMissionId: 'the_castle_courtyard', result: 'victory', toMissionId: KENNELS_AND_RANGE_MISSION_ID }]);
    });

    it('the kennels starts in the north-east of the kennel yard; the training grounds starts in the middle of the sparring pit', () => {
        expect(KENNELS_AND_RANGE.entryCell).toEqual(castlePoiCell(KENNELS_AND_RANGE.rooms, castlePoi(SEGMENT_59_48_KENNEL_YARD, '59_48_entry_northeast')));
        expect(TRAINING_GROUNDS.segmentIds).toEqual([SEGMENT_60_48_SPARRING_PIT.id]);
        expect(TRAINING_GROUNDS.entryCell).toEqual(castlePoiCell(TRAINING_GROUNDS.rooms, castlePoi(SEGMENT_60_48_SPARRING_PIT, '60_48_pit')));
        expect(TRAINING_GROUNDS.exitCell).toBeNull();
    });

    it('the training grounds is a lit wolf fight: lit pit crystals, waiting wolf stacks, no waves, defeat the wolves', () => {
        const engine = initMission(TRAINING_GROUNDS);
        const tiles = engine.state.specialTileManager.specialTiles;
        expect(tiles.length).toBeGreaterThan(TRAINING_GROUNDS_CRYSTAL_CELLS.length);
        for (const cell of TRAINING_GROUNDS_CRYSTAL_CELLS) {
            const tile = tiles.find((t) => t.col === cell.col && t.row === cell.row);
            expect(tile, `crystal at ${cell.col},${cell.row}`).toBeDefined();
        }
        // Every crystal starts lit.
        expect(tiles.every((t) => !t.dormant)).toBe(true);

        expect(TRAINING_GROUNDS.spawnPreset.waves).toEqual([]);
        expect(TRAINING_GROUNDS.levelEvents.filter((e) => e.type === 'spawnWave' || e.type === 'continuousSpawn')).toEqual([]);
        const wolves = engine.units.filter((u) => u.teamId !== 'player');
        expect(wolves).toHaveLength(TRAINING_GROUNDS_WOLF_STACKS);
        for (const w of wolves) expect(w.stackSize).toBe(TRAINING_GROUNDS_WOLF_STACK_SIZE);
        // Every stack stands on the pit's dirt floor, one per cell.
        const pit = SEGMENT_60_48_SPARRING_PIT.terrain;
        for (const c of TRAINING_GROUNDS_WOLF_CELLS) expect(pit[c.row]![c.col], `${c.col},${c.row}`).toBe(TerrainType.Dirt);
        expect(new Set(TRAINING_GROUNDS_WOLF_CELLS.map((c) => `${c.col},${c.row}`)).size).toBe(TRAINING_GROUNDS_WOLF_STACKS);
        expect(TRAINING_GROUNDS.battleObjectives.map((o) => o.toComplete)).toEqual([{ type: 'eliminateAllEnemies' }]);
        engine.destroy();
    });

    it('the training grounds unlocks Combos: knowledge at battle start, Flurry before it, and the Combos tutorial', () => {
        expect(TRAINING_GROUNDS.startRewards?.knowledgeKeys).toEqual([KNOWLEDGE_COMBOS]);
        const grants = (TRAINING_GROUNDS.preMissionStory?.phrases ?? []).filter((p) => p.type === 'grant_research_auto');
        expect(grants).toEqual([
            {
                type: 'grant_research_auto',
                treeId: WEAPONS_TREE_ID,
                nodeId: NODE_KNIFE_COMBO,
                skipIfResearched: [{ treeId: WEAPONS_TREE_ID, nodeIds: [NODE_KNIFE_COMBO] }],
            },
        ]);
        // No requiresKnowledge: it plays whether or not the player already had Flurry.
        expect(TUTORIAL_COMBOS.trigger).toEqual({ type: 'battleStart', missionId: TRAINING_GROUNDS_MISSION_ID });
        expect(TUTORIAL_COMBOS.requiresKnowledge).toBeUndefined();
    });

    it('walking and explore missions start with the party at the entry and opening enemies on open ground', () => {
        for (const mission of [
            TRAINING_GROUNDS, KENNELS_AND_RANGE, OVERGROWN_GARDEN, CHAPEL_WING, EAST_WALL_WALK, WIZARDS_TOWER,
            WIZARDS_TOWER_WEST, BARRACKS_WING, WEST_WALL_WALK, ROYAL_CHAMBERS,
        ]) {
            const engine = initMission(mission);
            const grid = mission.createTerrain();
            const enemies = engine.units.filter((u) => u.teamId !== 'player');
            expect(enemies.length, mission.missionId).toBeGreaterThan(0);
            for (const u of [...engine.units]) {
                // Sealed floor holds only what a mission put there on purpose (the tower's bound figure and his crystals).
                const isSealedIn =
                    u.teamId !== 'player' &&
                    grid.get(Math.floor(u.x / CELL_SIZE), Math.floor(u.y / CELL_SIZE)) === TerrainType.SealedFloor;
                expect(isSealedIn || grid.isPassable(u.x, u.y), `${mission.missionId} ${u.characterId}`).toBe(true);
            }
            engine.destroy();
        }
    });

    it('the kennels: a corrupted crystal at each west kennel, won by purifying them all, wolves only', () => {
        expect(KENNELS_AND_RANGE.segmentIds).toEqual([SEGMENT_59_48_KENNEL_YARD.id]);
        const engine = initMission(KENNELS_AND_RANGE);
        const grid = KENNELS_AND_RANGE.createTerrain();
        const crystals = engine.state.specialTileManager.specialTiles.filter((t) => t.defId === 'CorruptedCrystal');
        expect(crystals.map((t) => ({ col: t.col, row: t.row }))).toEqual(KENNEL_CRYSTAL_CELLS);
        for (const c of crystals) {
            expect(c.dormant).toBe(true);
            // At the foot of its kennel's run, beside the hut.
            expect(grid.get(c.col, c.row)).toBe(TerrainType.Dirt);
            expect(grid.get(c.col - 1, c.row)).toBe(TerrainType.Brick);
            // No wall crystal shares the cell.
            expect(engine.state.specialTileManager.specialTiles.filter((t) => t.col === c.col && t.row === c.row)).toHaveLength(1);
        }
        expect(KENNELS_AND_RANGE.battleObjectives.map((o) => o.toComplete)).toEqual([
            { type: 'allSpecialTilesActive', defId: 'CorruptedCrystal' },
            { type: 'eliminateAllEnemies' },
        ]);
        expect(engine.units.filter((u) => u.teamId !== 'player').every((u) => u.characterId === 'dark_wolf')).toBe(true);
        engine.destroy();
    });

    it('the kennels: a cage doodad on each hut, removed when its brick changes', () => {
        const engine = initMission(KENNELS_AND_RANGE);
        expect(engine.doodads.map((d) => [d.defId, d.col, d.row])).toEqual(KENNEL_YARD_HUTS.map((h) => ['KennelCage', h.col, h.row]));
        for (const d of engine.doodads) expect(new Set(d.anchors)).toEqual(new Set([TerrainType.Brick]));
        engine.state.doodadManager.tick();
        expect(engine.doodads).toHaveLength(KENNEL_YARD_HUTS.length);
        // Break one brick of the first hut: only its cage goes.
        const hut = KENNEL_YARD_HUTS[0];
        engine.terrainManager!.grid.set(hut.col, hut.row, TerrainType.Gravel);
        engine.state.doodadManager.tick();
        expect(engine.doodads.map((d) => d.col * 100 + d.row)).toEqual(KENNEL_YARD_HUTS.slice(1).map((h) => h.col * 100 + h.row));
        engine.destroy();
    });

    it('the kennels: packs of 6 wolves burst from kennels 1 and 3, then 2 and 3, onto open ground, whatever the crystals', () => {
        const packs = KENNELS_AND_RANGE.levelEvents
            .filter((e) => e.type === 'spawnWave')
            .filter((e) => e.extraEnemySpawns?.every((s) => s.characterId === ENEMY_DARK_WOLF.characterId));
        expect(packs.map((e) => e.trigger)).toEqual([{ atRound: 2 }, { atRound: 3 }]);
        for (const e of packs) {
            expect(e.untilObjective, 'packs always come').toBeUndefined();
            expect(e.untilTrigger, 'packs always come').toBeUndefined();
        }
        const grid = KENNELS_AND_RANGE.createTerrain();
        const runs = [1, 2, 3].map((n) => castlePoiCell(KENNELS_AND_RANGE.rooms, castlePoi(SEGMENT_59_48_KENNEL_YARD, `59_48_kennel_${n}_run`)));
        const cellOf = (p: { x: number; y: number }) => grid.worldToGrid(p.x, p.y);
        expect(packs.map((e) => e.extraEnemySpawns!.map((s) => cellOf(s.position)))).toEqual([
            [runs[0], runs[2]],
            [runs[1], runs[2]],
        ]);
        for (const e of packs) {
            for (const s of e.extraEnemySpawns!) {
                expect(s.stackSize).toBe(6);
                expect(grid.isPassable(s.position.x, s.position.y)).toBe(true);
            }
        }
    });

    it('the kennels: one husk comes out of the east thicket as round 3 starts', () => {
        const huskWaves = KENNELS_AND_RANGE.levelEvents
            .filter((e) => e.type === 'spawnWave')
            .filter((e) => e.extraEnemySpawns?.some((s) => s.characterId === ENEMY_HUSK.characterId));
        expect(huskWaves.map((e) => e.trigger)).toEqual([{ atRound: KENNELS_HUSK_ROUND }]);
        expect(KENNELS_HUSK_ROUND).toBe(3);
        const [husk] = huskWaves[0]!.extraEnemySpawns!;
        expect(huskWaves[0]!.extraEnemySpawns).toHaveLength(1);
        expect(husk!.stackSize ?? 1).toBe(1);
        const grid = KENNELS_AND_RANGE.createTerrain();
        const thicket = castlePoiCell(KENNELS_AND_RANGE.rooms, castlePoi(SEGMENT_59_48_KENNEL_YARD, KENNELS_HUSK_SPAWN_POI_ID));
        expect(grid.worldToGrid(husk!.position.x, husk!.position.y)).toEqual(thicket);
        expect(grid.isPassable(husk!.position.x, husk!.position.y)).toBe(true);
    });

    it('the kennels: den wolves every half round, slower with each crystal purified, none once all are', () => {
        expect(KENNELS_AND_RANGE.spawnPreset.waves).toEqual([]);
        const waves = KENNELS_AND_RANGE.levelEvents.filter((e) => e.type === 'continuousSpawn');
        expect(waves.map((w) => [w.trigger.intervalRounds, w.afterTrigger, w.untilTrigger, w.untilObjective])).toEqual([
            [0.5, undefined, 'kennel_crystals_purified_1', undefined],
            [1, 'kennel_crystals_purified_1', 'kennel_crystals_purified_2', undefined],
            [2, 'kennel_crystals_purified_2', undefined, 'purify_crystals'],
        ]);
        for (const w of waves) {
            expect(w.spawns).toEqual([
                expect.objectContaining({
                    characterId: 'dark_wolf',
                    stackSize: 2,
                    spawnBehaviour: 'closestEnemySpawnPoint',
                    enemySpawnPointConfig: { matchesTags: ['wolf_den'], radius: 1, inDarkness: true },
                }),
            ]);
        }
        const triggers = new Map((KENNELS_AND_RANGE.triggers ?? []).map((t) => [t.id, t]));
        for (const n of [1, 2]) {
            expect(triggers.get(`kennel_crystals_purified_${n}`)?.conditions).toEqual([
                { type: 'specialTilesActiveAtLeast', defId: 'CorruptedCrystal', count: n },
            ]);
        }
        const dens = SEGMENT_59_48_KENNEL_YARD.pointsOfInterest.filter((p) => p.tags?.includes('wolf_den'));
        expect(dens.map((p) => p.type)).toEqual(['enemySpawn', 'enemySpawn', 'enemySpawn']);
        // Each den is the run of one of the three kennels without a crystal.
        for (const [i, den] of dens.entries()) {
            const hut = KENNEL_YARD_HUTS[3 + i]!;
            expect({ col: den.col, row: den.row }).toEqual({ col: hut.col + 2, row: hut.row });
        }
    });

    it('the kennels: "Defeat the wolves" appears once the crystals are purified and the last pack is out; both are needed to win', () => {
        const defeat = KENNELS_AND_RANGE.battleObjectives.find((o) => o.id === 'defeat_wolves')!;
        expect(defeat).toMatchObject({
            label: chapter3Scripts.kennels_and_range.objectives.defeat_wolves,
            revealedInitially: false,
            toComplete: { type: 'eliminateAllEnemies' },
        });
        const reveal = (KENNELS_AND_RANGE.triggers ?? []).find((t) => t.id === 'kennel_last_pack_out')!;
        expect(reveal.conditions).toEqual([
            { type: 'objectiveCompleted', objectiveId: 'purify_crystals' },
            { type: 'atLeastRound', round: 3 },
        ]);
        expect(reveal.actions).toEqual([{ type: 'revealObjectives', objectiveIds: ['defeat_wolves'] }]);
        const victory = KENNELS_AND_RANGE.levelEvents.find((e) => e.type === 'victoryCheck');
        expect(victory?.type === 'victoryCheck' && victory.conditions).toEqual([
            { type: 'objectiveCompleted', objectiveId: 'purify_crystals' },
            { type: 'objectiveCompleted', objectiveId: 'defeat_wolves' },
        ]);
    });

    it('the kennels has Rock, Gravel and Water for the cores to draw on', () => {
        const cells = SEGMENT_59_48_KENNEL_YARD.terrain.flat();
        for (const t of [TerrainType.Rock, TerrainType.Gravel, TerrainType.Water, TerrainType.ShallowWater]) {
            expect(cells, TerrainType[t]).toContain(t);
        }
    });

    it('training nodes: the training grounds over the pit, the campsite just north of the campfires', () => {
        // Over the middle of the sparring pit.
        expect(TRAINING_GROUNDS.mapPosition).toEqual(castlePoiMapPosition(castlePoi(SEGMENT_60_48_SPARRING_PIT, '60_48_pit_crystal_centre')));
        expect(KENNELS_AND_RANGE.mapPosition).toEqual(castleMapPosition(59, 48));

        // Between the archery green's campfires, nudged north.
        const west = castlePoiMapPosition(castlePoi(SEGMENT_59_47_ARCHERY_GREEN, '59_47_campfire_west'));
        const east = castlePoiMapPosition(castlePoi(SEGMENT_59_47_ARCHERY_GREEN, '59_47_campfire_east'));
        const camp = CAMPSITE_CH3_TRAINING.mapPosition;
        expect(camp.x).toBeCloseTo((west.x + east.x) / 2);
        expect(camp.y).toBeLessThan((west.y + east.y) / 2);
        // Every node on the training branch is at least a node gap from the others.
        const nodes = [TRAINING_GROUNDS.mapPosition, KENNELS_AND_RANGE.mapPosition, camp];
        for (let i = 0; i < nodes.length; i++) {
            for (let j = i + 1; j < nodes.length; j++) {
                const d = Math.hypot(nodes[i]!.x - nodes[j]!.x, nodes[i]!.y - nodes[j]!.y);
                expect(d, `nodes ${i} and ${j}`).toBeGreaterThanOrEqual(WOD_CH3_MIN_NODE_GAP_PX - 1e-9);
            }
        }

        const ch3 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch3')!;
        expect(ch3.missionIds).toEqual(expect.arrayContaining([
            TRAINING_GROUNDS_MISSION_ID, KENNELS_AND_RANGE_MISSION_ID, CAMPSITE_CH3_TRAINING_MISSION_ID,
        ]));
    });

    it('sideBySideMapPositions spreads close points about their midpoint and leaves far ones alone', () => {
        expect(sideBySideMapPositions({ x: 0, y: 0 }, { x: 10, y: 0 }, 40)).toEqual([{ x: -15, y: 0 }, { x: 25, y: 0 }]);
        expect(sideBySideMapPositions({ x: 0, y: 0 }, { x: 0, y: 50 }, 40)).toEqual([{ x: 0, y: 0 }, { x: 0, y: 50 }]);
        expect(sideBySideMapPositions({ x: 5, y: 5 }, { x: 5, y: 5 }, 40)).toEqual([{ x: -15, y: 5 }, { x: 25, y: 5 }]);
    });

    it('the garden branch: courtyard -> overgrown garden -> garden heart', () => {
        const unlockedAfter = (results: MissionResult[]) => getUnlockedMissionIds(WorldOfDarknessStoryline, results);
        expect(OVERGROWN_GARDEN.isSideMission).toBeFalsy();
        expect(getNextVictoryMissionId('the_castle_courtyard', [WorldOfDarknessStoryline])).toBe(KENNELS_AND_RANGE_MISSION_ID);
        expect(getNextVictoryMissionId(OVERGROWN_GARDEN_MISSION_ID, [WorldOfDarknessStoryline])).toBe(GARDEN_HEART_MISSION_ID);

        let unlocked = unlockedAfter(THROUGH_COURTYARD);
        expect(unlocked.has(OVERGROWN_GARDEN_MISSION_ID)).toBe(true);
        expect(unlocked.has(GARDEN_HEART_MISSION_ID)).toBe(false);

        unlocked = unlockedAfter([...THROUGH_COURTYARD, victory(OVERGROWN_GARDEN_MISSION_ID)]);
        expect(unlocked.has(GARDEN_HEART_MISSION_ID)).toBe(true);
        // The garden does not open the tower branch.
        expect(unlocked.has(CHAPEL_WING_MISSION_ID)).toBe(false);
    });

    it('the tower branch: crossroads -> chapel -> tower east (and the east wall walk) -> tower west, and the court magician needs both halves', () => {
        const unlockedAfter = (results: MissionResult[]) => getUnlockedMissionIds(WorldOfDarknessStoryline, results);
        const throughCrossroads = [...THROUGH_COURTYARD, victory(CASTLE_CROSSROADS_MISSION_ID)];
        const throughChapel = [...throughCrossroads, victory(CHAPEL_WING_MISSION_ID)];
        const afterChapel = [WIZARDS_TOWER_MISSION_ID, EAST_WALL_WALK_MISSION_ID];

        expect(unlockedAfter(throughCrossroads).has(CHAPEL_WING_MISSION_ID)).toBe(true);
        for (const id of afterChapel) {
            expect(unlockedAfter(throughCrossroads).has(id), `${id} before the chapel`).toBe(false);
            expect(unlockedAfter(throughChapel).has(id), `${id} after the chapel`).toBe(true);
        }

        // The west half opens after the east one, not straight from the chapel.
        expect(unlockedAfter(throughChapel).has(WIZARDS_TOWER_WEST_MISSION_ID)).toBe(false);
        expect(unlockedAfter([...throughChapel, victory(WIZARDS_TOWER_MISSION_ID)]).has(WIZARDS_TOWER_WEST_MISSION_ID)).toBe(true);

        // Either half alone leaves the magician locked; both open him.
        const magicianAfter = (...ids: string[]) =>
            unlockedAfter([...throughChapel, ...ids.map((id) => victory(id))]).has(COURT_MAGICIAN_TOWER_MISSION_ID);
        expect(magicianAfter(WIZARDS_TOWER_MISSION_ID)).toBe(false);
        expect(magicianAfter(WIZARDS_TOWER_WEST_MISSION_ID)).toBe(false);
        expect(magicianAfter(WIZARDS_TOWER_MISSION_ID, WIZARDS_TOWER_WEST_MISSION_ID)).toBe(true);

        // The east wall walk does not open the walls campsite.
        expect(unlockedAfter([...throughChapel, victory(EAST_WALL_WALK_MISSION_ID)]).has(CAMPSITE_CH3_WALLS_MISSION_ID)).toBe(false);

        // Continue stays on the main path after the crossroads, and through both tower halves after the chapel.
        expect(getNextVictoryMissionId(CASTLE_CROSSROADS_MISSION_ID, [WorldOfDarknessStoryline])).toBe(GREAT_HALL_MISSION_ID);
        expect(getNextVictoryMissionId(CHAPEL_WING_MISSION_ID, [WorldOfDarknessStoryline])).toBe(WIZARDS_TOWER_MISSION_ID);
        expect(getNextVictoryMissionId(WIZARDS_TOWER_MISSION_ID, [WorldOfDarknessStoryline])).toBe(WIZARDS_TOWER_WEST_MISSION_ID);
    });

    it("the two wizard's tower missions are explore missions over all four rooms: two objectives, no boss and no exit", () => {
        for (const mission of [WIZARDS_TOWER, WIZARDS_TOWER_WEST]) {
            const id = mission.missionId;
            expect(mission.spawnPreset, id).toBe(CASTLE_SPAWN_PRESETS.castle_explore);
            expect(mission.missionType, id).toBe('battle');
            expect(mission.exitCell, id).toBeNull();
            expect(mission.bossCell, id).toBeNull();
            expect(mission.rooms.cols, id).toBe(2);
            expect(mission.rooms.rows, id).toBe(2);
            expect(mission.levelEvents.some((e) => e.type === 'continuousSpawn'), id).toBe(true);
            const grid = mission.createTerrain();
            expect(mission.battleObjectives, id).toHaveLength(2);
            for (const o of mission.battleObjectives) {
                if (o.toComplete.type !== 'allUnitsNearPosition') continue;
                const target = { col: o.toComplete.col, row: o.toComplete.row };
                expect(walkable(grid, mission.entryCell, target), o.id).toBe(true);
            }
        }
    });

    it('the court magician fights sealed inside the great summoning circle, with every unit in it on open ground', () => {
        expect(COURT_MAGICIAN_TOWER.missionType).toBe('boss');
        expect(COURT_MAGICIAN_TOWER.rooms.cols).toBe(2);
        expect(COURT_MAGICIAN_TOWER.rooms.rows).toBe(2);
        expect(COURT_MAGICIAN_TOWER.spawnPreset).toBe(CASTLE_SPAWN_PRESETS.castle_boss);
        expect(COURT_MAGICIAN_TOWER.levelEvents.some((e) => e.type === 'continuousSpawn')).toBe(false);
        const grid = COURT_MAGICIAN_TOWER.createTerrain();
        // The floor outside the circle is sealed, so nothing can walk out of it.
        for (let row = 0; row < grid.height; row++) {
            for (let col = 0; col < grid.width; col++) {
                if (TERRAIN_PROPERTIES[grid.get(col, row)].passable) expect(isInGreatCircle({ col, row }), `${col},${row}`).toBe(true);
            }
        }

        const engine = initMission(COURT_MAGICIAN_TOWER);
        const magicians = engine.units.filter((u) => u.characterId === ENEMY_COURT_MAGICIAN.characterId);
        expect(magicians).toHaveLength(1);
        const m = magicians[0]!;
        expect({ x: m.x, y: m.y }).toEqual(WIZARDS_TOWER_CENTRE_PX);
        expect(engine.units.filter((u) => u.characterId === ENEMY_COURT_CRYSTAL.characterId)).toHaveLength(COURT_CRYSTAL_COUNT);
        expect(engine.units.filter((u) => u.characterId === 'dark_wolf')).toHaveLength(CASTLE_SPAWN_PRESETS.castle_boss.openingMax);
        for (const u of [...engine.units]) {
            expect(grid.isPassable(u.x, u.y), u.characterId).toBe(true);
            const cell = { col: Math.floor(u.x / CELL_SIZE), row: Math.floor(u.y / CELL_SIZE) };
            expect(walkable(grid, COURT_MAGICIAN_TOWER.entryCell, cell), u.characterId).toBe(true);
        }
        // The only lights are the crystals on the circle's points, all lit from the start.
        expect(engine.specialTiles.map(({ col, row }) => ({ col, row }))).toEqual(GREAT_CIRCLE_POINT_TILES.map(({ col, row }) => ({ col, row })));
        for (const t of engine.specialTiles) {
            expect(t.dormant, `${t.col},${t.row}`).toBe(false);
            expect(grid.isPassable((t.col + 0.5) * CELL_SIZE, (t.row + 0.5) * CELL_SIZE), `${t.col},${t.row}`).toBe(true);
        }
        engine.destroy();
    });

    it('AI smoke: in the tower the magician works his crystals through every attack, and they stay on open ground', () => {
        const engine = initMission(COURT_MAGICIAN_TOWER);
        const grid = COURT_MAGICIAN_TOWER.createTerrain();
        const mage = engine.units.find((u) => u.characterId === ENEMY_COURT_MAGICIAN.characterId)!;
        const player = engine.units.find((u) => u.teamId === 'player')!;
        const used = new Set<string>();
        engine.eventBus.on('ability_used', (e) => {
            if (engine.getUnit(e.unitId)?.characterId === ENEMY_COURT_CRYSTAL.characterId) used.add(e.abilityId);
        });
        // Hold the player alive in the circle, a little east of the magician (toward the entry).
        const spot = { x: mage.x + 3 * CELL_SIZE, y: mage.y };
        expect(grid.isPassable(spot.x, spot.y)).toBe(true);
        for (let i = 0; i < 12 * 60; i++) {
            player.hp = player.maxHp;
            player.x = spot.x;
            player.y = spot.y;
            resolveParallelOrderPause(engine);
            engine.stepSimulationFixedTicks(1);
        }
        expect([...used]).toEqual(expect.arrayContaining(['1404', '1408', '1409']));
        for (const c of engine.units.filter((u) => u.characterId === ENEMY_COURT_CRYSTAL.characterId && u.isAlive() && u.activeAbilities.length === 0)) {
            expect(grid.isPassable(c.x, c.y)).toBe(true);
        }
        engine.destroy();
    });

    it('the magician summons his raven again a set time after it dies, wherever that falls in the round', () => {
        const engine = initMission(COURT_MAGICIAN_TOWER);
        const player = engine.units.find((u) => u.teamId === 'player')!;
        const ravens = () => engine.units.filter((u) => u.characterId === ENEMY_FAMILIAR_RAVEN.characterId && u.isAlive());
        const playTo = (seconds: number) => {
            while (engine.gameTime < seconds) {
                player.hp = player.maxHp;
                resolveParallelOrderPause(engine);
                engine.stepSimulationFixedTicks(1);
            }
        };
        playTo(1);
        const [first] = ravens();
        expect(ravens()).toHaveLength(1);
        // Alive as round 2 starts: the same raven, and no second one.
        playTo(ROUND_DURATION + 3);
        expect(ravens().map((u) => u.id)).toEqual([first!.id]);
        // Every hit takes exactly 1.
        for (let i = 0; i < 10 && first!.isAlive(); i++) first!.takeDamage(1, null, engine.eventBus);
        expect(ravens()).toHaveLength(0);
        const diedAt = engine.gameTime;
        playTo(diedAt + MAGICIAN_FAMILIAR_RESPAWN_SECONDS - 0.2);
        expect(ravens()).toHaveLength(0);
        playTo(diedAt + MAGICIAN_FAMILIAR_RESPAWN_SECONDS + 0.2);
        expect(ravens()).toHaveLength(1);
        engine.destroy();
    });

    it('a Core Upgrade opens after the garden heart, and another after the court magician', () => {
        for (const [boss, upgrade] of [
            [GARDEN_HEART_MISSION_ID, CORE_UPGRADE_CH3_GARDEN_MISSION_ID],
            [COURT_MAGICIAN_TOWER_MISSION_ID, CORE_UPGRADE_CH3_TOWER_MISSION_ID],
        ] as const) {
            expect(MISSION_MAP[upgrade]?.missionType, upgrade).toBe('coreUpgrade');
            expect(getUnlockedMissionIds(WorldOfDarknessStoryline, THROUGH_COURTYARD).has(upgrade), upgrade).toBe(false);
            expect(getUnlockedMissionIds(WorldOfDarknessStoryline, [...THROUGH_COURTYARD, victory(boss)]).has(upgrade), upgrade).toBe(true);
        }
    });

    it('chapter 3 Mission Map nodes (and quest banks) do not overlap, and no edge runs through a node it does not join', () => {
        const ch3 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch3')!;
        expect(ch3.missionIds).toEqual(expect.arrayContaining([
            OVERGROWN_GARDEN_MISSION_ID, GARDEN_HEART_MISSION_ID, CHAPEL_WING_MISSION_ID, EAST_WALL_WALK_MISSION_ID,
            CAMPSITE_CH3_WALLS_MISSION_ID, WIZARDS_TOWER_MISSION_ID, WIZARDS_TOWER_WEST_MISSION_ID,
            COURT_MAGICIAN_TOWER_MISSION_ID,
            BARRACKS_WING_MISSION_ID, WEST_WALL_WALK_MISSION_ID, ROYAL_CHAMBERS_MISSION_ID, ROYAL_BEDCHAMBER_MISSION_ID,
        ]));
        // Quest banks are map nodes too, joined to the mission that unlocks them.
        const banks = (WorldOfDarknessStoryline.questSlotBanks ?? []).filter((b) => ch3.questBankIds?.includes(b.id));
        expect(banks.map((b) => b.id)).toEqual(ch3.questBankIds ?? []);
        const bankPos = new Map(banks.map((b) => [b.id, b.mapPosition!] as const));
        const pos = (id: string) => bankPos.get(id) ?? MISSION_MAP[id]!.mapPosition!;
        const ids = [...ch3.missionIds, ...bankPos.keys()];
        for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
                const a = pos(ids[i]!);
                const b = pos(ids[j]!);
                expect(Math.hypot(a.x - b.x, a.y - b.y), `${ids[i]} / ${ids[j]}`).toBeGreaterThanOrEqual(WOD_CH3_MIN_NODE_GAP_PX - 1e-9);
            }
        }
        // Each node keeps at least half a node gap from every edge line it is not an end of.
        const edges = [
            ...(WorldOfDarknessStoryline.edges ?? []),
            ...banks.map((b) => ({ fromMissionId: b.unlockAfterMissionId!, toMissionId: b.id })),
        ].filter((e) => ids.includes(e.fromMissionId) && ids.includes(e.toMissionId));
        for (const e of edges) {
            const a = pos(e.fromMissionId);
            const b = pos(e.toMissionId);
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            for (const id of ids) {
                if (id === e.fromMissionId || id === e.toMissionId) continue;
                const p = pos(id);
                const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
                const d = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
                expect(d, `${id} vs ${e.fromMissionId} -> ${e.toMissionId}`).toBeGreaterThanOrEqual(WOD_CH3_MIN_NODE_GAP_PX / 2);
            }
        }
    });

    it('garden and tower nodes sit on their tiles', () => {
        expect(OVERGROWN_GARDEN.mapPosition).toEqual(castleMapPosition(62, 48));
        expect(GARDEN_HEART.mapPosition).toEqual(castleMapPosition(62.5, 47));
        expect(CHAPEL_WING.mapPosition).toEqual(castleMapPosition(62.5, 46));
        expect(EAST_WALL_WALK.mapPosition).toEqual(castleMapPosition(64, 45));
        expect(WIZARDS_TOWER.mapPosition).toEqual(castleMapPosition(63, 45));
        expect(WIZARDS_TOWER_WEST.mapPosition).toEqual(castleMapPosition(62, 45));
        expect(COURT_MAGICIAN_TOWER.mapPosition).toEqual(castleMapPosition(62.5, 44.5));
        expect(CAMPSITE_CH3_WALLS.mapPosition).toEqual(castleMapPosition(61, 43));
    });

    it('the prison branch: crossroads -> the intake -> the long walk -> lights out -> the jailor, with the walls campsite after the long walk', () => {
        const unlockedAfter = (results: MissionResult[]) => getUnlockedMissionIds(WorldOfDarknessStoryline, results);
        const chain = [BARRACKS_WING_MISSION_ID, WEST_WALL_WALK_MISSION_ID, ROYAL_CHAMBERS_MISSION_ID, ROYAL_BEDCHAMBER_MISSION_ID];

        let results = [...THROUGH_COURTYARD, victory(CASTLE_CROSSROADS_MISSION_ID)];
        for (let i = 0; i < chain.length; i++) {
            const unlocked = unlockedAfter(results);
            expect(unlocked.has(chain[i]!), chain[i]).toBe(true);
            for (const later of chain.slice(i + 1)) expect(unlocked.has(later), `${later} after ${chain[i]}`).toBe(false);
            // The Long Walk (chain[1]) opens the walls campsite.
            expect(unlocked.has(CAMPSITE_CH3_WALLS_MISSION_ID), `walls campsite at ${chain[i]}`).toBe(i >= 2);
            results = [...results, victory(chain[i]!)];
        }
        // The prison branch does not open the tower branch past the chapel.
        expect(unlockedAfter(results).has(EAST_WALL_WALK_MISSION_ID)).toBe(false);

        // Continue stays on the main path after the crossroads, and goes into the cell block after the Long Walk.
        expect(getNextVictoryMissionId(CASTLE_CROSSROADS_MISSION_ID, [WorldOfDarknessStoryline])).toBe(GREAT_HALL_MISSION_ID);
        expect(getNextVictoryMissionId(BARRACKS_WING_MISSION_ID, [WorldOfDarknessStoryline])).toBe(WEST_WALL_WALK_MISSION_ID);
        expect(getNextVictoryMissionId(WEST_WALL_WALK_MISSION_ID, [WorldOfDarknessStoryline])).toBe(ROYAL_CHAMBERS_MISSION_ID);
        expect(getNextVictoryMissionId(ROYAL_CHAMBERS_MISSION_ID, [WorldOfDarknessStoryline])).toBe(ROYAL_BEDCHAMBER_MISSION_ID);
    });

    it('the prison wing missions load their rooms, and come in and leave by the right doors', () => {
        const roomIds = (mission: CastleMission) => mission.rooms.layout.flat().map((c) => c?.kind === 'segment' && c.id);
        const wing = [
            {
                mission: BARRACKS_WING,
                rooms: [SEGMENT_59_46_INTAKE_HALL, SEGMENT_60_46_COUNTING_SQUARE],
                entry: castlePoi(SEGMENT_60_46_COUNTING_SQUARE, '60_46_entry_south'),
                exit: castlePoi(SEGMENT_59_46_INTAKE_HALL, '59_46_exit_west'),
            },
            {
                mission: WEST_WALL_WALK,
                rooms: [SEGMENT_58_45_LONG_WALK_GALLERIES, SEGMENT_58_46_WEST_SALLY_PORT],
                entry: castlePoi(SEGMENT_58_46_WEST_SALLY_PORT, '58_46_entry_east'),
                exit: castlePoi(SEGMENT_58_45_LONG_WALK_GALLERIES, '58_45_exit_east'),
            },
            {
                mission: ROYAL_CHAMBERS,
                rooms: [SEGMENT_59_45_CELL_BLOCK_SOUTHWEST, SEGMENT_60_45_CELL_BLOCK_SOUTHEAST],
                entry: castlePoi(SEGMENT_59_45_CELL_BLOCK_SOUTHWEST, '59_45_entry_west'),
                exit: castlePoi(SEGMENT_59_45_CELL_BLOCK_SOUTHWEST, '59_45_yard_gate'),
            },
        ];
        for (const { mission, rooms, entry, exit } of wing) {
            expect(roomIds(mission), mission.missionId).toEqual(rooms.map((r) => r.id));
            expect(mission.entryCell, mission.missionId).toEqual(castlePoiCell(mission.rooms, entry));
            expect(mission.exitCell, mission.missionId).toEqual(castlePoiCell(mission.rooms, exit));
        }
    });

    it('each walk in the prison wing starts where the one before it ended, with open floor between', () => {
        const rooms = [
            SEGMENT_59_46_INTAKE_HALL, SEGMENT_58_46_WEST_SALLY_PORT,
            SEGMENT_58_45_LONG_WALK_GALLERIES, SEGMENT_59_45_CELL_BLOCK_SOUTHWEST,
        ];
        /** A POI's cell on the world grid, across rooms (every room is as wide as it is tall). */
        const worldCell = (room: (typeof rooms)[number], id: string) => {
            const poi = castlePoi(room, id);
            const size = room.terrain.length;
            return { col: room.gridCol * size + poi.col, row: room.gridRow * size + poi.row };
        };
        const passable = ({ col, row }: Cell) => {
            const size = rooms[0]!.terrain.length;
            const room = rooms.find((r) => r.gridCol === Math.floor(col / size) && r.gridRow === Math.floor(row / size))!;
            return TERRAIN_PROPERTIES[room.terrain[row % size]![col % size]!].passable;
        };
        const joins = [
            [worldCell(SEGMENT_59_46_INTAKE_HALL, '59_46_exit_west'), worldCell(SEGMENT_58_46_WEST_SALLY_PORT, '58_46_entry_east')],
            [worldCell(SEGMENT_58_45_LONG_WALK_GALLERIES, '58_45_exit_east'), worldCell(SEGMENT_59_45_CELL_BLOCK_SOUTHWEST, '59_45_entry_west')],
        ] as const;
        for (const [left, entry] of joins) {
            expect(entry.row).toBe(left.row);
            for (let col = Math.min(left.col, entry.col); col <= Math.max(left.col, entry.col); col++) {
                expect(passable({ col, row: left.row }), `${col},${left.row}`).toBe(true);
            }
        }
    });

    it('the Jailor fight is a 2x2 block that takes in the rooms of Lights Out', () => {
        const rooms = (mission: CastleMission) => mission.rooms.layout.flat().map((c) => c?.kind === 'segment' && c.id);
        expect(rooms(ROYAL_BEDCHAMBER)).toEqual([
            SEGMENT_59_44_CELL_BLOCK_NORTHWEST.id, SEGMENT_60_44_CELL_BLOCK_NORTHEAST.id,
            SEGMENT_59_45_CELL_BLOCK_SOUTHWEST.id, SEGMENT_60_45_CELL_BLOCK_SOUTHEAST.id,
        ]);
        expect(rooms(ROYAL_BEDCHAMBER)).toEqual(expect.arrayContaining(rooms(ROYAL_CHAMBERS)));
        expect(ROYAL_BEDCHAMBER.rooms.cols).toBe(2);
        expect(ROYAL_BEDCHAMBER.rooms.rows).toBe(2);
    });

    it('prison wing nodes sit on their tiles', () => {
        expect(BARRACKS_WING.mapPosition).toEqual(castleMapPosition(59.5, 46));
        expect(WEST_WALL_WALK.mapPosition).toEqual(castleMapPosition(58, 45.5));
        expect(ROYAL_CHAMBERS.mapPosition).toEqual(castleMapPosition(59.5, 45));
        expect(ROYAL_BEDCHAMBER.mapPosition).toEqual(castleMapPosition(60, 44.5));
    });
});
