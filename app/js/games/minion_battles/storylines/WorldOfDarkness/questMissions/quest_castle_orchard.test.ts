/**
 * Pick the Orchard: an apple on every fully ringed fruit tree, picked by standing next to it, the
 * party in at the south road, a Thornbinder waiting in the dark, two Garden plants in the middle third, and
 * the staged waves plus the trickle after them.
 */

import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { evaluateVictoryCondition } from '../../../game/triggers/missionConditions';
import type { Unit } from '../../../game/units/Unit';
import { UnitTag } from '../../../game/units/unitTag';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType, TERRAIN_PROPERTIES } from '../../../terrain/TerrainType';
import { getSpecialTileDef, isSpecialTileShown } from '../../specialTileDefs';
import { describeSpecialTile } from '../../specialTileHints';
import type { SpawnWaveEntry } from '../../types';
import { castlePoi, castlePoiCell } from '../missions/castle/castleMission';
import { SEGMENT_63_48_ORCHARD } from '../MapSegments/castle/63_48_orchard';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import {
    ORCHARD_APPLE_CELLS,
    ORCHARD_COLLECT_APPLES_OBJECTIVE_ID,
    ORCHARD_GARDEN_NODES,
    ORCHARD_TRICKLE,
    ORCHARD_TRICKLE_START_ROUND,
    ORCHARD_WAVES,
    QUEST_CASTLE_ORCHARD,
    ringedCells,
} from './quest_castle_orchard';

registerWorldOfDarknessSegments();

function initMission(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    const terrainManager = new TerrainManager(QUEST_CASTLE_ORCHARD.createTerrain());
    const composed = QUEST_CASTLE_ORCHARD.composeMap();
    QUEST_CASTLE_ORCHARD.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(QUEST_CASTLE_ORCHARD.battleObjectives ?? []);
    return engine;
}

/** A hero stand-in at grid cell (col, row). */
function heroAt(col: number, row: number): Unit {
    return {
        x: col * CELL_SIZE + CELL_SIZE / 2,
        y: row * CELL_SIZE + CELL_SIZE / 2,
        isAlive: () => true,
        isPlayerControlled: () => true,
    } as unknown as Unit;
}

/** Creatures per characterId across the entries (tokens x stack size). */
function creatures(entries: readonly SpawnWaveEntry[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const e of entries) out[e.characterId] = (out[e.characterId] ?? 0) + (e.spawnCount ?? 1) * (e.stackSize ?? 1);
    return out;
}

describe('Pick the Orchard', () => {
    it('finds only cells with all eight neighbours of the ring', () => {
        const R = TerrainType.Rock;
        const T = TerrainType.ThickGrass;
        const D = TerrainType.Dirt;
        expect(
            ringedCells(
                [
                    [T, T, T, T, T],
                    [T, R, T, R, T],
                    [T, T, T, T, D],
                ],
                R,
                T,
            ),
        ).toEqual([{ col: 1, row: 1 }]);
    });

    it('puts an apple on each of the nine fully ringed tree trunks', () => {
        // The single room sits at the mission origin, so mission cells are segment cells.
        expect(ORCHARD_APPLE_CELLS).toEqual([
            { col: 16, row: 5 },
            { col: 14, row: 9 },
            { col: 18, row: 9 },
            { col: 4, row: 13 },
            { col: 8, row: 13 },
            { col: 16, row: 13 },
            { col: 6, row: 17 },
            { col: 14, row: 17 },
            { col: 18, row: 17 },
        ]);
        const engine = initMission();
        const grid = engine.terrainManager!.grid;
        const apples = engine.specialTiles.filter((t) => t.defId === 'Apple');
        expect(apples.map((t) => ({ col: t.col, row: t.row }))).toEqual(ORCHARD_APPLE_CELLS);
        for (const a of apples) {
            expect(a.dormant).toBe(true);
            expect(grid.get(a.col, a.row)).toBe(TerrainType.Rock);
            // The canopy around the trunk can be stood in.
            expect(TERRAIN_PROPERTIES[grid.get(a.col, a.row - 1)].passable).toBe(true);
            // No wall crystal shares the cell.
            expect(engine.specialTiles.filter((t) => t.col === a.col && t.row === a.row)).toHaveLength(1);
        }
        engine.destroy();
    });

    it('starts the party on the road at the south door', () => {
        const entry = castlePoiCell(QUEST_CASTLE_ORCHARD.rooms, castlePoi(SEGMENT_63_48_ORCHARD, '63_48_exit_south'));
        expect(QUEST_CASTLE_ORCHARD.entryCell).toEqual(entry);
        expect(SEGMENT_63_48_ORCHARD.terrain[entry.row]![entry.col]).toBe(TerrainType.Dirt);
        const engine = initMission();
        const grid = engine.terrainManager!.grid;
        for (const u of engine.units.filter((u) => u.isPlayerControlled())) {
            const cell = grid.worldToGrid(u.x, u.y);
            expect(Math.max(Math.abs(cell.col - entry.col), Math.abs(cell.row - entry.row))).toBeLessThanOrEqual(2);
        }
        engine.destroy();
    });

    it('starts with a Thornbinder in the dark at the far end from the party', () => {
        const engine = initMission();
        const grid = engine.terrainManager!.grid;
        const binders = engine.units.filter((u) => u.characterId === 'thornbinder');
        expect(binders).toHaveLength(1);
        const cell = grid.worldToGrid(binders[0]!.x, binders[0]!.y);
        const entry = QUEST_CASTLE_ORCHARD.entryCell;
        // Work out the light from the mission's lit crystals, as the battle does when it starts.
        engine.setMissionLightConfig(true, engine.state.globalLightLevel);
        engine.applyInstantLightingPass();
        expect(Math.max(Math.abs(cell.col - entry.col), Math.abs(cell.row - entry.row))).toBeGreaterThanOrEqual(12);
        const light = (c: { col: number; row: number }) => engine.getLightAt(c.col, c.row) ?? engine.state.globalLightLevel;
        // The lit crystals by the door light the entry; none reaches the Thornbinder.
        expect(light(cell)).toBe(engine.state.globalLightLevel);
        expect(light(entry)).toBeGreaterThan(light(cell));
        engine.destroy();
    });

    it('roots two lone Garden plants on open ground in the middle third, apart', () => {
        expect(ORCHARD_GARDEN_NODES).toHaveLength(2);
        const engine = initMission();
        const grid = engine.terrainManager!.grid;
        const plants = engine.units.filter((u) => u.tags.includes(UnitTag.GardenNode));
        expect(plants).toHaveLength(2);
        const third = Math.floor(grid.width / 3);
        const cells = plants.map((u) => grid.worldToGrid(u.x, u.y));
        for (const c of cells) {
            expect(c.col).toBeGreaterThanOrEqual(third);
            expect(c.col).toBeLessThan(grid.width - third);
            expect(c.row).toBeGreaterThanOrEqual(third);
            expect(c.row).toBeLessThan(grid.height - third);
            expect(TERRAIN_PROPERTIES[grid.get(c.col, c.row)].passable).toBe(true);
            expect(ORCHARD_APPLE_CELLS).not.toContainEqual(c);
        }
        const [a, b] = cells;
        expect(Math.max(Math.abs(a!.col - b!.col), Math.abs(a!.row - b!.row))).toBeGreaterThanOrEqual(4);
        engine.destroy();
    });

    it('picks an apple after 2 s next to it; a picked apple is drawn and hinted no more; all picked wins', () => {
        const engine = initMission();
        const mgr = engine.state.specialTileManager;
        const apples = engine.specialTiles.filter((t) => t.defId === 'Apple');
        const def = getSpecialTileDef('Apple');
        const objective = QUEST_CASTLE_ORCHARD.battleObjectives.find((o) => o.id === ORCHARD_COLLECT_APPLES_OBJECTIVE_ID)!;
        const done = () => evaluateVictoryCondition(engine, objective.toComplete);

        const [first] = apples;
        expect(isSpecialTileShown(def, first!)).toBe(true);
        expect(describeSpecialTile(first!)?.name).toBe('Apple');
        // Two tiles away is too far.
        for (let i = 0; i < 60; i++) mgr.tickProximityActivations([heroAt(first!.col, first!.row + 2)], 0.05);
        expect(first!.dormant).toBe(true);
        // Next to it: 2 s picks it.
        for (let i = 0; i < 41; i++) mgr.tickProximityActivations([heroAt(first!.col, first!.row + 1)], 0.05);
        expect(first!.dormant).toBe(false);
        expect(isSpecialTileShown(def, first!)).toBe(false);
        expect(describeSpecialTile(first!)).toBeNull();
        expect(done()).toBe(false);

        for (const a of apples.slice(1)) {
            for (let i = 0; i < 41; i++) mgr.tickProximityActivations([heroAt(a.col - 1, a.row)], 0.05);
        }
        expect(done()).toBe(true);
        engine.destroy();
    });

    it('stages the enemies over rounds 1-4: 3 slimes, 2 hunting husks, 3 wolf pairs, 3 lone wolves, 12 swarmlings', () => {
        expect(Object.keys(ORCHARD_WAVES).map(Number)).toEqual([1, 2, 3, 4]);
        const all = Object.values(ORCHARD_WAVES).flat();
        expect(creatures(all)).toEqual({ slime: 3, husk: 2, dark_wolf: 9, swarmling: 12 });
        const wolves = all.filter((e) => e.characterId === 'dark_wolf');
        expect(wolves.filter((e) => e.stackSize === 2).reduce((n, e) => n + (e.spawnCount ?? 1), 0)).toBe(3);
        expect(wolves.filter((e) => (e.stackSize ?? 1) === 1).reduce((n, e) => n + (e.spawnCount ?? 1), 0)).toBe(3);
        for (const e of all.filter((e) => e.characterId === 'husk')) expect(e.unitAITreeId).toBe('hunt');

        const waves = QUEST_CASTLE_ORCHARD.levelEvents.filter((e) => e.type === 'spawnWave');
        expect(waves.map((e) => e.trigger)).toEqual([1, 2, 3, 4].map((atRound) => ({ atRound })));
    });

    it('then a lone wolf and a lone swarmling every round until the apples are picked', () => {
        expect(ORCHARD_TRICKLE_START_ROUND).toBe(5);
        expect(creatures(ORCHARD_TRICKLE)).toEqual({ dark_wolf: 1, swarmling: 1 });
        const trickle = QUEST_CASTLE_ORCHARD.levelEvents.filter((e) => e.type === 'continuousSpawn');
        expect(trickle).toHaveLength(1);
        expect(trickle[0]).toMatchObject({
            trigger: { intervalRounds: 1, startRound: 5 },
            untilObjective: ORCHARD_COLLECT_APPLES_OBJECTIVE_ID,
        });
    });
});
