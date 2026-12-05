/**
 * Tag-based objective building blocks: `noLivingUnitWithTag`, `unitsWithTagKilled` and the
 * `nearestUnitTag` marker target.
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { ENEMY_BOAR } from '../../constants/enemyConstants';
import { createUnitFromSpawnConfig } from '../units';
import type { Unit } from '../units/Unit';
import { addUnitTag, UnitTag } from '../units/unitTag';
import { TerrainGrid, CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { ObjectiveType } from '../../storylines/objectiveTypes';
import type { BattleObjectiveDef } from '../../storylines/types';
import { resolveObjectiveMarkerPoints } from '../../ui/components/ObjectiveMarkerOverlay';

function makeEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const tm = new TerrainManager(new TerrainGrid(20, 20, CELL_SIZE, TerrainType.Grass));
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1, terrainManager: tm });
    return engine;
}

function spawn(engine: GameEngine, x: number, y: number, opts: { tag?: UnitTag; ownerId?: string } = {}): Unit {
    const unit = createUnitFromSpawnConfig(
        {
            characterId: ENEMY_BOAR.characterId,
            name: ENEMY_BOAR.name,
            x,
            y,
            teamId: opts.ownerId ? 'player' : 'enemy',
            ownerId: opts.ownerId ?? 'ai',
            abilities: ENEMY_BOAR.abilities,
            aiSettings: ENEMY_BOAR.aiSettings ?? null,
        },
        engine.eventBus,
        engine,
    );
    if (opts.tag) addUnitTag(unit, opts.tag);
    engine.addUnit(unit, 'initialGameSpawn');
    return unit;
}

function kill(engine: GameEngine, unit: Unit): void {
    unit.hp = 0;
    unit.active = false;
    engine.state.objectiveManager.processObjectives();
}

const cleanUp: BattleObjectiveDef = {
    id: 'clean_up',
    objectiveType: ObjectiveType.KillTarget,
    label: 'Clean up',
    toComplete: { type: 'noLivingUnitWithTag', tag: UnitTag.GardenNode },
    progress: { type: 'unitsWithTagKilled', tag: UnitTag.GardenNode },
};

describe('tag-based objectives', () => {
    it('counts tagged kills against the number of tagged units seen, and completes with the last one', () => {
        const engine = makeEngine();
        const nodes = [100, 200, 300].map((x) => spawn(engine, x, 100, { tag: UnitTag.GardenNode }));
        const bystander = spawn(engine, 400, 100);
        engine.registerBattleObjectives([cleanUp]);
        engine.state.objectiveManager.processObjectives();
        const label = () => engine.getBattleObjectiveRows()[0]?.label;

        expect(label()).toBe('Clean up (0/3)');
        kill(engine, nodes[0]);
        expect(label()).toBe('Clean up (1/3)');
        expect(engine.isObjectiveCompleted('clean_up')).toBe(false);

        kill(engine, nodes[1]);
        expect(engine.isObjectiveCompleted('clean_up')).toBe(false);
        kill(engine, nodes[2]);
        expect(label()).toBe('Clean up (3/3)');
        expect(engine.isObjectiveCompleted('clean_up')).toBe(true);
        expect(bystander.isAlive()).toBe(true);

        // Counts survive the bodies being removed.
        engine.state.unitManager.cleanupInactive();
        expect(label()).toBe('Clean up (3/3)');
        engine.destroy();
    });

    it('counts the tagged units already on the map before the first objective pass', () => {
        const engine = makeEngine();
        [100, 200, 300].forEach((x) => spawn(engine, x, 100, { tag: UnitTag.GardenNode }));
        engine.registerBattleObjectives([cleanUp]);

        expect(engine.getBattleObjectiveRows()[0]?.label).toBe('Clean up (0/3)');
        engine.destroy();
    });

    it('uses a fixed total and keeps the seen set across a checkpoint', () => {
        const engine = makeEngine();
        const nodes = [100, 200].map((x) => spawn(engine, x, 100, { tag: UnitTag.GardenNode }));
        const fixed: BattleObjectiveDef = {
            ...cleanUp,
            progress: { type: 'unitsWithTagKilled', tag: UnitTag.GardenNode, total: 5 },
        };
        engine.registerBattleObjectives([fixed]);
        kill(engine, nodes[0]);
        expect(engine.getBattleObjectiveRows()[0]?.label).toBe('Clean up (1/5)');

        const restored = GameEngine.fromJSON(engine.toJSON(), 'p1', null);
        restored.registerBattleObjectives([cleanUp]);
        expect(restored.getBattleObjectiveRows()[0]?.label).toBe('Clean up (1/2)');
        restored.destroy();
        engine.destroy();
    });

    it('marks the nearest living tagged unit to the local hero and moves on when it dies', () => {
        const engine = makeEngine();
        spawn(engine, 100, 100, { ownerId: 'p1' });
        const far = spawn(engine, 600, 100, { tag: UnitTag.GardenNode });
        const near = spawn(engine, 250, 100, { tag: UnitTag.GardenNode });
        const target = { type: 'nearestUnitTag' as const, tag: UnitTag.GardenNode };

        let points = resolveObjectiveMarkerPoints(engine, target);
        expect(points).toHaveLength(1);
        expect(points[0].x).toBe(near.x);

        near.hp = 0;
        points = resolveObjectiveMarkerPoints(engine, target);
        expect(points).toHaveLength(1);
        expect(points[0].x).toBe(far.x);

        far.hp = 0;
        expect(resolveObjectiveMarkerPoints(engine, target)).toHaveLength(0);
        engine.destroy();
    });
});
