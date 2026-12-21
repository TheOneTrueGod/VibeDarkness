/**
 * `exitAfterObjective` (the exit stays hidden and cannot complete before a gate objective) and the
 * `UnitTag.ObjectiveTarget` kill-count onslaught pattern: a `unitsWithTagKilled` objective that completes
 * from its own progress.
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../../game/GameObject';
import { UnitTag } from '../../../../game/units/unitTag';
import { TerrainManager } from '../../../../terrain/TerrainManager';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { resolveParallelOrderPause } from '../../../../testing/runner/SimulationRunner';
import { ObjectiveType } from '../../../objectiveTypes';
import type { BattleObjectiveDef, LevelEvent } from '../../../types';
import { registerWorldOfDarknessSegments } from '../../registerSegments';
import { SEGMENT_61_47_CROSSROADS } from '../../MapSegments/castle/61_47_crossroads';
import { COURTYARD_ENTRY_SOUTH } from '../../MapSegments/61_48_castle_courtyard';
import { CASTLE_EXIT_OBJECTIVE_ID, castlePoi, defineCastleMission, type CastleMission } from './castleMission';

registerWorldOfDarknessSegments();

const ONSLAUGHT_ID = 'test_onslaught';
const ONSLAUGHT_TOTAL = 3;
const EXIT = castlePoi(SEGMENT_61_47_CROSSROADS, '61_47_exit_north');

const onslaught: BattleObjectiveDef = {
    id: ONSLAUGHT_ID,
    objectiveType: ObjectiveType.KillTarget,
    label: 'Survive the onslaught',
    progress: { type: 'unitsWithTagKilled', tag: UnitTag.ObjectiveTarget, total: ONSLAUGHT_TOTAL },
    toComplete: { type: 'objectiveProgressAtLeast', objectiveId: ONSLAUGHT_ID, fraction: 1 },
};

const taggedWave: LevelEvent = {
    type: 'spawnWave',
    trigger: { afterSeconds: 1 },
    spawns: [
        {
            characterId: 'dark_wolf',
            spawnBehaviour: 'anywhere',
            spawnCount: ONSLAUGHT_TOTAL,
            unitAITreeId: 'hunt',
            unitTags: [UnitTag.ObjectiveTarget],
        },
    ],
};

const GATED = defineCastleMission({
    id: 'test_castle_exit_gate',
    name: 'Test Exit Gate',
    description: 'Exit gated behind a kill-count objective.',
    rooms: ['61_48_castle_courtyard', '61_47_crossroads'],
    entry: { id: '61_48_entry_south', ...COURTYARD_ENTRY_SOUTH },
    exit: EXIT,
    exitAfterObjective: ONSLAUGHT_ID,
    objectives: [onslaught],
    spawnPreset: 'castle_boss',
    levelEvents: [taggedWave],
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
    engine.registerBattleObjectives(mission.battleObjectives ?? []);
    return engine;
}

function step(engine: GameEngine, ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

function stepUntil(engine: GameEngine, done: () => boolean, maxTicks = 3000): void {
    let guard = 0;
    while (!done() && guard++ < maxTicks) step(engine, 1);
}

const taggedUnits = (engine: GameEngine) => engine.units.filter((u) => u.tags.includes(UnitTag.ObjectiveTarget));

function moveHeroToExit(engine: GameEngine): void {
    const hero = engine.units.find((u) => u.isPlayerControlled())!;
    hero.x = (EXIT.col + 0.5) * CELL_SIZE;
    hero.y = (EXIT.row + 0.5) * CELL_SIZE;
    hero.clearMovement();
}

describe('castle exitAfterObjective', () => {
    it('gates the exit objective on the named objective', () => {
        const exit = GATED.battleObjectives.find((o) => o.id === CASTLE_EXIT_OBJECTIVE_ID)!;
        expect(exit.requiresCompletedId).toBe(ONSLAUGHT_ID);
        const ungated = defineCastleMission({
            id: 'test_castle_exit_ungated',
            name: 'Ungated',
            description: 'No gate.',
            rooms: ['61_48_castle_courtyard', '61_47_crossroads'],
            entry: { id: '61_48_entry_south', ...COURTYARD_ENTRY_SOUTH },
            exit: EXIT,
            spawnPreset: 'castle_boss',
        });
        expect(ungated.battleObjectives[0]!.requiresCompletedId).toBeUndefined();
    });

    it('standing on the exit before the gate objective completes does not complete it; afterwards it does', () => {
        const engine = initMission(GATED);
        const rows = () => engine.getBattleObjectiveRows().map((r) => r.id);
        expect(rows()).not.toContain(CASTLE_EXIT_OBJECTIVE_ID);

        moveHeroToExit(engine);
        stepUntil(engine, () => taggedUnits(engine).length >= ONSLAUGHT_TOTAL);
        step(engine, 60);
        expect(engine.isObjectiveCompleted(CASTLE_EXIT_OBJECTIVE_ID)).toBe(false);
        expect(rows()).not.toContain(CASTLE_EXIT_OBJECTIVE_ID);
        expect(engine.state.levelEventManager.isTerminal).toBe(false);

        for (const u of taggedUnits(engine)) {
            u.hp = 0;
            u.active = false;
        }
        moveHeroToExit(engine);
        stepUntil(engine, () => engine.state.levelEventManager.isTerminal, 300);
        expect(engine.isObjectiveCompleted(ONSLAUGHT_ID)).toBe(true);
        expect(engine.isObjectiveCompleted(CASTLE_EXIT_OBJECTIVE_ID)).toBe(true);
        expect(engine.state.levelEventManager.getTerminalOutcome()).toEqual({ kind: 'victory', missionResult: 'victory' });
        engine.destroy();
    });
});

describe('kill-count objective on UnitTag.ObjectiveTarget', () => {
    it('applies a spawn entry\'s unitTags to the spawned units', () => {
        const engine = initMission(GATED);
        stepUntil(engine, () => taggedUnits(engine).length >= ONSLAUGHT_TOTAL);
        expect(taggedUnits(engine)).toHaveLength(ONSLAUGHT_TOTAL);
        engine.destroy();
    });

    it('completes from its own progress once every tagged unit has died, and counts as it goes', () => {
        const engine = initMission(GATED);
        stepUntil(engine, () => taggedUnits(engine).length >= ONSLAUGHT_TOTAL);
        const units = taggedUnits(engine);
        const label = () => engine.getBattleObjectiveRows().find((r) => r.id === ONSLAUGHT_ID)?.label;
        expect(label()).toBe(`Survive the onslaught (0/${ONSLAUGHT_TOTAL})`);

        units.slice(0, ONSLAUGHT_TOTAL - 1).forEach((u) => {
            u.hp = 0;
            u.active = false;
        });
        step(engine, 2);
        expect(label()).toBe(`Survive the onslaught (${ONSLAUGHT_TOTAL - 1}/${ONSLAUGHT_TOTAL})`);
        expect(engine.isObjectiveCompleted(ONSLAUGHT_ID)).toBe(false);

        units[ONSLAUGHT_TOTAL - 1]!.hp = 0;
        units[ONSLAUGHT_TOTAL - 1]!.active = false;
        step(engine, 2);
        expect(engine.isObjectiveCompleted(ONSLAUGHT_ID)).toBe(true);
        engine.destroy();
    });
});
