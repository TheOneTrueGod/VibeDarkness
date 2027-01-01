/** Pitch dark: no light on the floor it covers, all of it around and behind; for a while, or behind the dark edge. */
import { afterEach, describe, expect, it } from 'vitest';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { GameEngine } from '../GameEngine';
import { computeLightGrid } from '../LightGrid';
import { LightSource } from '../lightSources/LightSource';
import type { Unit } from '../units/Unit';
import { spawnUnit } from '../units/spawning/spawnUnit';
import { darkShare } from './darkShare';
import type { LightType } from './lightTypes';
import { PitchDarkField, type DarkEdge } from './pitchDark';

const W = 12;
const H = 7;
const TICKS_PER_SEC = 60;
const LAMP = { col: 2, row: 3 };
/** In the full light of the lamp, with more lit floor behind it. */
const CELL = { col: 4, row: 3 };

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

const middle = (cell: number): number => (cell + 0.5) * CELL_SIZE;

/** An open floor with one lamp in the west, and a hero standing at it. */
function lit(lightType: LightType = 'FireLight', ambient = 0): { engine: GameEngine; hero: Unit } {
    const engine = buildTinyBattleEngine({ gridW: W, gridH: H, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const [lightAmount, radius] = [4, 3];
    engine.addLightSource(new LightSource({
        x: middle(LAMP.col),
        y: middle(LAMP.row),
        lightAmount,
        radius,
        lightType,
        decay: { roundCreated: 0, initialLightAmount: lightAmount, initialRadius: radius, roundsTotal: 999, noDecay: true },
    }));
    engine.setMissionLightConfig(true, ambient);
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: middle(LAMP.col), y: middle(LAMP.row), abilities: [] });
    return { engine, hero };
}

function step(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

/** What `getLightAt` answers for the whole map, `[row][col]`. */
function lightMap(engine: GameEngine): (number | null)[][] {
    return Array.from({ length: H }, (_, row) => Array.from({ length: W }, (__, col) => engine.getLightAt(col, row)));
}

/** The light as it will be once the animated grid has caught up. */
function targetMap(engine: GameEngine, ambient = 0): number[][] {
    return computeLightGrid(ambient, W, H, engine.getAllLightSources(), engine.getLightOcclusion());
}

/** The same map with no light where `dark` says so. */
function without<T>(map: T[][], dark: (col: number, row: number) => boolean): (T | 0)[][] {
    return map.map((line, row) => line.map((level, col) => (dark(col, row) ? 0 : level)));
}

describe('light on pitch dark floor', () => {
    it.each<[LightType, number]>([['FireLight', 0], ['DayLight', 0], ['LanternLight', 3]])(
        'is 0 for every query at once, and as it was everywhere else (%s, ambient %i)',
        (type, ambient) => {
            const { engine } = lit(type, ambient);
            const [before, targetBefore] = [lightMap(engine), targetMap(engine, ambient)];
            expect(engine.getLightAt(CELL.col, CELL.row)).toBeGreaterThan(0);
            expect(engine.getLightAt(CELL.col + 1, CELL.row)).toBeGreaterThan(0);

            engine.addPitchDark([CELL], 5);

            expect(engine.getLightLevelAt(middle(CELL.col), middle(CELL.row))).toBe(0);
            expect(engine.getLightIntensity(CELL.col, CELL.row, type)).toBe(0);
            expect(engine.getDominantLightType(CELL.col, CELL.row)).toBeNull();
            const isCell = (col: number, row: number): boolean => col === CELL.col && row === CELL.row;
            expect(lightMap(engine)).toEqual(without(before, isCell));
            expect(targetMap(engine, ambient)).toEqual(without(targetBefore, isCell));

            step(engine, 1);
            expect(lightMap(engine)).toEqual(without(before, isCell));
        },
    );

    it('comes back when the time is over, from nothing up to what it was', () => {
        const { engine } = lit();
        const before = lightMap(engine);
        engine.addPitchDark([CELL], 1);
        step(engine, 0.9);
        expect(engine.isPitchDark(CELL.col, CELL.row)).toBe(true);
        step(engine, 0.3);
        expect(engine.isPitchDark(CELL.col, CELL.row)).toBe(false);
        const returning = engine.getLightAt(CELL.col, CELL.row)!;
        expect(returning).toBeGreaterThan(0);
        expect(returning).toBeLessThan(before[CELL.row]![CELL.col]!);
        step(engine, 8);
        expect(lightMap(engine)).toEqual(before);
    });

    it('leaves a lit battle alone while the field is empty, also after something in it ended', () => {
        const { engine } = lit('FireLight', 2);
        const plain = computeLightGrid(2, W, H, engine.getAllLightSources());
        expect(targetMap(engine, 2)).toEqual(plain);
        expect(lightMap(engine)).toEqual(plain);
        engine.state.pitchDark.addCells([CELL], 1);
        engine.state.pitchDark.expire(1);
        expect(engine.state.pitchDark.isEmpty()).toBe(true);
        expect(targetMap(engine, 2)).toEqual(plain);
        expect(lightMap(engine)).toEqual(plain);
    });

    it('is full darkness for a hero, for darkness spawns and for the dark share', () => {
        const { engine, hero } = lit('FireLight', 3);
        step(engine, 0.5);
        expect(hero.corruptionProgress).toBe(0);
        expect(darkShare(engine)).toBe(0);

        engine.addPitchDark([LAMP, CELL], 5);
        step(engine, 0.5);
        expect(hero.corruptionProgress).toBeGreaterThan(0);
        expect(darkShare(engine)).toBeCloseTo(2 / (W * H));
        const [wolf] = spawnUnit(engine, {
            characterId: 'dark_wolf',
            teamId: 'enemy',
            abilities: [],
            placement: { kind: 'anywhere', inDarkness: true, rect: { minCol: CELL.col - 1, minRow: 0, maxCol: W - 1, maxRow: H - 1 } },
        });
        expect([wolf!.x, wolf!.y]).toEqual([middle(CELL.col), middle(CELL.row)]);
    });
});

describe('the dark edge', () => {
    it('takes whole rows, and gives them back when it is gone', () => {
        const { engine } = lit();
        const before = lightMap(engine);
        engine.setDarkEdge({ axis: 'y', atPx: LAMP.row * CELL_SIZE });
        expect(lightMap(engine)).toEqual(without(before, (_, row) => row < LAMP.row));
        engine.setDarkEdge(null);
        expect(lightMap(engine)).toEqual(before);
    });

    it.each<DarkEdge['axis']>(['x', 'y'])('moves a cell at a time, by the middle of the cell (%s)', (axis) => {
        const field = new PitchDarkField();
        const covered = (): number => [0, 1, 2, 3, 4].filter((i) => (axis === 'x' ? field.isDark(i, 9) : field.isDark(9, i))).length;
        field.setEdge({ axis, atPx: middle(1) });
        expect(covered()).toBe(1);
        const epoch = field.epoch;
        field.setEdge({ axis, atPx: middle(1) - 5 });
        expect([covered(), field.epoch]).toEqual([1, epoch]);
        field.setEdge({ axis, atPx: middle(1) + 1 });
        expect(covered()).toBe(2);
        expect(field.epoch).toBeGreaterThan(epoch);
    });
});

describe('PitchDarkField', () => {
    it('keeps the later end of a cell that is darkened twice', () => {
        const field = new PitchDarkField();
        field.addCells([CELL], 5);
        field.addCells([CELL], 3);
        field.expire(4);
        expect(field.isDark(CELL.col, CELL.row)).toBe(true);
        field.addCells([CELL], 8);
        field.expire(7);
        expect(field.isDark(CELL.col, CELL.row)).toBe(true);
        field.expire(8);
        expect(field.isEmpty()).toBe(true);
    });

    it('goes on after a checkpoint as it would have without one', () => {
        const { engine } = lit();
        engine.addPitchDark([CELL], 2);
        engine.setDarkEdge({ axis: 'x', atPx: middle(1) });
        step(engine, 1);
        const terrain = new TerrainManager(TerrainGrid.createFilledTerrain(W, H, CELL_SIZE, TerrainType.Grass));
        const restored = GameEngine.fromJSON(JSON.parse(JSON.stringify(engine.toJSON())), TINY_BATTLE_PLAYER_ID, terrain);
        engines.push(restored);
        restored.setMissionLightConfig(true, 0);

        expect(restored.getDarkEdge()).toEqual(engine.getDarkEdge());
        expect(restored.isPitchDark(CELL.col, CELL.row)).toBe(true);
        expect(lightMap(restored)).toEqual(lightMap(engine));
        for (const e of [engine, restored]) step(e, 1.5);
        expect(restored.isPitchDark(CELL.col, CELL.row)).toBe(false);
        expect(lightMap(restored)).toEqual(lightMap(engine));
    });

    it('is left out of the checkpoint of a battle without it', () => {
        expect(lit().engine.toJSON().pitchDark).toBeUndefined();
    });
});
