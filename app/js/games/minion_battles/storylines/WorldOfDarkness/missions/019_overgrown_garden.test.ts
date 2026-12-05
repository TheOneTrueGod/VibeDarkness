/**
 * The Overgrown Garden: grounded Garden plants, cleaned up for the win, under the `castle_garden` cadence.
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { POD_MORTAR_ID } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { getNodeGroundAnchor } from '../../../game/units/components/nodeTree';
import { UnitTag } from '../../../game/units/unitTag';
import { ENEMY_DARK_WOLF, ENEMY_SWARMLING, ENEMY_THORNBINDER } from '../../../constants/enemyConstants';
import { chapter3Scripts } from '../../../../../storylines/worldOfDarkness/chapter3.script';
import { resolveObjectiveMarkerPoints } from '../../../ui/components/ObjectiveMarkerOverlay';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import { CASTLE_EXIT_OBJECTIVE_ID } from './castle/castleMission';
import { CASTLE_SPAWN_PRESETS } from './castle/castleSpawnPresets';
import {
    OVERGROWN_GARDEN,
    OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID,
    OVERGROWN_GARDEN_LIT_CRYSTAL_RANGE_TILES,
    OVERGROWN_GARDEN_TREES,
    OVERGROWN_GARDEN_WALK_CRYSTAL_CELLS,
} from './019_overgrown_garden';
import '../../../abilities/AbilityRegistry';

registerWorldOfDarknessSegments();

const SCRIPT = chapter3Scripts.overgrown_garden;
const PLANT_COUNT = OVERGROWN_GARDEN_TREES.reduce((n, t) => n + t.layout.length, 0);

function startBattle(): { engine: GameEngine; plants: ReturnType<typeof plantsOf> } {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    const terrainManager = new TerrainManager(OVERGROWN_GARDEN.createTerrain());
    const composed = OVERGROWN_GARDEN.composeMap();
    OVERGROWN_GARDEN.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(OVERGROWN_GARDEN.battleObjectives);
    engine.state.objectiveManager.processObjectives();
    return { engine, plants: plantsOf(engine) };
}

function plantsOf(engine: GameEngine) {
    return engine.units.filter((u) => u.tags.includes(UnitTag.GardenNode));
}

describe('The Overgrown Garden', () => {
    it('plants every Garden node on passable ground, with a grounded top for every tree', () => {
        const { engine, plants } = startBattle();
        const grid = OVERGROWN_GARDEN.createTerrain();
        expect(plants).toHaveLength(PLANT_COUNT);
        expect(engine.units.some((u) => u.characterId === 'garden_heart')).toBe(false);
        for (const u of plants) expect(grid.isPassable(u.x, u.y), u.characterId).toBe(true);
        const tops = OVERGROWN_GARDEN_TREES.reduce((n, t) => n + t.layout.filter((s) => s.parent === null).length, 0);
        expect(plants.filter((u) => getNodeGroundAnchor(u) !== null)).toHaveLength(tops);
        engine.destroy();
    });

    it('has no exit: the only objective is the clean-up, counted from 0, with a marker on the nearest plant', () => {
        const { engine } = startBattle();
        expect(OVERGROWN_GARDEN.exitCell).toBeNull();
        expect(OVERGROWN_GARDEN.battleObjectives.map((o) => o.id)).toEqual([OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID]);
        expect(OVERGROWN_GARDEN.battleObjectives.some((o) => o.id === CASTLE_EXIT_OBJECTIVE_ID)).toBe(false);
        expect(engine.getBattleObjectiveRows()[0]?.label).toBe(`${SCRIPT.objectives.clean_up} (0/${PLANT_COUNT})`);
        expect(engine.isObjectiveCompleted(OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID)).toBe(false);

        const marker = OVERGROWN_GARDEN.battleObjectives[0]!.showObjectiveMarker;
        expect(marker?.enable).toBe(true);
        if (marker?.target) expect(resolveObjectiveMarkerPoints(engine, marker.target)).toHaveLength(1);
        engine.destroy();
    });

    it('killing every plant completes the objective and satisfies the victory check', () => {
        const { engine, plants } = startBattle();
        for (const [i, plant] of plants.entries()) {
            expect(engine.isObjectiveCompleted(OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID), `before kill ${i}`).toBe(false);
            plant.hp = 0;
            plant.active = false;
            engine.state.objectiveManager.processObjectives();
        }
        expect(engine.isObjectiveCompleted(OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID)).toBe(true);
        expect(engine.getBattleObjectiveRows()[0]?.label).toBe(`${SCRIPT.objectives.clean_up} (${PLANT_COUNT}/${PLANT_COUNT})`);

        const victory = OVERGROWN_GARDEN.levelEvents.find((e) => e.type === 'victoryCheck')!;
        const conditions = (victory as { conditions: { type: string; objectiveId: string }[] }).conditions;
        expect(conditions.map((c) => c.objectiveId)).toEqual([OVERGROWN_GARDEN_CLEAN_UP_OBJECTIVE_ID]);
        for (const c of conditions) expect(engine.isObjectiveCompleted(c.objectiveId)).toBe(true);
        engine.destroy();
    });

    it('runs the castle_garden cadence: wolves in stacks of 2, and no swarmlings or Thornbinders', () => {
        expect(OVERGROWN_GARDEN.spawnPreset).toBe(CASTLE_SPAWN_PRESETS.castle_garden);
        const roadWave = OVERGROWN_GARDEN.spawnPreset.waves.find((w) => w.intervalRounds === 1)!;
        expect(roadWave.spawns.find((s) => s.characterId === ENEMY_DARK_WOLF.characterId)!.stackSize).toBe(2);
        for (const wave of OVERGROWN_GARDEN.spawnPreset.waves) {
            expect(wave.spawns.some((s) => s.characterId === ENEMY_SWARMLING.characterId)).toBe(false);
            expect(wave.spawns.some((s) => s.characterId === ENEMY_THORNBINDER.characterId)).toBe(false);
        }
        expect(OVERGROWN_GARDEN.levelEvents.some((e) => e.type === 'continuousSpawn')).toBe(true);
    });

    const isWalkCrystal = (t: { col: number; row: number }) =>
        OVERGROWN_GARDEN_WALK_CRYSTAL_CELLS.some((c) => c.col === t.col && c.row === t.row);

    it('starts the wall crystals beside the entry lit and the rest dormant', () => {
        const { engine } = startBattle();
        const entry = OVERGROWN_GARDEN.entryCell;
        const crystals = OVERGROWN_GARDEN.specialTiles!.filter((t) => t.defId === 'WallCrystal' && !isWalkCrystal(t));
        const near = (t: { col: number; row: number }) =>
            Math.max(Math.abs(t.col - entry.col), Math.abs(t.row - entry.row)) <= OVERGROWN_GARDEN_LIT_CRYSTAL_RANGE_TILES;
        expect(crystals.filter(near).length).toBeGreaterThan(0);
        const live = engine.state.specialTileManager.specialTiles.filter((t) => t.defId === 'WallCrystal' && !isWalkCrystal(t));
        expect(live).toHaveLength(crystals.length);
        for (const t of live) expect(t.dormant, `${t.col},${t.row}`).toBe(!near(t));
        engine.destroy();
    });

    it('sets a dormant crystal in a rock on each herb-garden gravel walk', () => {
        const { engine } = startBattle();
        const grid = OVERGROWN_GARDEN.createTerrain();
        expect(OVERGROWN_GARDEN_WALK_CRYSTAL_CELLS.length).toBeGreaterThan(0);
        for (const cell of OVERGROWN_GARDEN_WALK_CRYSTAL_CELLS) {
            expect(grid.get(cell.col, cell.row), `${cell.col},${cell.row}`).toBe(TerrainType.Rock);
            const tile = engine.state.specialTileManager.specialTiles.find((t) => t.col === cell.col && t.row === cell.row);
            expect(tile?.defId, `${cell.col},${cell.row}`).toBe('WallCrystal');
            expect(tile?.dormant, `${cell.col},${cell.row}`).toBe(true);
        }
        engine.destroy();
    });

    it('opens with the wolves waiting as a stack of 2', () => {
        const { engine } = startBattle();
        const wolves = engine.units.filter((u) => u.characterId === ENEMY_DARK_WOLF.characterId);
        expect(wolves.length).toBeGreaterThan(0);
        for (const w of wolves) expect(w.stackSize).toBe(2);
        engine.destroy();
    });

    it('grows Pod Mortars only from the middle of the map eastward', () => {
        const { engine, plants } = startBattle();
        const midX = OVERGROWN_GARDEN.worldWidth / 2;
        const mortars = plants.filter((u) => u.characterId === POD_MORTAR_ID);
        expect(mortars.length).toBeGreaterThan(0);
        for (const m of mortars) expect(m.x, m.id).toBeGreaterThanOrEqual(midX);
        engine.destroy();
    });

    it('starts with no Thornbinders waiting in the garden', () => {
        const { engine } = startBattle();
        const binders = engine.units.filter((u) => u.characterId === ENEMY_THORNBINDER.characterId);
        expect(binders).toHaveLength(0);
        engine.destroy();
    });
});
