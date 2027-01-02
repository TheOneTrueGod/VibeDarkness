/** Lifted dark: for now it does nothing and is not drawn, and what is left of it comes back. */
import { afterEach, describe, expect, it } from 'vitest';
import { darkenFloor } from '../../abilities/darkenFloor';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { buildTinyBattleEngine, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { GameEngine } from '../GameEngine';
import { computeLightChannelGrid } from '../LightGrid';
import { LightSource } from '../lightSources/LightSource';

const W = 12;
const H = 7;
const LAMP = { col: 2, row: 3 };
/** In the lamp's light, one behind the other. */
const NEAR = { col: 4, row: 3 };
const BEHIND = { col: 5, row: 3 };
const DARKNESS = 2;

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

const middle = (cell: number): number => (cell + 0.5) * CELL_SIZE;

function lit(): GameEngine {
    const engine = buildTinyBattleEngine({ gridW: W, gridH: H, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    engine.addLightSource(new LightSource({
        x: middle(LAMP.col),
        y: middle(LAMP.row),
        lightAmount: 6,
        radius: 4,
        lightType: 'FireLight',
        decay: { roundCreated: 0, initialLightAmount: 6, initialRadius: 4, roundsTotal: 999, noDecay: true },
    }));
    engine.setMissionLightConfig(true, 0);
    return engine;
}

/** What the lamp gives right now, without the grid's slow brightening. */
function light(engine: GameEngine): number[][] {
    return computeLightChannelGrid(0, W, H, engine.getAllLightSources(), engine.getLightOcclusion()).visibility;
}

function darken(engine: GameEngine): void {
    for (const { col, row } of [NEAR, BEHIND]) {
        engine.addPitchDark([{ col, row }], 5);
        engine.addTileDarkness(col, row, DARKNESS);
    }
}

describe('lifted dark', () => {
    it('does nothing and is not drawn while it is lifted, and is as it was afterwards', () => {
        const engine = lit();
        const { pitchDark, tileDarkness } = engine.state;
        const clear = light(engine);
        darken(engine);
        const dark = light(engine);
        expect(dark).not.toEqual(clear);

        engine.liftDarkFloor('a', [NEAR, BEHIND]);
        expect(light(engine)).toEqual(clear);
        expect(engine.isPitchDark(NEAR.col, NEAR.row)).toBe(false);
        expect([pitchDark.timedCells(), tileDarkness.shownEntries()]).toEqual([[], []]);
        // It is still there.
        expect(engine.getTileDarkness(NEAR.col, NEAR.row)).toBe(DARKNESS);

        engine.liftDarkFloor('a', []);
        expect(light(engine)).toEqual(dark);
        expect([pitchDark.timedCells().length, tileDarkness.shownEntries().length]).toEqual([2, 2]);
    });

    it('lets go only of cells that no source holds any more', () => {
        const engine = lit();
        darken(engine);
        engine.liftDarkFloor('a', [NEAR, BEHIND]);
        engine.liftDarkFloor('b', [BEHIND]);
        engine.liftDarkFloor('a', []);
        expect([NEAR, BEHIND].map(({ col, row }) => engine.isPitchDark(col, row))).toEqual([true, false]);
        engine.liftDarkFloor('b', []);
        expect(engine.isPitchDark(BEHIND.col, BEHIND.row)).toBe(true);
    });

    it('takes floor that is darkened meanwhile, no darker than it would be otherwise', () => {
        const engine = lit();
        const floor = [{ kind: 'circle' as const, x: middle(NEAR.col), y: middle(NEAR.row), r: 10 }];
        engine.liftDarkFloor('a', [NEAR]);
        for (let i = 0; i < 3; i++) darkenFloor(engine, floor, { pitchDarkSec: 5, tileDarkness: DARKNESS });
        expect(engine.isPitchDark(NEAR.col, NEAR.row)).toBe(false);
        engine.liftDarkFloor('a', []);
        expect(engine.isPitchDark(NEAR.col, NEAR.row)).toBe(true);
        expect(engine.getTileDarkness(NEAR.col, NEAR.row)).toBe(DARKNESS);
    });

    it('never lifts what is behind the dark edge', () => {
        const engine = lit();
        engine.setDarkEdge({ axis: 'x', atPx: 6 * CELL_SIZE });
        engine.liftDarkFloor('a', [NEAR]);
        expect(engine.isPitchDark(NEAR.col, NEAR.row)).toBe(true);
    });

    it('wakes the caches only when dark floor is lifted or let go', () => {
        const engine = lit();
        darken(engine);
        const epochs = () => [engine.state.pitchDark.epoch, engine.state.tileDarkness.epoch];
        const before = epochs();
        engine.liftDarkFloor('a', [LAMP]);
        expect(epochs()).toEqual(before);
        engine.liftDarkFloor('a', [LAMP, NEAR]);
        const lifted = epochs();
        expect(lifted.every((epoch, i) => epoch > before[i]!)).toBe(true);
        engine.liftDarkFloor('a', [NEAR]);
        expect(epochs()).toEqual(lifted);
    });

    it('is still lifted after a checkpoint, which has no trace of it otherwise', () => {
        const engine = lit();
        darken(engine);
        expect(engine.toJSON().liftedDark).toBeUndefined();
        engine.liftDarkFloor('a', [NEAR]);
        const terrain = new TerrainManager(TerrainGrid.createFilledTerrain(W, H, CELL_SIZE, TerrainType.Grass));
        const restored = GameEngine.fromJSON(JSON.parse(JSON.stringify(engine.toJSON())), TINY_BATTLE_PLAYER_ID, terrain);
        engines.push(restored);
        expect([NEAR, BEHIND].map(({ col, row }) => restored.isPitchDark(col, row))).toEqual([false, true]);
        expect(light(restored)).toEqual(light(engine));
        restored.liftDarkFloor('a', []);
        expect(restored.isPitchDark(NEAR.col, NEAR.row)).toBe(true);
    });
});
