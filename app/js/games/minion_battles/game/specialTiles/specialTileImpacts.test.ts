/**
 * Special tiles woken by abilities (`wokenByAbilities`): a real Crystal Ram cast cracks a brace in its lane and
 * leaves one beside it, and a charge that no brace lists cracks nothing.
 */
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { TerrainGrid, CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { createUnitFromSpawnConfig } from '../units';
import type { Unit } from '../units/Unit';
import { executeUnitAbility } from '../units/unitAbilityLifecycle';
import { getAbility } from '../../abilities/AbilityRegistry';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { CRYSTAL_RAM_ABILITY_ID } from '../../card_defs/14_enemy_court_magician/courtMagicianConstants';
import { ENEMY_BOAR, ENEMY_COURT_CRYSTAL } from '../../constants/enemyConstants';
import { CRUCIBLE_BRACE_TILE_DEFAULTS } from '../../storylines/specialTileDefs';
import type { EnemySpawnDef } from '../../storylines/types';
import type { SpecialTile } from './SpecialTile';
import { wakeTilesHitBy } from './specialTileImpacts';

const ROW = 10;
const BOAR_CHARGE_ABILITY_ID = '0006';

const centre = (cell: number) => (cell + 0.5) * CELL_SIZE;

function setupEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const grid = new TerrainGrid(20, 20, CELL_SIZE, TerrainType.Grass);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1, terrainManager: new TerrainManager(grid), aiControllerId: null });
    engine.setMissionLightConfig(false, 0);
    // A battle with no living hero is lost after its first tick; this one stands well out of every lane.
    const hero = createUnitFromSpawnConfig(
        { characterId: 'player', name: 'P', x: centre(1), y: centre(1), teamId: 'player', ownerId: 'p1', abilities: ['0104'] },
        engine.eventBus,
        engine,
    );
    engine.addUnit(hero, 'initialGameSpawn');
    return engine;
}

function addBrace(engine: GameEngine, col: number, row: number): SpecialTile {
    engine.addSpecialTile({ ...CRUCIBLE_BRACE_TILE_DEFAULTS, id: `brace_${col}_${row}`, col, row, hp: 1, maxHp: 1 });
    return engine.specialTiles[engine.specialTiles.length - 1]!;
}

function addCharger(engine: GameEngine, spawn: EnemySpawnDef, col: number): Unit {
    const unit = createUnitFromSpawnConfig(
        { ...spawn, x: centre(col), y: centre(ROW), ownerId: 'ai', unitAITreeId: 'none' },
        engine.eventBus,
        engine,
    );
    engine.addUnit(unit, 'initialGameSpawn');
    return unit;
}

/** Cast `abilityId` due east from `unit` and run the engine until the lunge is over. */
function chargeEast(engine: GameEngine, unit: Unit, abilityId: string): void {
    executeUnitAbility(unit, getAbility(abilityId)!, [{ type: 'pixel', position: { x: unit.x + 200, y: unit.y } }], engine);
    for (let i = 0; i < 120; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

describe('charges that hit special tiles', () => {
    it('Crystal Ram cracks a brace in its lane and misses one beside it', () => {
        const engine = setupEngine();
        const inLane = addBrace(engine, 8, ROW);
        const beside = addBrace(engine, 8, ROW + 3);
        const crystal = addCharger(engine, ENEMY_COURT_CRYSTAL, 5);
        // Aim jitter is for AI units; the lane has to be exact here.
        crystal.moveJitter = 0.5;

        chargeEast(engine, crystal, CRYSTAL_RAM_ABILITY_ID);

        expect(inLane.dormant).toBe(false);
        expect(beside.dormant).toBe(true);
        // The tile does not stop the charge.
        expect(crystal.x).toBeGreaterThan(centre(8));
        engine.destroy();
    });

    it('a boar charge cracks nothing', () => {
        const engine = setupEngine();
        const brace = addBrace(engine, 6, ROW);
        const boar = addCharger(engine, ENEMY_BOAR, 5);
        boar.moveJitter = 0.5;

        chargeEast(engine, boar, BOAR_CHARGE_ABILITY_ID);

        expect(boar.x).toBeGreaterThan(centre(6));
        expect(brace.dormant).toBe(true);
        engine.destroy();
    });

    it('wakes a locked brace whose cell the capsule only clips', () => {
        const engine = setupEngine();
        const brace = addBrace(engine, 8, ROW);
        brace.activationLocked = true;
        const y = ROW * CELL_SIZE - 10;
        const sweep = (radius: number) =>
            wakeTilesHitBy(engine, CRYSTAL_RAM_ABILITY_ID, { x: centre(5), y }, { x: centre(11), y }, radius);

        expect(sweep(9)).toEqual([]);
        expect(sweep(11)).toEqual([brace]);
        expect(sweep(11)).toEqual([]);
        engine.destroy();
    });
});
