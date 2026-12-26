/** Gate director on full engine ticks: what it blocks and when, the floor under it, and whom it waits for. */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../../abilities/AbilityRegistry';
import { Movement } from '../../../resources/Movement';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { BaseMissionDef } from '../../../storylines/BaseMissionDef';
import { LIGHT_NODE_CORE, LIGHT_NODE_WORD_COMMAND, LIGHT_TREE_ID } from '../../../../../researchTrees/trees/light';
import { setBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import { GameEngine } from '../../GameEngine';
import { LANTERNITE_NEST_CHARACTER_ID } from '../../lanternite/lanternitePulse';
import type { Unit } from '../../units/Unit';
import { UnitTag } from '../../units/unitTag';
import { GATE_DIRECTOR, touchesCellArea, type GateDirectorConfig, type GateDirectorState } from './gateDirector';

const GRID = 14;
const TICKS_PER_SEC = 60;
const ID = 'gate';
const OPEN = 'gate_open';
const MOVE_SECONDS = 1;
/** Two cells with a different floor each, so a mix-up when it is put back shows. */
const AREA = { col: 6, row: 5, cols: 1, rows: 2 };
const FLOOR = [TerrainType.Dirt, TerrainType.Gravel];
const SEALED = [TerrainType.SealedFloor, TerrainType.SealedFloor];
const FAR = cellCentre({ col: 1, row: 1 });
const DODGE_ID = '0101';
/** Left edge of the doorway, half way down it. */
const DOORSTEP = { x: AREA.col * CELL_SIZE, y: (AREA.row + 1) * CELL_SIZE };

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function setup(config: Partial<GateDirectorConfig> = {}, heroAt = FAR, abilities: string[] = []): { engine: GameEngine; hero: Unit } {
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    FLOOR.forEach((floor, i) => engine.terrainManager!.replaceFloorTile(AREA.col, AREA.row + i, floor));
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...heroAt, abilities });
    if (config.startsOpen) tell(engine, 1);
    engine.directorManager.add({
        type: 'gate',
        id: ID,
        area: AREA,
        openVariable: OPEN,
        moveSeconds: MOVE_SECONDS,
        ...config,
    });
    return { engine, hero };
}

const tell = (engine: GameEngine, open: 0 | 1): void => setBattleVariable(engine, OPEN, open);
const stateOf = (engine: GameEngine): GateDirectorState => engine.directorManager.getState(ID, GATE_DIRECTOR)!;
const floorOf = (engine: GameEngine): TerrainType[] =>
    FLOOR.map((_, i) => engine.terrainManager!.getEffectiveTerrainType(AREA.col, AREA.row + i));

function step(engine: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

describe('gate: moving', () => {
    it('starts shut, blocks until it is all the way open, then gives the floor back', () => {
        const { engine } = setup();
        expect(floorOf(engine)).toEqual(SEALED);
        step(engine, 0.5);
        expect(stateOf(engine).openness).toBe(0);

        tell(engine, 1);
        step(engine, MOVE_SECONDS * 0.9);
        expect(stateOf(engine).openness).toBeCloseTo(0.9);
        expect(floorOf(engine)).toEqual(SEALED);
        step(engine, MOVE_SECONDS * 0.2);
        expect(stateOf(engine)).toMatchObject({ openness: 1, floor: null });
        expect(floorOf(engine)).toEqual(FLOOR);
    });

    it('starts open, and blocks from the moment it starts to shut', () => {
        const { engine } = setup({ startsOpen: true });
        step(engine, 0.5);
        expect(floorOf(engine)).toEqual(FLOOR);

        tell(engine, 0);
        step(engine, 0.1);
        expect(stateOf(engine).openness).toBeCloseTo(0.9);
        expect(floorOf(engine)).toEqual(SEALED);
        step(engine, MOVE_SECONDS);
        expect(stateOf(engine).openness).toBe(0);
    });

    it('turns round where it is, however often it is told to, and never loses the floor', () => {
        const { engine } = setup({ startsOpen: true });
        tell(engine, 0);
        step(engine, 0.5);
        expect(stateOf(engine).openness).toBeCloseTo(0.5);
        tell(engine, 1);
        step(engine, 0.2);
        expect(stateOf(engine).openness).toBeCloseTo(0.7);
        expect(floorOf(engine)).toEqual(SEALED);

        for (const open of [0, 1, 0, 1] as const) {
            tell(engine, open);
            step(engine, 0.1);
            expect(floorOf(engine)).toEqual(SEALED);
        }
        step(engine, MOVE_SECONDS);
        expect(floorOf(engine)).toEqual(FLOOR);
    });

    it('stays as it starts without a variable', () => {
        const { engine } = setup({ openVariable: undefined });
        tell(engine, 1);
        step(engine, MOVE_SECONDS * 2);
        expect(floorOf(engine)).toEqual(SEALED);
        expect(stateOf(engine).openness).toBe(0);
    });

    it('stands still while world time does', () => {
        const { engine } = setup();
        tell(engine, 1);
        step(engine, 0.5);
        const { openness } = stateOf(engine);
        for (let i = 0; i < 100; i++) engine.directorManager.tick(0);
        expect(stateOf(engine).openness).toBe(openness);
    });
});

describe('gate: never on anybody', () => {
    it('waits for a body that only reaches into the doorway', () => {
        const { engine, hero } = setup({ startsOpen: true }, { ...DOORSTEP, x: DOORSTEP.x - 5 });
        tell(engine, 0);
        step(engine, 1);
        expect(floorOf(engine)).toEqual(FLOOR);

        hero.x = DOORSTEP.x - hero.radius - 1;
        step(engine, 0.1);
        expect(floorOf(engine)).toEqual(SEALED);
    });

    it('does not wait for a structure, which would never leave', () => {
        const { engine, hero } = setup({ startsOpen: true }, DOORSTEP);
        hero.tags.push(UnitTag.Structure);
        tell(engine, 0);
        step(engine, 0.1);
        expect(floorOf(engine)).toEqual(SEALED);
    });

    it('waits for its clear area as well as for its own doorway', () => {
        const clearArea = { ...AREA, col: AREA.col + 1, cols: 3 };
        const { engine, hero } = setup({ startsOpen: true, clearArea }, cellCentre({ col: AREA.col + 3, row: AREA.row }));
        tell(engine, 0);
        step(engine, 0.5);
        expect(floorOf(engine)).toEqual(FLOOR);

        Object.assign(hero, cellCentre(AREA));
        step(engine, 0.5);
        expect(floorOf(engine)).toEqual(FLOOR);

        Object.assign(hero, FAR);
        step(engine, 0.1);
        expect(floorOf(engine)).toEqual(SEALED);
    });

    it('waits for a hero who fell in the doorway, from the very tick of the fall', () => {
        const { engine, hero } = setup({ startsOpen: true }, cellCentre(AREA));
        spawnTinyPlayerUnit(engine, { playerId: 'tiny_p2', ...FAR, abilities: [] });
        step(engine, 0.1);
        tell(engine, 0);
        hero.takeDamage(hero.maxHp * 10, null, engine.eventBus);
        step(engine, 1, () => expect(floorOf(engine)).toEqual(FLOOR));
        expect(engine.getCorpses().map((c) => c.unit.id)).toEqual([hero.id]);

        Object.assign(engine.getCorpses()[0]!.unit, FAR);
        step(engine, 0.1);
        expect(floorOf(engine)).toEqual(SEALED);
    });
});

describe('gate: somebody who is dashing through', () => {
    it('waits until they are through', () => {
        const before = { x: (AREA.col - 1.5) * CELL_SIZE, y: (AREA.row + 0.5) * CELL_SIZE };
        const { engine, hero } = setup({ startsOpen: true }, before, [DODGE_ID]);
        hero.attachResource(new Movement(), engine.eventBus);
        const { hp } = hero;
        const beyond = { x: (AREA.col + 2) * CELL_SIZE, y: hero.y };
        engine.state.orderMgr.applyOrder({ unitId: hero.id, abilityId: DODGE_ID, targets: [{ type: 'pixel', position: beyond }] });
        step(engine, 0.05);
        // They are on their way, and not yet in the doorway.
        expect(hero.x + hero.radius).toBeLessThan(AREA.col * CELL_SIZE);
        tell(engine, 0);
        step(engine, 1 + MOVE_SECONDS);
        expect(hero.x).toBeGreaterThan((AREA.col + AREA.cols) * CELL_SIZE);
        expect(hero.hp).toBe(hp);
        expect(floorOf(engine)).toEqual(SEALED);
    });
});

describe('gate: when a mission starts', () => {
    it('nobody is placed in a gate that is shut', () => {
        const area = { col: 0, row: 4, cols: 1, rows: 3 };
        class GateMission extends BaseMissionDef {
            missionId = 'test_gate';
            name = 'Test Gate';
            missionType = 'battle' as const;
            worldWidth = GRID * CELL_SIZE;
            worldHeight = GRID * CELL_SIZE;
            enemies = [];
            playerSpawnPoints = [{ col: 3, row: 5 }];
            directors = [{ type: 'gate' as const, id: ID, area }];
            createTerrain = () => new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass);
        }
        const engine = new GameEngine();
        engines.push(engine);
        const mission = new GateMission();
        const terrainManager = new TerrainManager(mission.createTerrain());
        engine.prepareForNewGame({ localPlayerId: TINY_BATTLE_PLAYER_ID, randomSeed: 1, terrainManager });
        // Their nest goes beside them, towards the edge the gate is in.
        mission.initializeGameState(engine, {
            playerUnits: [{ playerId: TINY_BATTLE_PLAYER_ID, name: 'Hero', portraitId: 'warrior' }],
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            eventBus: engine.eventBus,
            terrainManager,
            equippedItemsByPlayer: { [TINY_BATTLE_PLAYER_ID]: ['004'] },
            playerResearchTreesByPlayer: {
                [TINY_BATTLE_PLAYER_ID]: { [LIGHT_TREE_ID]: [LIGHT_NODE_CORE, LIGHT_NODE_WORD_COMMAND] },
            },
        });
        const nest = engine.units.find((u) => u.characterId === LANTERNITE_NEST_CHARACTER_ID)!;
        expect(nest).toBeDefined();
        expect(touchesCellArea(area, nest)).toBe(false);
        expect(touchesCellArea({ ...area, col: area.col + 1 }, nest)).toBe(true);
    });
});

describe('gate: checkpoint', () => {
    function restore(from: GameEngine): GameEngine {
        const terrain = new TerrainManager(new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass));
        const json = JSON.parse(JSON.stringify(from.toJSON()));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, terrain, { inferMissingOrderPause: false });
        engines.push(restored);
        expect(restored.directorManager.toJSON()).toEqual(from.directorManager.toJSON());
        return restored;
    }

    it.each([
        ['opening', false, 1],
        ['shutting', true, 0],
    ] as const)('in the middle of %s, it goes on from where it was', (_, startsOpen, open) => {
        const { engine } = setup({ startsOpen });
        tell(engine, open);
        step(engine, MOVE_SECONDS / 2);
        const restored = restore(engine);
        expect(floorOf(restored)).toEqual(SEALED);

        step(engine, MOVE_SECONDS / 4);
        step(restored, MOVE_SECONDS / 4);
        expect(stateOf(restored)).toEqual(stateOf(engine));

        // The floor it had before the checkpoint comes back after it.
        tell(restored, 1);
        step(restored, MOVE_SECONDS * 2);
        expect(floorOf(restored)).toEqual(FLOOR);
    });
});
