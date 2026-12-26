/** The gaol lamp (lit until the mission puts it out) and the winch (turned by standing at it). */
import { describe, it, expect } from 'vitest';
import { SpecialTileManager } from '../managers/SpecialTileManager';
import { EventBus } from '../EventBus';
import type { EngineContext } from '../EngineContext';
import type { SerializedSpecialTile } from '../types';
import type { Unit } from '../units/Unit';
import type { SpecialTile } from './SpecialTile';
import { extinguishTile, wakeSpecialTile } from './wakeSpecialTile';
import { evaluateVictoryCondition, type MissionConditionContext } from '../triggers/missionConditions';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { WINCH_ACTIVATION, WINCH_TILE_DEFAULTS } from '../../storylines/specialTileDefs';
import { gaolLamps } from '../../storylines/WorldOfDarkness/missions/castle/gaolLamps';

const DT = 0.05;

function makeWorld() {
    const eventBus = new EventBus();
    const woken: string[] = [];
    eventBus.on('special_tile_activated', (e) => woken.push(e.tileId));
    const ctx = {
        gameTime: 0,
        eventBus,
        terrainManager: { grid: new TerrainGrid(20, 20), markNavDirty: () => {}, notifyNavChanged: () => {} },
    } as unknown as EngineContext;
    return { ctx, eventBus, woken, tiles: new SpecialTileManager(ctx) };
}

/** A new world holding what a checkpoint of this one holds. */
function restored(tiles: SpecialTileManager) {
    const world = makeWorld();
    world.tiles.restoreFromJSON(JSON.parse(JSON.stringify(tiles.toJSON())) as SerializedSpecialTile[]);
    return world;
}

function addLamp(tiles: SpecialTileManager): SpecialTile {
    const placement = gaolLamps([[4, 4]])[0]!;
    tiles.addSpecialTile({ ...placement, id: 'lamp', hp: 1, maxHp: 1 });
    return tiles.specialTiles[0]!;
}

function addWinch(tiles: SpecialTileManager): SpecialTile {
    tiles.addSpecialTile({ ...WINCH_TILE_DEFAULTS, id: 'winch', col: 8, row: 8, hp: 1, maxHp: 1 });
    return tiles.specialTiles[0]!;
}

function heroAt(col: number, row: number): Unit {
    return {
        x: col * CELL_SIZE + CELL_SIZE / 2,
        y: row * CELL_SIZE + CELL_SIZE / 2,
        isAlive: () => true,
        isPlayerControlled: () => true,
    } as unknown as Unit;
}

/** Ticks the winch for this long with these units about. */
function run(tiles: SpecialTileManager, units: Unit[], seconds: number): void {
    for (let i = 0; i < Math.round(seconds / DT); i++) tiles.tickProximityActivations(units, DT);
}

describe('gaol lamp', () => {
    it('starts lit, loses its light as soon as it is put out and gets it back', () => {
        const { tiles, eventBus } = makeWorld();
        const lamp = addLamp(tiles);
        const lit = tiles.buildLightSourcesFromSpecialTiles();
        expect(lit).toHaveLength(1);

        extinguishTile(lamp, false);
        expect(tiles.buildLightSourcesFromSpecialTiles()).toEqual([]);

        wakeSpecialTile(eventBus, lamp);
        expect(tiles.buildLightSourcesFromSpecialTiles()).toEqual(lit);
    });

    it('is not relit by a hero standing beside it', () => {
        const { tiles } = makeWorld();
        extinguishTile(addLamp(tiles), false);
        run(tiles, [heroAt(4, 5)], 10);
        expect(tiles.buildLightSourcesFromSpecialTiles()).toEqual([]);
    });

    it('stays out over a checkpoint and can still be lit after it', () => {
        const { tiles } = makeWorld();
        const lamp = addLamp(tiles);
        const lit = tiles.buildLightSourcesFromSpecialTiles();
        extinguishTile(lamp, false);

        const after = restored(tiles);
        expect(after.tiles.buildLightSourcesFromSpecialTiles()).toEqual([]);
        wakeSpecialTile(after.eventBus, after.tiles.specialTiles[0]!);
        expect(after.tiles.buildLightSourcesFromSpecialTiles()).toEqual(lit);
    });
});

describe('winch', () => {
    const { durationSeconds, radiusTiles } = WINCH_ACTIVATION;
    const beside = () => [heroAt(8 + radiusTiles, 8)];

    const turned = (specialTiles: SpecialTile[]) =>
        evaluateVictoryCondition({ specialTiles } as unknown as MissionConditionContext, {
            type: 'specialTilesActiveAtLeast',
            defId: 'Winch',
            count: 1,
        });

    it('turns with a hero beside it, once', () => {
        const { tiles, woken } = makeWorld();
        const winch = addWinch(tiles);
        run(tiles, beside(), durationSeconds / 2);
        expect(winch.activationProgress).toBeGreaterThan(0);
        expect(turned(tiles.specialTiles)).toBe(false);

        run(tiles, beside(), durationSeconds);
        expect(turned(tiles.specialTiles)).toBe(true);

        run(tiles, [], durationSeconds * 10);
        run(tiles, beside(), durationSeconds * 2);
        expect(turned(tiles.specialTiles)).toBe(true);
        expect(woken).toEqual(['winch']);
    });

    it('slips back when left alone', () => {
        const { tiles } = makeWorld();
        const winch = addWinch(tiles);
        run(tiles, beside(), durationSeconds / 2);
        const reached = winch.activationProgress!;
        run(tiles, [], 1);
        expect(winch.activationProgress).toBeLessThan(reached);
        expect(winch.activationProgress).toBeGreaterThan(0);
    });

    it('goes on from a checkpoint halfway', () => {
        const { tiles } = makeWorld();
        const winch = addWinch(tiles);
        run(tiles, beside(), durationSeconds / 2);

        const after = restored(tiles);
        expect(after.tiles.specialTiles[0]!.activationProgress).toBe(winch.activationProgress);
        run(tiles, beside(), durationSeconds / 2);
        run(after.tiles, beside(), durationSeconds / 2);
        expect(turned(after.tiles.specialTiles)).toBe(true);
        expect(after.tiles.toJSON()).toEqual(tiles.toJSON());
    });
});
