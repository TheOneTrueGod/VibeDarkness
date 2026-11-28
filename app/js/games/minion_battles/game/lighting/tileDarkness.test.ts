import { describe, expect, it } from 'vitest';
import { TileDarknessField } from './tileDarkness';
import { LightOcclusionCache } from './lightOcclusion';
import { computeLightChannelGrid, type LightSource } from '../LightGrid';
import { GameEngine } from '../GameEngine';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainGrid, CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import type { TileDarknessChangedEvent } from '../EventBus';

const W = 10;
const H = 5;

function cacheFor(field: TileDarknessField): LightOcclusionCache {
    return new LightOcclusionCache(
        W,
        H,
        () => false,
        {
            darknessAt: (c, r) => field.get(c, r),
            darknessEpoch: () => field.epoch,
            hasDarkness: () => !field.isEmpty(),
        },
    );
}

function visibilityGrid(global: number, sources: LightSource[], field: TileDarknessField): number[][] {
    return computeLightChannelGrid(global, W, H, sources, cacheFor(field)).visibility;
}

describe('TileDarknessField', () => {
    it('adds, stacks and ignores non-positive amounts', () => {
        const field = new TileDarknessField();
        expect(field.isEmpty()).toBe(true);
        expect(field.get(2, 3)).toBe(0);
        expect(field.add(2, 3, 1)).toBe(1);
        expect(field.add(2, 3, 1)).toBe(2);
        const epoch = field.epoch;
        expect(field.add(2, 3, 0)).toBe(2);
        expect(field.add(2, 3, -1)).toBe(2);
        expect(field.epoch).toBe(epoch);
        expect(field.get(2, 3)).toBe(2);
        expect(field.isEmpty()).toBe(false);
    });

    it('round-trips through JSON in a stable (row, col) order', () => {
        const field = new TileDarknessField();
        field.add(5, 2, 1);
        field.add(1, 2, 2);
        field.add(9, 0, 1);
        const json = field.toJSON();
        expect(json.map((e) => [e.col, e.row])).toEqual([
            [9, 0],
            [1, 2],
            [5, 2],
        ]);
        const restored = TileDarknessField.fromJSON(JSON.parse(JSON.stringify(json)));
        expect(restored.entries()).toEqual(field.entries());
        expect(TileDarknessField.fromJSON(undefined).isEmpty()).toBe(true);
    });
});

describe('light attenuation by tile darkness', () => {
    const source: LightSource = { col: 0, row: 2, emission: 4, radius: 3 };

    it('dims the darkened tile and the tiles behind it on the line, not tiles off the line', () => {
        const none = new TileDarknessField();
        const dark = new TileDarknessField();
        dark.add(2, 2, 1);
        const base = visibilityGrid(0, [source], none);
        const shaded = visibilityGrid(0, [source], dark);

        expect(base[2]![2]).toBe(4);
        expect(shaded[2]![2]).toBe(3); // the darkened tile itself
        expect(shaded[2]![3]).toBe(base[2]![3]! - 1); // behind it, same row
        expect(shaded[2]![1]).toBe(base[2]![1]); // in front of it
        expect(shaded[2]![0]).toBe(base[2]![0]); // the source tile
        expect(shaded[0]![3]).toBe(base[0]![3]); // off the line
        expect(shaded[4]![3]).toBe(base[4]![3]);
    });

    it('stacked darkness dims further and never goes below 0', () => {
        const dark = new TileDarknessField();
        dark.add(2, 2, 3);
        const shaded = visibilityGrid(0, [source], dark);
        expect(shaded[2]![2]).toBe(1);
        expect(shaded[2]![3]).toBe(1);
        dark.add(2, 2, 5);
        expect(visibilityGrid(0, [source], dark)[2]![2]).toBe(0);
    });

    it('reads 1 lower on a lit tile under ambient 3 with darkness 1', () => {
        const dark = new TileDarknessField();
        dark.add(4, 1, 1);
        const grid = visibilityGrid(3, [], dark);
        expect(grid[1]![4]).toBe(2);
        expect(grid[1]![3]).toBe(3);
        const heavy = new TileDarknessField();
        heavy.add(4, 1, 7);
        expect(visibilityGrid(3, [], heavy)[1]![4]).toBe(0);
    });

    it('does not reduce void darkness sources', () => {
        const voidSource: LightSource = { col: 0, row: 0, emission: -2, radius: 4 };
        const dark = new TileDarknessField();
        dark.add(1, 0, 1);
        dark.add(2, 0, 1);
        const withDark = computeLightChannelGrid(0, W, H, [voidSource], cacheFor(dark));
        const without = computeLightChannelGrid(0, W, H, [voidSource], cacheFor(new TileDarknessField()));
        expect(withDark.voidDarkness).toEqual(without.voidDarkness);
        expect(withDark.voidDarkness[0]![3]).toBe(-2);
    });

    it('rebuilds attenuation when the darkness changes', () => {
        const field = new TileDarknessField();
        const cache = cacheFor(field);
        expect(cache.getAttenuation(0, 2, 7)).toBeNull();
        field.add(2, 2, 1);
        const first = cache.getAttenuation(0, 2, 7)!;
        expect(first[2 * W + 3]).toBe(1);
        field.add(1, 2, 1);
        const second = cache.getAttenuation(0, 2, 7)!;
        expect(second[2 * W + 3]).toBe(2);
    });
});

describe('GameEngine tile darkness', () => {
    function makeEngine(): GameEngine {
        const grid = TerrainGrid.createFilledTerrain(W, H, CELL_SIZE, TerrainType.Grass);
        const engine = new GameEngine();
        engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1, terrainManager: new TerrainManager(grid) });
        return engine;
    }

    it('adds darkness, emits an event and skips out-of-bounds tiles', () => {
        const engine = makeEngine();
        const events: TileDarknessChangedEvent[] = [];
        engine.eventBus.on('tile_darkness_changed', (e) => events.push(e));

        engine.addTileDarkness(3, 2, 1, { unitId: 'u1', abilityId: '0804' });
        engine.addTileDarkness(3, 2, 1);
        engine.addTileDarkness(-1, 0, 1);
        engine.addTileDarkness(W, 0, 1);
        engine.addTileDarkness(1, 1, 0);

        expect(engine.getTileDarkness(3, 2)).toBe(2);
        expect(events).toEqual([
            { col: 3, row: 2, amount: 1, total: 1, unitId: 'u1', abilityId: '0804' },
            { col: 3, row: 2, amount: 1, total: 2 },
        ]);
    });

    it('keeps darkness and the same light grid across a checkpoint round trip', () => {
        const engine = makeEngine();
        engine.setMissionLightConfig(true, 3);
        engine.addTileDarkness(4, 1, 1);
        engine.addTileDarkness(6, 3, 2);

        const json = engine.toJSON();
        expect(json.tileDarkness).toHaveLength(2);

        const restoredGrid = TerrainGrid.createFilledTerrain(W, H, CELL_SIZE, TerrainType.Grass);
        const restored = GameEngine.fromJSON(json, 'p1', new TerrainManager(restoredGrid));
        expect(restored.getTileDarkness(4, 1)).toBe(1);
        expect(restored.getTileDarkness(6, 3)).toBe(2);

        const sources: LightSource[] = [{ col: 0, row: 1, emission: 4, radius: 3 }];
        const a = computeLightChannelGrid(3, W, H, sources, engine.getLightOcclusion()).visibility;
        const b = computeLightChannelGrid(3, W, H, sources, restored.getLightOcclusion()).visibility;
        expect(b).toEqual(a);
        const plain = computeLightChannelGrid(3, W, H, sources, makeEngine().getLightOcclusion()).visibility;
        expect(a[1]![4]).toBeLessThan(plain[1]![4]!);
    });

    it('omits tileDarkness from the checkpoint when empty', () => {
        expect(makeEngine().toJSON().tileDarkness).toBeUndefined();
    });
});
