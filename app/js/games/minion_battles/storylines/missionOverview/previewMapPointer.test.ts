import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import { WALL_CRYSTAL_LIGHT_AMOUNT, WALL_CRYSTAL_LIGHT_RADIUS } from '../specialTileDefs';
import { CRYSTAL_DAYLIGHT_AMOUNT, CRYSTAL_DAYLIGHT_RADIUS } from '../WorldOfDarkness/MapSegments/50_50_crystal_cave';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { applyPreviewMapClick } from './previewMapPointer';

const MAP_NAME = 'Dark Awakening';

function previewEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const grid = new TerrainGrid(12, 12, CELL_SIZE, TerrainType.Grass);
    const engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 1,
        terrainManager: new TerrainManager(grid),
    });
    engine.setMissionLightConfig(true, 0);
    engine.applyInstantLightingPass();
    return engine;
}

describe('applyPreviewMapClick', () => {
    it('selects a token, then moves it on the next click', () => {
        const engine = previewEngine();
        const [wolf] = engine.spawnUnit(
            {
                characterId: 'dark_wolf',
                teamId: 'enemy',
                abilities: [],
                placement: { kind: 'fixedWorld', x: 100, y: 100 },
            },
            'initialGameSpawn',
        );
        const picked = applyPreviewMapClick(engine, { x: wolf.x, y: wolf.y }, null, MAP_NAME);
        expect(picked.selectedUnitId).toBe(wolf.id);
        expect(wolf.x).toBe(100);

        const dest = { x: 240, y: 200 };
        const moved = applyPreviewMapClick(engine, dest, picked.selectedUnitId, MAP_NAME);
        const cell = engine.terrainManager!.grid.worldToGrid(dest.x, dest.y);
        expect(moved.selectedUnitId).toBe(wolf.id);
        expect(moved.changedLight).toBe(true);
        expect(wolf.x).toBe(dest.x);
        expect(wolf.y).toBe(dest.y);
        expect(moved.groundLabel).toBe(`${MAP_NAME} col ${cell.col}, row ${cell.row}`);
        expect(picked.groundLabel).toBeNull();

        const cleared = applyPreviewMapClick(engine, { x: wolf.x, y: wolf.y }, moved.selectedUnitId, MAP_NAME);
        expect(cleared.selectedUnitId).toBeNull();
        expect(wolf.x).toBe(dest.x);
        expect(wolf.y).toBe(dest.y);
        engine.destroy();
    });

    it('lights a dormant crystal and does not move the selected token onto it', () => {
        const engine = previewEngine();
        const grid = engine.terrainManager!.grid;
        const col = 4;
        const row = 4;
        engine.addSpecialTile({
            id: 'wall_crystal',
            defId: 'WallCrystal',
            col,
            row,
            hp: 1,
            maxHp: 1,
            emitsLight: {
                lightAmount: WALL_CRYSTAL_LIGHT_AMOUNT,
                radius: WALL_CRYSTAL_LIGHT_RADIUS,
                lightType: 'FireLight',
            },
        });
        const crystal = engine.specialTiles[0]!;
        expect(crystal.dormant).toBe(true);
        expect(engine.getLightAt(col, row)).toBe(0);

        const [wolf] = engine.spawnUnit(
            {
                characterId: 'dark_wolf',
                teamId: 'enemy',
                abilities: [],
                placement: { kind: 'fixedWorld', x: 80, y: 80 },
            },
            'initialGameSpawn',
        );
        const spot = grid.gridToWorld(col, row);
        const lit = applyPreviewMapClick(engine, spot, wolf.id, MAP_NAME);
        expect(lit.selectedUnitId).toBe(wolf.id);
        expect(lit.changedLight).toBe(true);
        expect(crystal.dormant).toBe(false);
        expect(engine.getLightAt(col, row)!).toBeGreaterThan(0);
        expect(wolf.x).toBe(80);

        const off = applyPreviewMapClick(engine, spot, wolf.id, MAP_NAME);
        expect(off.changedLight).toBe(true);
        expect(off.selectedUnitId).toBe(wolf.id);
        expect(crystal.dormant).toBe(true);
        expect(engine.getLightAt(col, row)).toBe(0);
        expect(wolf.x).toBe(80);

        const onAgain = applyPreviewMapClick(engine, spot, wolf.id, MAP_NAME);
        expect(onAgain.changedLight).toBe(true);
        expect(crystal.dormant).toBe(false);
        expect(engine.getLightAt(col, row)!).toBeGreaterThan(0);
        expect(wolf.x).toBe(80);
        engine.destroy();
    });

    it('extinguishes a crystal that is already lit', () => {
        const engine = previewEngine();
        const grid = engine.terrainManager!.grid;
        const col = 4;
        const row = 4;
        engine.addSpecialTile({
            id: 'cave_crystal',
            defId: 'Crystal',
            col,
            row,
            hp: 1,
            maxHp: 1,
            dormant: false,
            emitsLight: {
                lightAmount: CRYSTAL_DAYLIGHT_AMOUNT,
                radius: CRYSTAL_DAYLIGHT_RADIUS,
                lightType: 'DayLight',
            },
        });
        engine.applyInstantLightingPass();
        const crystal = engine.specialTiles[0]!;
        expect(engine.getLightAt(col, row)!).toBeGreaterThan(0);

        const off = applyPreviewMapClick(engine, grid.gridToWorld(col, row), null, MAP_NAME);
        expect(off.changedLight).toBe(true);
        expect(crystal.dormant).toBe(true);
        expect(crystal.emitsLight?.lightAmount).toBe(CRYSTAL_DAYLIGHT_AMOUNT);
        expect(engine.getLightAt(col, row)).toBe(0);
        expect(off.groundLabel).toBeNull();
        engine.destroy();
    });

    it('copies a segment name and its own tile for open ground', () => {
        const engine = previewEngine();
        const grid = engine.terrainManager!.grid;
        const segmentId = '50_50_crystal_cave';
        const originCol = 2;
        const originRow = 1;
        engine.terrainManager!.segmentPlacements = [
            { id: segmentId, originCol, originRow, width: 22, height: 22 },
        ];
        const col = originCol + 4;
        const row = originRow + 3;
        const clicked = applyPreviewMapClick(engine, grid.gridToWorld(col, row), null, MAP_NAME);
        expect(clicked.groundLabel).toBe(`${segmentId} col ${col - originCol}, row ${row - originRow}`);
        expect(clicked.changedLight).toBe(false);
        engine.destroy();
    });
});
