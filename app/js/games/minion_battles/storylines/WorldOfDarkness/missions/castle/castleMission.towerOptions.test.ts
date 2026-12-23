/**
 * Castle builder options: `victoryAlsoRequires`, placed enemies at an exact point (kept on blocked
 * ground), `wallCrystalExcludedCells`, `movedWallCrystals`, `addedWallCrystals`, opening enemies on overridden terrain and `initialBattleVariables`.
 */
import { describe, it, expect, vi } from 'vitest';
import { GameEngine } from '../../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../../game/GameObject';
import { getBattleVariable, setBattleVariable } from '../../../../game/battleVariables';
import { TerrainManager } from '../../../../terrain/TerrainManager';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { TerrainType } from '../../../../terrain/TerrainType';
import { resolveParallelOrderPause } from '../../../../testing/runner/SimulationRunner';
import { registerWorldOfDarknessSegments } from '../../registerSegments';
import { SEGMENT_61_47_CROSSROADS } from '../../MapSegments/castle/61_47_crossroads';
import { COURTYARD_ENTRY_SOUTH } from '../../MapSegments/61_48_castle_courtyard';
import { ENEMY_DARK_WOLF } from '../../../../constants/enemyConstants';
import { castlePoi, defineCastleMission, type CastleMission, type CastleMissionConfig } from './castleMission';

registerWorldOfDarknessSegments();

const EXIT = castlePoi(SEGMENT_61_47_CROSSROADS, '61_47_exit_north');
const BASE: CastleMissionConfig = {
    id: 'test_castle_tower_options',
    name: 'Test Options',
    description: 'Builder options.',
    rooms: ['61_48_castle_courtyard', '61_47_crossroads'],
    entry: { id: '61_48_entry_south', ...COURTYARD_ENTRY_SOUTH },
    exit: EXIT,
    spawnPreset: 'castle_standard',
};

function initMission(mission: CastleMission, engine = new GameEngine()): GameEngine {
    resetGameObjectIdCounter(1);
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

const centre = (c: { col: number; row: number }) => ({ x: (c.col + 0.5) * CELL_SIZE, y: (c.row + 0.5) * CELL_SIZE });
const cellOf = (u: { x: number; y: number }) => ({ col: Math.floor(u.x / CELL_SIZE), row: Math.floor(u.y / CELL_SIZE) });
const enemiesOf = (engine: GameEngine) => engine.units.filter((u) => u.teamId === 'enemy');
const wallCrystalCells = (engine: GameEngine) =>
    engine.specialTiles.filter((t) => t.defId === 'WallCrystal').map((t) => ({ col: t.col, row: t.row }));

describe('castle victoryAlsoRequires', () => {
    it('holds victory back until the extra condition is met too', () => {
        const engine = initMission(
            defineCastleMission({
                ...BASE,
                victoryAlsoRequires: [{ type: 'battleVariableAtLeast', variable: 'test_ending_done', value: 1 }],
            }),
        );
        const hero = engine.units.find((u) => u.isPlayerControlled())!;
        Object.assign(hero, centre(EXIT));
        hero.clearMovement();
        step(engine, 120);
        expect(engine.state.levelEventManager.isTerminal).toBe(false);

        setBattleVariable(engine, 'test_ending_done', 1);
        step(engine, 120);
        expect(engine.state.levelEventManager.getTerminalOutcome()).toEqual({ kind: 'victory', missionResult: 'victory' });
        engine.destroy();
    });
});

describe('castle placed enemy position and keepOnBlockedGround', () => {
    const grid = defineCastleMission(BASE).createTerrain();
    /** A blocked cell's corner-offset point, so an exact position differs from any cell centre. */
    const blockedPoint = (() => {
        for (let row = 1; row < grid.height; row++) {
            for (let col = 1; col < grid.width; col++) {
                const point = { x: col * CELL_SIZE + 3, y: row * CELL_SIZE + 5 };
                if (!grid.isPassable(point.x, point.y)) return point;
            }
        }
        throw new Error('no blocked cell');
    })();
    const placedWolf = (keepOnBlockedGround?: boolean) => {
        const engine = initMission(
            defineCastleMission({
                ...BASE,
                spawnPreset: 'castle_scripted',
                placedEnemies: [{ template: ENEMY_DARK_WOLF, position: blockedPoint, keepOnBlockedGround }],
            }),
        );
        const wolf = enemiesOf(engine)[0]!;
        const at = { x: wolf.x, y: wolf.y };
        engine.destroy();
        return at;
    };

    it('stands at the exact point, blocked or not, when kept there', () => {
        expect(placedWolf(true)).toEqual(blockedPoint);
    });

    it('is otherwise moved to open ground', () => {
        const at = placedWolf();
        expect(grid.isPassable(at.x, at.y)).toBe(true);
    });

    it('needs a cell or a point', () => {
        expect(() => defineCastleMission({ ...BASE, placedEnemies: [{ template: ENEMY_DARK_WOLF }] })).toThrow(/placed enemy/);
    });
});

describe('castle wallCrystalExcludedCells', () => {
    it('leaves the excluded wall cells without a crystal', () => {
        const before = initMission(defineCastleMission(BASE));
        const excluded = wallCrystalCells(before)[0]!;
        const after = initMission(defineCastleMission({ ...BASE, wallCrystalExcludedCells: [excluded] }));
        expect(wallCrystalCells(after)).not.toContainEqual(excluded);
        before.destroy();
        after.destroy();
    });
});

describe('castle movedWallCrystals', () => {
    it('moves the crystal at `from` and leaves the others where they were', () => {
        const before = initMission(defineCastleMission(BASE));
        const [from, ...others] = wallCrystalCells(before);
        const to = { col: from!.col, row: from!.row + 1 };
        const after = initMission(defineCastleMission({ ...BASE, movedWallCrystals: [{ from: from!, to }] }));
        expect(wallCrystalCells(after)).toEqual([to, ...others]);
        before.destroy();
        after.destroy();
    });
});

describe('castle addedWallCrystals', () => {
    it('adds a sleeping crystal, once, and leaves the generated ones where they were', () => {
        const before = initMission(defineCastleMission(BASE));
        const generated = wallCrystalCells(before);
        const extra = { col: 0, row: 1 };
        expect(generated).not.toContainEqual(extra);
        const after = initMission(defineCastleMission({ ...BASE, addedWallCrystals: [extra, generated[0]!] }));
        expect(wallCrystalCells(after)).toEqual([...generated, extra]);
        expect(after.specialTiles.find((t) => t.col === extra.col && t.row === extra.row)?.dormant).toBe(true);
        before.destroy();
        after.destroy();
    });
});

describe('castle opening enemies on overridden terrain', () => {
    it('skips an enemySpawn point the mission has walled off', () => {
        const before = initMission(defineCastleMission(BASE));
        const walled = cellOf(enemiesOf(before)[0]!);
        const mission = defineCastleMission({ ...BASE, terrainOverrides: [{ ...walled, terrain: TerrainType.Brick }] });
        const after = initMission(mission);
        const spawnPoints = mission.composeMap()!.pois.filter((p) => p.type === 'enemySpawn');
        for (const u of enemiesOf(after)) {
            const cell = cellOf(u);
            expect(cell).not.toEqual(walled);
            // On another spawn point, not shoved onto whatever open cell was nearest the walled one.
            expect(spawnPoints.some((p) => p.col === cell.col && p.row === cell.row)).toBe(true);
        }
        before.destroy();
        after.destroy();
    });
});

describe('castle initialBattleVariables', () => {
    it('sets them before directors are created', () => {
        const engine = new GameEngine();
        const seen: number[] = [];
        vi.spyOn(engine.state.directorManager, 'add').mockImplementation(() => {
            seen.push(getBattleVariable(engine, 'test_seals'));
            return undefined as never;
        });
        const mission = defineCastleMission({
            ...BASE,
            initialBattleVariables: { test_seals: 2 },
            directors: [{ type: 'unused' } as unknown as NonNullable<CastleMissionConfig['directors']>[number]],
        });
        initMission(mission, engine);
        expect(seen).toEqual([2]);
        expect(getBattleVariable(engine, 'test_seals')).toBe(2);
        engine.destroy();
    });
});
