import { describe, expect, it } from 'vitest';
import { GameEngine } from '../GameEngine';
import { LightSource } from '../lightSources/LightSource';
import { TerrainManager } from '../../terrain/TerrainManager';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import { DOT_TICKS_PER_ROUND } from '../dotTick';
import { tickDayLightOnDarkness } from './dayLightClearsDarkness';
import type { LightType } from './lightTypes';

const W = 12;
const H = 5;
const ROW = 2;

function terrain(wallCol?: number): TerrainManager {
    const grid = TerrainGrid.createFilledTerrain(W, H, CELL_SIZE, TerrainType.Grass);
    if (wallCol !== undefined) grid.set(wallCol, ROW, TerrainType.Rock);
    return new TerrainManager(grid);
}

/** A lit room with one source of light at its west end. */
function lit(lightType: LightType, wallCol?: number): GameEngine {
    const [lightAmount, radius] = [3, 5];
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1, terrainManager: terrain(wallCol) });
    engine.addLightSource(new LightSource({
        x: CELL_SIZE / 2,
        y: (ROW + 0.5) * CELL_SIZE,
        lightAmount,
        radius,
        lightType,
        decay: { roundCreated: 0, initialLightAmount: lightAmount, initialRadius: radius, roundsTotal: 999 },
    }));
    engine.setMissionLightConfig(true, 0);
    return engine;
}

function pulses(engine: GameEngine, n: number): void {
    for (let i = 0; i < n; i++) tickDayLightOnDarkness(engine);
}

describe('DayLight clears tile darkness', () => {
    it.each([1, 2, 5])('a tile with darkness %i is worn down evenly and clear after one round', (amount) => {
        const engine = lit('DayLight');
        engine.addTileDarkness(3, ROW, amount);
        pulses(engine, DOT_TICKS_PER_ROUND / 2);
        expect(engine.getTileDarkness(3, ROW)).toBeCloseTo(amount / 2);
        pulses(engine, DOT_TICKS_PER_ROUND / 2);
        expect(engine.getTileDarkness(3, ROW)).toBe(0);
        expect(engine.state.tileDarkness.isEmpty()).toBe(true);
    });

    it.each<LightType>(['FireLight', 'LanternLight', 'DarkLight'])('%s leaves it alone', (type) => {
        const engine = lit(type);
        engine.addTileDarkness(3, ROW, 1);
        pulses(engine, DOT_TICKS_PER_ROUND * 2);
        expect(engine.getTileDarkness(3, ROW)).toBe(1);
    });

    it('does nothing past its radius or behind a wall', () => {
        const engine = lit('DayLight', 2);
        engine.addTileDarkness(4, ROW, 1);
        engine.addTileDarkness(7, 0, 1);
        pulses(engine, DOT_TICKS_PER_ROUND * 2);
        expect([engine.getTileDarkness(4, ROW), engine.getTileDarkness(7, 0)]).toEqual([1, 1]);
    });

    it('eats a patch too dark to see into from the lit side inwards', () => {
        const engine = lit('DayLight');
        engine.addTileDarkness(3, ROW, 3);
        engine.addTileDarkness(4, ROW, 3);
        pulses(engine, 1);
        expect(engine.getTileDarkness(3, ROW)).toBeLessThan(3);
        expect(engine.getTileDarkness(4, ROW)).toBe(3);
        pulses(engine, DOT_TICKS_PER_ROUND * 2);
        expect(engine.state.tileDarkness.isEmpty()).toBe(true);
    });

    it('starts over from the new total when a half cleared tile is darkened again', () => {
        const engine = lit('DayLight');
        engine.addTileDarkness(3, ROW, 1);
        pulses(engine, DOT_TICKS_PER_ROUND / 2);
        engine.addTileDarkness(3, ROW, 1);
        pulses(engine, DOT_TICKS_PER_ROUND - 1);
        expect(engine.getTileDarkness(3, ROW)).toBeGreaterThan(0);
        pulses(engine, 1);
        expect(engine.getTileDarkness(3, ROW)).toBe(0);
    });

    it('goes on at the same pace after a checkpoint', () => {
        const engine = lit('DayLight');
        engine.addTileDarkness(3, ROW, 2);
        pulses(engine, 3);
        const restored = GameEngine.fromJSON(JSON.parse(JSON.stringify(engine.toJSON())), 'p1', terrain());
        for (const e of [engine, restored]) pulses(e, 2);
        expect(restored.state.tileDarkness.entries()).toEqual(engine.state.tileDarkness.entries());
        expect(restored.getTileDarkness(3, ROW)).toBeCloseTo(2 * (3 / 8));
    });
});
