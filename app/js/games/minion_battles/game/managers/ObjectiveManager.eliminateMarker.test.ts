/**
 * "Eliminate them" objectives point at the last few enemies left (lobby 223D34: two Snapjaws rooted in the dark
 * crossroads, far from the hall, kept The Crossroads' eliminate objective open with nothing on screen to say why).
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
import { ObjectiveType, objectiveMarkerOf, REMAINING_ENEMIES_MARKER_MAX } from '../../storylines/objectiveTypes';
import type { BattleObjectiveDef } from '../../storylines/types';
import { resolveObjectiveMarkerPoints } from '../../ui/components/ObjectiveMarkerOverlay';

function makeEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const tm = new TerrainManager(new TerrainGrid(40, 40, CELL_SIZE, TerrainType.Grass));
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

const eliminate: BattleObjectiveDef = {
    id: 'eliminate_them',
    objectiveType: ObjectiveType.EliminateAll,
    label: 'Eliminate them',
    toComplete: { type: 'eliminateAllEnemies' },
};

describe('eliminate-all objective marker', () => {
    it('marks every enemy still standing once only the last few are left, with an off-screen pointer', () => {
        const engine = makeEngine();
        spawn(engine, 100, 100, { ownerId: 'p1' });
        const enemies = Array.from({ length: REMAINING_ENEMIES_MARKER_MAX + 1 }, (_, i) => spawn(engine, 400 + i * 150, 900));
        // Clones never count toward `eliminateAllEnemies`, so they are never marked either.
        spawn(engine, 300, 300, { tag: UnitTag.Clone });

        const marker = objectiveMarkerOf(eliminate);
        expect(marker?.enable).toBe(true);
        expect(marker?.showOffscreen).toBe(true);

        // Still a crowd: no markers.
        expect(resolveObjectiveMarkerPoints(engine, marker!.target)).toHaveLength(0);

        enemies[0].hp = 0;
        const points = resolveObjectiveMarkerPoints(engine, marker!.target);
        expect(points.map((p) => p.x).sort()).toEqual(enemies.slice(1).map((u) => u.x).sort());

        for (const u of enemies) u.hp = 0;
        expect(resolveObjectiveMarkerPoints(engine, marker!.target)).toHaveLength(0);
        engine.destroy();
    });

    it('firstOf marks the main target while it lives, then the stragglers, then nothing', () => {
        const engine = makeEngine();
        const nest = spawn(engine, 400, 400, { tag: UnitTag.Structure });
        const straggler = spawn(engine, 900, 900);
        const xs = () =>
            resolveObjectiveMarkerPoints(engine, {
                type: 'firstOf',
                targets: [{ type: 'unitTag', tag: UnitTag.Structure }, { type: 'remainingEnemies' }],
            }).map((p) => p.x);

        expect(xs()).toEqual([nest.x]);
        nest.hp = 0;
        expect(xs()).toEqual([straggler.x]);
        straggler.hp = 0;
        expect(xs()).toEqual([]);
        engine.destroy();
    });

    it("an objective's own marker config wins over its type's default", () => {
        expect(objectiveMarkerOf({ ...eliminate, showObjectiveMarker: { enable: false, target: { type: 'remainingEnemies' }, showOffscreen: false } })?.enable).toBe(false);
        expect(objectiveMarkerOf({ ...eliminate, objectiveType: ObjectiveType.Survive })).toBeNull();
    });
});
