import { describe, expect, it, vi } from 'vitest';
import { TerrainManager } from './TerrainManager';
import { TerrainGrid, CELL_SIZE } from './TerrainGrid';
import { grownTerrainOf, lowerWaterLevel, TerrainType, TERRAIN_PROPERTIES } from './TerrainType';
import { TerrainLayerManager } from '../game/TerrainLayerManager';
import { applyTerrainGrow } from './terrainGrowth';

function managerWith(type: TerrainType, fill = TerrainType.Dirt, size = 5): TerrainManager {
    const grid = TerrainGrid.createFilledTerrain(size, size, CELL_SIZE, fill);
    grid.set(2, 2, type);
    const manager = new TerrainManager(grid);
    manager.setTerrainLayers(new TerrainLayerManager());
    return manager;
}

/** Centre of tile (col, row) in world px. */
const at = (col: number, row: number) => ({ x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE });

describe('growth chain (growsInto)', () => {
    it('water grows along the same levels it drains through', () => {
        for (const type of [TerrainType.DeepWater, TerrainType.Water, TerrainType.ShallowWater]) {
            expect(grownTerrainOf(type)).toBe(lowerWaterLevel(type));
        }
    });

    it.each([
        ['deep water', TerrainType.DeepWater, [TerrainType.Water, TerrainType.ShallowWater, TerrainType.Dirt, TerrainType.Grass, TerrainType.ThickGrass, TerrainType.Flowers]],
        ['rock', TerrainType.Rock, [TerrainType.Gravel, TerrainType.Dirt, TerrainType.Grass, TerrainType.ThickGrass, TerrainType.Flowers]],
    ])('%s grows tier by tier up to flowers (inside deep grass), then stops', (_label, start, chain) => {
        const manager = managerWith(start, TerrainType.ThickGrass);
        for (const expected of chain) {
            const growth = manager.growTerrain(2, 2);
            expect(growth?.terrainType).toBe(expected);
            expect(manager.getEffectiveTerrainType(2, 2)).toBe(expected);
        }
        expect(manager.growTerrain(2, 2)).toBeNull();
        expect(manager.getEffectiveTerrainType(2, 2)).toBe(TerrainType.Flowers);
    });

    it('flowers behave as thick grass', () => {
        const flowers = TERRAIN_PROPERTIES[TerrainType.Flowers];
        const thick = TERRAIN_PROPERTIES[TerrainType.ThickGrass];
        expect(flowers.variantOf).toBe(TerrainType.ThickGrass);
        expect(flowers.speedMultiplier).toBe(thick.speedMultiplier);
        expect(flowers.pathfindingWeight).toBe(thick.pathfindingWeight);
        expect(flowers.surfacePattern).toBe('flowers');
    });

    it.each([TerrainType.Brick, TerrainType.Briar, TerrainType.Tangle, TerrainType.Impassable])(
        '%s does not grow',
        (type) => {
            const manager = managerWith(type);
            expect(manager.growTerrain(2, 2, 'plant')).toBeNull();
            expect(manager.getEffectiveTerrainType(2, 2)).toBe(type);
        },
    );
});

describe('flowers bloom only inside deep grass (growsWhenSurroundedBy)', () => {
    it('deep grass with any neighbour that is not deep grass does not bloom', () => {
        const manager = managerWith(TerrainType.ThickGrass, TerrainType.ThickGrass);
        manager.reshapeTerrain(TerrainType.Grass, [{ col: 3, row: 3 }]); // one diagonal neighbour
        expect(manager.growTerrain(2, 2)).toBeNull();
        expect(manager.getEffectiveTerrainType(2, 2)).toBe(TerrainType.ThickGrass);
    });

    it('neighbouring flowers count as deep grass, so a meadow keeps spreading', () => {
        const manager = managerWith(TerrainType.ThickGrass, TerrainType.ThickGrass);
        manager.reshapeTerrain(TerrainType.Flowers, [{ col: 1, row: 1 }, { col: 2, row: 1 }, { col: 3, row: 2 }]);
        expect(manager.growTerrain(2, 2)?.terrainType).toBe(TerrainType.Flowers);
    });

    it('deep grass on the map edge never blooms', () => {
        const manager = managerWith(TerrainType.ThickGrass, TerrainType.ThickGrass);
        expect(manager.growTerrain(0, 2)).toBeNull();
        expect(manager.growTerrain(0, 0)).toBeNull();
    });
});

describe('TerrainManager.growTerrain', () => {
    it('crumbles rock through destroyRock, so the stone event fires and pathfinding is told', () => {
        const manager = managerWith(TerrainType.Rock);
        const stone = vi.fn();
        manager.setStoneDamagedEmitter(stone);
        const epoch = manager.navEpoch;

        manager.growTerrain(2, 2, 'plant');

        expect(stone).toHaveBeenCalledWith(expect.objectContaining({ terrainType: TerrainType.Gravel, sourceUnitId: 'plant' }));
        expect(manager.navEpoch).toBeGreaterThan(epoch);
    });

    it('drains a part-drained water tile a whole level in one step', () => {
        const manager = managerWith(TerrainType.Water);
        const drained = vi.fn();
        manager.setWaterDrainedEmitter(drained);
        manager.drainWater(2, 2, 0.5);

        expect(manager.growTerrain(2, 2)?.terrainType).toBe(TerrainType.ShallowWater);
        expect(drained).toHaveBeenCalledTimes(1);
    });

    it('bumps navEpoch when ground greens up', () => {
        const manager = managerWith(TerrainType.Grass);
        const epoch = manager.navEpoch;
        manager.growTerrain(2, 2);
        expect(manager.getEffectiveTerrainType(2, 2)).toBe(TerrainType.ThickGrass);
        expect(manager.navEpoch).toBeGreaterThan(epoch);
    });
});

describe('TerrainManager.growTerrainInRadius', () => {
    it('grows every tile whose centre is in reach by the given steps, and emits one terrain_grown', () => {
        const manager = managerWith(TerrainType.Dirt);
        const grown = vi.fn();
        manager.setTerrainGrownEmitter(grown);
        const { x, y } = at(2, 2);

        const burst = manager.growTerrainInRadius(x, y, CELL_SIZE, { steps: 2, sourceUnitId: 'heart' });

        // Centre plus the 4 orthogonal neighbours (diagonals are sqrt(2) tiles away).
        for (const [c, r] of [[2, 2], [1, 2], [3, 2], [2, 1], [2, 3]]) {
            expect(manager.getEffectiveTerrainType(c, r)).toBe(TerrainType.ThickGrass);
        }
        expect(manager.getEffectiveTerrainType(1, 1)).toBe(TerrainType.Dirt);
        expect(burst.growths).toHaveLength(10);
        expect(grown).toHaveBeenCalledTimes(1);
        expect(grown.mock.calls[0][0]).toMatchObject({ worldX: x, worldY: y, sourceUnitId: 'heart' });
    });

    it('always grows the tile under the point, even with no reach', () => {
        const manager = managerWith(TerrainType.Dirt);
        const { x, y } = at(2, 2);
        manager.growTerrainInRadius(x, y, 0);
        expect(manager.getEffectiveTerrainType(2, 2)).toBe(TerrainType.Grass);
        expect(manager.getEffectiveTerrainType(1, 2)).toBe(TerrainType.Dirt);
    });

    it('emits nothing when nothing could grow', () => {
        const manager = managerWith(TerrainType.Flowers, TerrainType.Flowers);
        const grown = vi.fn();
        manager.setTerrainGrownEmitter(grown);
        const { x, y } = at(2, 2);
        expect(manager.growTerrainInRadius(x, y, 2 * CELL_SIZE).growths).toEqual([]);
        expect(grown).not.toHaveBeenCalled();
    });

    it('with a chance, grows a deterministic share of the tiles that varies with the seed', () => {
        const grownTiles = (seed: number): string[] => {
            const manager = managerWith(TerrainType.Dirt, TerrainType.Dirt, 12);
            const { x, y } = at(6, 6);
            return manager
                .growTerrainInRadius(x, y, 5 * CELL_SIZE, { chance: 0.5, seed })
                .growths.map((g) => `${g.col},${g.row}`);
        };
        const a = grownTiles(1);
        expect(grownTiles(1)).toEqual(a);
        expect(grownTiles(2)).not.toEqual(a);
        // About half of the ~81 tiles in reach.
        expect(a.length).toBeGreaterThan(20);
        expect(a.length).toBeLessThan(60);
    });
});

describe('applyTerrainGrow', () => {
    it("uses the caller's own area unless the spec gives a radius or a scale", () => {
        const { x, y } = at(2, 2);
        const own = managerWith(TerrainType.Dirt);
        expect(applyTerrainGrow(own, {}, x, y, CELL_SIZE)?.growths).toHaveLength(5);
        const fixed = managerWith(TerrainType.Dirt);
        expect(applyTerrainGrow(fixed, { radiusPx: 0 }, x, y, CELL_SIZE)?.growths).toHaveLength(1);
        const scaled = managerWith(TerrainType.Dirt);
        expect(applyTerrainGrow(scaled, { radiusScale: 0.5 }, x, y, 2 * CELL_SIZE)?.growths).toHaveLength(5);
    });

    it('is a no-op without a spec or terrain manager', () => {
        expect(applyTerrainGrow(managerWith(TerrainType.Dirt), undefined, 0, 0, 100)).toBeNull();
        expect(applyTerrainGrow(null, {}, 0, 0, 100)).toBeNull();
    });
});
