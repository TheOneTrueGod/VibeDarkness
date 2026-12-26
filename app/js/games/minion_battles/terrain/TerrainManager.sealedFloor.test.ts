import { describe, expect, it } from 'vitest';
import { TerrainManager } from './TerrainManager';
import { TerrainGrid, CELL_SIZE } from './TerrainGrid';
import { TerrainType } from './TerrainType';
import { isTileLineClear } from './tileLine';
import { TerrainLayerManager } from '../game/TerrainLayerManager';

/** A 5x5 grass map with `type` at (2, 2). */
function managerWith(type: TerrainType): TerrainManager {
    const grid = TerrainGrid.createFilledTerrain(5, 5, CELL_SIZE, TerrainType.Grass);
    grid.set(2, 2, type);
    const manager = new TerrainManager(grid);
    manager.setTerrainLayers(new TerrainLayerManager());
    return manager;
}

const CENTRE = 2.5 * CELL_SIZE;

describe('SealedFloor', () => {
    it('blocks walking and forced movement', () => {
        const manager = managerWith(TerrainType.SealedFloor);
        expect(manager.isPassable(CENTRE, CENTRE)).toBe(false);
        expect(manager.isForcedMovementPassable(CENTRE, CENTRE)).toBe(false);
    });

    it('lets sight and projectiles pass', () => {
        const manager = managerWith(TerrainType.SealedFloor);
        expect(manager.blocksVisionAt(2, 2)).toBe(false);
        expect(manager.isProjectilePassable(CENTRE, CENTRE)).toBe(true);
        expect(manager.isProjectileObstructedAt(CENTRE, CENTRE)).toBe(false);
        expect(isTileLineClear(0, 2, 4, 2, (col, row) => manager.blocksVisionAt(col, row))).toBe(true);
    });

    it('stops light, like rock', () => {
        expect(managerWith(TerrainType.SealedFloor).blocksLightAt(2, 2)).toBe(true);
    });

    it('cannot be built over by abilities', () => {
        const manager = managerWith(TerrainType.SealedFloor);
        expect(manager.createOrMarkRock(2, 2)).toBeNull();
        expect(manager.createRubble(2, 2)).toBe(false);
        expect(manager.convertFloorTile(2, 2, TerrainType.Dirt)).toBe(false);
        expect(manager.reshapeTerrain(TerrainType.Dirt, [{ col: 2, row: 2 }])).toEqual([]);
        expect(manager.getEffectiveTerrainType(2, 2)).toBe(TerrainType.SealedFloor);
    });
});

describe('TerrainManager.replaceFloorTile', () => {
    it('opens a sealed cell and tells pathfinding', () => {
        const manager = managerWith(TerrainType.SealedFloor);
        const epoch = manager.navEpoch;

        expect(manager.replaceFloorTile(2, 2, TerrainType.Gravel)).toBe(true);

        expect(manager.getEffectiveTerrainType(2, 2)).toBe(TerrainType.Gravel);
        expect(manager.getFloorTile(2, 2)?.terrainType).toBe(TerrainType.Gravel);
        expect(manager.isPassable(CENTRE, CENTRE)).toBe(true);
        expect(manager.navEpoch).toBeGreaterThan(epoch);
    });

    it('refuses Impassable void, off-grid cells and unchanged tiles', () => {
        const manager = managerWith(TerrainType.Impassable);
        expect(manager.replaceFloorTile(2, 2, TerrainType.Dirt)).toBe(false);
        expect(manager.replaceFloorTile(-1, 0, TerrainType.Dirt)).toBe(false);
        expect(manager.replaceFloorTile(5, 0, TerrainType.Dirt)).toBe(false);
        expect(manager.replaceFloorTile(0, 0, TerrainType.Grass)).toBe(false);
    });
});
