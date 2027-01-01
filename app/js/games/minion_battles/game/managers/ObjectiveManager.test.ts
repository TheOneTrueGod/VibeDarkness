/**
 * Battle objective evaluation and chaining.
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { setBattleVariable } from '../battleVariables';
import { ENEMY_BOAR } from '../../constants/enemyConstants';
import { createUnitFromSpawnConfig } from '../units';
import { TerrainGrid, CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { ObjectiveType } from '../../storylines/objectiveTypes';
import { getObjectiveTilesImage } from './ObjectiveManager';
import type { BattleObjectiveDef } from '../../storylines/types';
import type { SpecialTile } from '../specialTiles/SpecialTile';

describe('ObjectiveManager', () => {
    it('hides chained objective until prerequisite completes, then completes when condition is met', () => {
        resetGameObjectIdCounter(1);
        const grid = new TerrainGrid(20, 20, CELL_SIZE, TerrainType.Grass);
        const tm = new TerrainManager(grid);
        const engine = new GameEngine();
        engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1, terrainManager: tm });

        const boar = createUnitFromSpawnConfig(
            {
                characterId: ENEMY_BOAR.characterId,
                name: ENEMY_BOAR.name,
                x: 100,
                y: 100,
                teamId: 'enemy',
                ownerId: 'ai',
                abilities: ENEMY_BOAR.abilities,
                aiSettings: ENEMY_BOAR.aiSettings ?? null,
            },
            engine.eventBus,
            engine,
        );
        engine.addUnit(boar);

        engine.registerBattleObjectives([
            {
                id: 'kill_boar',
                objectiveType: ObjectiveType.KillTarget,
                label: 'Hunt the boar',
                toComplete: { type: 'unitDead', unitCharacterId: 'boar' },
            },
            {
                id: 'mop_up',
                objectiveType: ObjectiveType.EliminateAll,
                label: 'Clear remaining threats',
                requiresCompletedId: 'kill_boar',
                toComplete: { type: 'eliminateAllEnemies' },
            },
        ]);

        let rows = engine.getBattleObjectiveRows();
        expect(rows.map((r) => r.id)).toEqual(['kill_boar']);
        expect(rows[0]?.completed).toBe(false);
        expect(engine.isBattleObjectiveActive('kill_boar')).toBe(true);
        expect(engine.isBattleObjectiveActive('mop_up')).toBe(false);

        boar.hp = 0;
        engine.state.objectiveManager.processObjectives();

        rows = engine.getBattleObjectiveRows();
        expect(rows.find((r) => r.id === 'kill_boar')?.completed).toBe(true);
        const mop = rows.find((r) => r.id === 'mop_up');
        expect(mop).toBeDefined();
        // Revealed this pass: first evaluated next pass, after level events can react to the reveal.
        expect(mop?.completed).toBe(false);
        expect(engine.isBattleObjectiveActive('kill_boar')).toBe(false);
        expect(engine.isBattleObjectiveActive('mop_up')).toBe(true);

        engine.state.objectiveManager.processObjectives();
        rows = engine.getBattleObjectiveRows();
        expect(rows.find((r) => r.id === 'mop_up')?.completed).toBe(true);
    });

    it('shows a battle variable as progress, never past its total', () => {
        const engine = new GameEngine();
        engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1 });
        engine.registerBattleObjectives([
            {
                id: 'bells',
                objectiveType: ObjectiveType.Activate,
                label: 'Ring the bells',
                progress: { type: 'battleVariable', variable: 'bells_rung', total: 3 },
                progressDisplay: 'bar',
                toComplete: { type: 'battleVariableAtLeast', variable: 'bells_rung', value: 3 },
            },
        ]);
        const row = () => engine.getBattleObjectiveRows()[0];
        expect(row()).toMatchObject({ label: 'Ring the bells (0/3)', completed: false, progressBar: { current: 0, total: 3 } });

        setBattleVariable(engine, 'bells_rung', 2);
        engine.state.objectiveManager.processObjectives();
        expect(row()).toMatchObject({ label: 'Ring the bells (2/3)', completed: false, progressBar: { current: 2, total: 3 } });

        setBattleVariable(engine, 'bells_rung', 5);
        engine.state.objectiveManager.processObjectives();
        expect(row()).toMatchObject({ label: 'Ring the bells (3/3)', completed: true });
        engine.destroy();
    });

    it('counts killed targets in the label and keeps the count after the bodies are removed', () => {
        resetGameObjectIdCounter(1);
        const grid = new TerrainGrid(20, 20, CELL_SIZE, TerrainType.Grass);
        const tm = new TerrainManager(grid);
        const engine = new GameEngine();
        engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1, terrainManager: tm });

        const spawnBoar = (x: number) => {
            const boar = createUnitFromSpawnConfig(
                {
                    characterId: ENEMY_BOAR.characterId,
                    name: ENEMY_BOAR.name,
                    x,
                    y: 100,
                    teamId: 'enemy',
                    ownerId: 'ai',
                    abilities: ENEMY_BOAR.abilities,
                    aiSettings: ENEMY_BOAR.aiSettings ?? null,
                },
                engine.eventBus,
                engine,
            );
            engine.addUnit(boar, 'initialGameSpawn');
            return boar;
        };
        const boarTotal = 2;
        const first = spawnBoar(100);
        const second = spawnBoar(200);
        const killBoars = {
            id: 'kill_boars',
            objectiveType: ObjectiveType.KillTarget,
            label: 'Hunt',
            toComplete: { type: 'unitDead' as const, unitCharacterId: ENEMY_BOAR.characterId },
            progress: { type: 'unitsKilled' as const, unitCharacterId: ENEMY_BOAR.characterId, total: boarTotal },
        };

        engine.registerBattleObjectives([killBoars]);
        expect(engine.getBattleObjectiveRows()[0]?.label).toBe(`Hunt (0/${boarTotal})`);
        expect(second.isAlive()).toBe(true);

        first.hp = 0;
        first.active = false;
        engine.state.objectiveManager.processObjectives();
        expect(engine.getBattleObjectiveRows()[0]?.label).toBe(`Hunt (1/${boarTotal})`);
        expect(engine.isObjectiveCompleted('kill_boars')).toBe(false);

        engine.state.unitManager.cleanupInactive();
        expect(engine.units.some((u) => u.id === first.id)).toBe(false);
        expect(engine.getBattleObjectiveRows()[0]?.label).toBe(`Hunt (1/${boarTotal})`);

        const json = engine.toJSON();
        const restored = GameEngine.fromJSON(json, 'p1', null);
        restored.registerBattleObjectives([killBoars]);
        expect(restored.getBattleObjectiveRows()[0]?.label).toBe(`Hunt (1/${boarTotal})`);

        restored.destroy();
        engine.destroy();
    });

    it('atLeastRound gates eliminate objective until the round threshold', () => {
        resetGameObjectIdCounter(1);
        const grid = new TerrainGrid(20, 20, CELL_SIZE, TerrainType.Grass);
        const tm = new TerrainManager(grid);
        const engine = new GameEngine();
        engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1, terrainManager: tm });

        const boar = createUnitFromSpawnConfig(
            {
                characterId: ENEMY_BOAR.characterId,
                name: ENEMY_BOAR.name,
                x: 200,
                y: 200,
                teamId: 'enemy',
                ownerId: 'ai',
                abilities: ENEMY_BOAR.abilities,
                aiSettings: ENEMY_BOAR.aiSettings ?? null,
            },
            engine.eventBus,
            engine,
        );
        engine.addUnit(boar);

        engine.registerBattleObjectives([
            {
                id: 'survive',
                objectiveType: ObjectiveType.Survive,
                label: 'Survive',
                toComplete: { type: 'atLeastRound', round: 3 },
            },
            {
                id: 'clear',
                objectiveType: ObjectiveType.EliminateAll,
                label: 'Clear',
                requiresCompletedId: 'survive',
                toComplete: { type: 'eliminateAllEnemies' },
            },
        ]);

        let rows = engine.getBattleObjectiveRows();
        expect(rows.map((r) => r.id)).toEqual(['survive']);
        engine.state.objectiveManager.processObjectives();
        rows = engine.getBattleObjectiveRows();
        expect(rows.find((r) => r.id === 'survive')?.completed).toBe(false);

        engine.roundNumber = 3;
        engine.state.objectiveManager.processObjectives();
        rows = engine.getBattleObjectiveRows();
        expect(rows.find((r) => r.id === 'survive')?.completed).toBe(true);
        expect(rows.find((r) => r.id === 'clear')).toBeDefined();
        expect(rows.find((r) => r.id === 'clear')?.completed).toBe(false);

        boar.hp = 0;
        engine.state.objectiveManager.processObjectives();
        expect(engine.getBattleObjectiveRows().find((r) => r.id === 'clear')?.completed).toBe(true);

        engine.destroy();
    });

    it('round-trips objective state in engine JSON', () => {
        resetGameObjectIdCounter(1);
        const engine = new GameEngine();
        engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1 });
        engine.registerBattleObjectives([{ id: 'a', label: 'A', objectiveType: ObjectiveType.EliminateAll, toComplete: { type: 'eliminateAllEnemies' } }]);
        engine.state.objectiveManager.processObjectives();

        const json = engine.toJSON();
        expect(json.objectives?.completedIds).toContain('a');

        const restored = GameEngine.fromJSON(json, 'p1', null);
        restored.registerBattleObjectives([{ id: 'a', label: 'A', objectiveType: ObjectiveType.EliminateAll, toComplete: { type: 'eliminateAllEnemies' } }]);
        expect(restored.getBattleObjectiveRows().find((r) => r.id === 'a')?.completed).toBe(true);
        restored.destroy();
        engine.destroy();
    });
});

describe('objective tile markers by objectiveType', () => {
    const area = { type: 'allUnitsNearPosition' as const, col: 5, row: 5, maxDistance: 1 };
    const tiles = [{ col: 2, row: 2 }];

    it('uses footprints only for ReachLocation by default', () => {
        const def = (objectiveType: ObjectiveType): BattleObjectiveDef => ({
            id: 'x',
            label: 'X',
            objectiveType,
            toComplete: area,
        });
        expect(getObjectiveTilesImage(def(ObjectiveType.ReachLocation))).toBe('footprint');
        for (const t of Object.values(ObjectiveType)) {
            if (t === ObjectiveType.ReachLocation) continue;
            expect(getObjectiveTilesImage(def(t))).toBeNull();
        }
    });

    it('showObjectiveTiles: false disables hints and an explicit image overrides the type default', () => {
        const base: BattleObjectiveDef = { id: 'x', label: 'X', objectiveType: ObjectiveType.ReachLocation, toComplete: area };
        expect(getObjectiveTilesImage({ ...base, showObjectiveTiles: false })).toBeNull();
        expect(getObjectiveTilesImage({ ...base, showObjectiveTiles: { image: 'glowOrb' } })).toBe('glowOrb');
    });

    it('draws no tiles for a non-move objective even when it lists explicit tiles', () => {
        const engine = new GameEngine();
        engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1 });
        engine.registerBattleObjectives([
            { id: 'go', label: 'Go', objectiveType: ObjectiveType.ReachLocation, toComplete: area },
            {
                id: 'guard',
                label: 'Guard',
                objectiveType: ObjectiveType.Protect,
                toComplete: { type: 'atLeastRound', round: 9 },
                showObjectiveTiles: { tiles },
            },
        ]);
        const markers = engine.getObjectiveTileMarkers();
        expect(markers.map((m) => m.id)).toEqual(['go']);
        expect(markers[0]!.image).toBe('footprint');
        expect(markers[0]!.tiles).toHaveLength(9);
        engine.destroy();
    });

    it('an optional objective counts awake special tiles, completes when all are awake, and is listed as optional', () => {
        const engine = new GameEngine();
        engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1 });
        const crystal = (id: string, col: number): SpecialTile => ({
            id,
            defId: 'WallCrystal',
            col,
            row: 1,
            hp: 1,
            maxHp: 1,
            dormant: true,
        });
        const a = crystal('c1', 1);
        const b = crystal('c2', 3);
        engine.addSpecialTile(a);
        engine.addSpecialTile(b);
        engine.registerBattleObjectives([
            {
                id: 'attune',
                label: 'Attune',
                objectiveType: ObjectiveType.Activate,
                optional: true,
                progress: { type: 'specialTilesActive', defId: 'WallCrystal' },
                toComplete: { type: 'allSpecialTilesActive', defId: 'WallCrystal' },
            },
        ]);
        const row = () => engine.getBattleObjectiveRows()[0];
        expect(row()).toEqual({ id: 'attune', label: 'Attune (0/2)', completed: false, optional: true });

        a.dormant = false;
        engine.state.objectiveManager.processObjectives();
        expect(row()).toMatchObject({ label: 'Attune (1/2)', completed: false });
        expect(engine.getOptionalObjectiveRows()).toEqual([{ id: 'attune', label: 'Attune', completed: false, optional: true }]);

        b.dormant = false;
        engine.state.objectiveManager.processObjectives();
        expect(row()).toMatchObject({ label: 'Attune (2/2)', completed: true });
        expect(engine.getOptionalObjectiveRows()[0]?.completed).toBe(true);
        engine.destroy();
    });
});
