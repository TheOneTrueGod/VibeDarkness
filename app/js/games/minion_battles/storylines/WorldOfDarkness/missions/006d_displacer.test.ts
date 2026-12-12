import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { ROUND_DURATION } from '../../../game/gameConstants';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import {
    DISPLACER,
    ARENA_LIGHT_AMOUNT,
    ARENA_LIGHT_RADIUS,
    CAVE_CRYSTAL_FADE_ROUNDS,
    DISPLACER_ARENA_ORIGIN_COL,
    DISPLACER_CAVE_CRYSTAL_TILES,
    DISPLACER_CRYSTAL_POINTS,
    DISPLACER_EAST_RING_POINT,
    DISPLACER_MISSION_ID,
    OPENING_WOLF_COUNT,
    ROUND_WOLF_COUNT,
} from './006d_displacer';
import { ARENA_RING_SPAWN_POINTS, BOSS_ARENA_SIZE } from '../MapSegments/0_0_boss_arena';
import { EAST_CAVE_CRYSTAL_POINTS, EAST_CAVE_SIZE } from '../MapSegments/59_50_east_cave';
import { findNearestLightTile, isDevourableLight } from '../../../abilities/lightDrain';

registerWorldOfDarknessSegments();

function initMission(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 42 });
    const terrain = DISPLACER.createTerrain();
    DISPLACER.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager: new TerrainManager(terrain),
    });
    return engine;
}

describe('DisplacerMission', () => {
    it('ring lights emit exactly the configured strength (maxHp matches hp, so no light inflation)', () => {
        const engine = initMission();
        const ring = new Set(DISPLACER_CRYSTAL_POINTS.map((p) => `${p.col},${p.row}`));
        const tiles = engine.specialTiles.filter((t) => ring.has(`${t.col},${t.row}`));
        expect(tiles).toHaveLength(ARENA_RING_SPAWN_POINTS.length - 1);
        for (const t of tiles) {
            expect(t.hp).toBe(t.maxHp);
            expect(t.emitsLight!.lightAmount).toBe(ARENA_LIGHT_AMOUNT);
            expect(t.emitsLight!.radius).toBe(ARENA_LIGHT_RADIUS);
        }
        const sources = engine.state.specialTileManager
            .buildLightSourcesFromSpecialTiles()
            .filter((s) => ring.has(`${s.col},${s.row}`));
        expect(sources).toHaveLength(tiles.length);
        for (const s of sources) expect(s.emission).toBe(ARENA_LIGHT_AMOUNT);
        engine.destroy();
    });

    it('puts the 59_50 cave to the left of the circle arena', () => {
        expect(DISPLACER.missionId).toBe(DISPLACER_MISSION_ID);
        const terrain = DISPLACER.createTerrain();
        expect(DISPLACER_ARENA_ORIGIN_COL).toBe(EAST_CAVE_SIZE);
        expect(terrain.width).toBe(EAST_CAVE_SIZE + BOSS_ARENA_SIZE);
        expect(terrain.height).toBe(BOSS_ARENA_SIZE);
        // The cave mouth opens east into the arena's west road.
        expect(terrain.isPassable((EAST_CAVE_SIZE - 0.5) * CELL_SIZE, 10.5 * CELL_SIZE)).toBe(true);
        expect(terrain.isPassable((EAST_CAVE_SIZE + 0.5) * CELL_SIZE, 10.5 * CELL_SIZE)).toBe(true);
    });

    it('starts the party in the cave, with the boss, two wolves, and lights on the ring', () => {
        const engine = initMission();
        const player = engine.units.find((u) => u.teamId === 'player')!;
        expect(Math.floor(player.x / CELL_SIZE)).toBeLessThan(EAST_CAVE_SIZE);

        const bosses = engine.units.filter((u) => u.characterId === 'displacer_spirit');
        expect(bosses).toHaveLength(1);
        // Boss kit: own AI tree, starts with 2 super bars.
        expect(bosses[0]!.unitAITreeId).toBe('displacerBoss');
        expect(bosses[0]!.getResource('super')?.current).toBe(2);
        expect(bosses[0]!.abilities).toEqual(['0017', '0018', '0019', '0020', '0021']);
        expect(engine.units.filter((u) => u.characterId === 'dark_wolf')).toHaveLength(OPENING_WOLF_COUNT);

        for (const pt of DISPLACER_CRYSTAL_POINTS) {
            const tile = engine.specialTiles.find((t) => t.col === pt.col && t.row === pt.row);
            expect(tile?.emitsLight).toBeDefined();
        }
        engine.destroy();
    });

    it('leaves the rightmost ring point without a crystal', () => {
        const engine = initMission();
        const east = DISPLACER_EAST_RING_POINT;
        expect(engine.specialTiles.some((t) => t.col === east.col && t.row === east.row)).toBe(false);
        expect(DISPLACER_CRYSTAL_POINTS).toHaveLength(ARENA_RING_SPAWN_POINTS.length - 1);
        engine.destroy();
    });

    it('spawns two wolves every round', () => {
        const spawn = DISPLACER.levelEvents!.find((e) => e.type === 'continuousSpawn');
        expect(spawn).toBeDefined();
        if (spawn?.type !== 'continuousSpawn') return;
        expect(spawn.trigger.intervalRounds).toBe(1);
        expect(spawn.spawns[0]).toMatchObject({ characterId: 'dark_wolf', spawnCount: ROUND_WOLF_COUNT });
    });

    it('corrupts the cave crystals; their light fades to nothing over the first two rounds', () => {
        const engine = initMission();
        const cave = Object.values(EAST_CAVE_CRYSTAL_POINTS).map(
            (pt) => engine.specialTiles.find((t) => t.col === pt.col && t.row === pt.row)!,
        );
        expect(cave).toHaveLength(6);
        const start = cave[0]!.emitsLight!.lightAmount;
        for (const t of cave) {
            expect(t.defId).toBe('DarkCrystal');
            expect(t.emitsLight!.lightAmount).toBe(start);
        }
        expect(start).toBeGreaterThan(0);

        const lightAt = (rounds: number) => {
            engine.gameTime = rounds * ROUND_DURATION;
            engine.state.specialTileManager.processSpecialTileLightDecays();
            return cave[0]!.emitsLight!.lightAmount;
        };
        // The battle ticks decay from its first frame, which schedules the first step.
        expect(lightAt(0)).toBe(start);
        const halfway = lightAt(CAVE_CRYSTAL_FADE_ROUNDS / 2);
        expect(halfway).toBeGreaterThan(0);
        expect(halfway).toBeLessThan(start);
        expect(lightAt(CAVE_CRYSTAL_FADE_ROUNDS)).toBe(0);
        for (const t of cave) expect(t.emitsLight!.lightAmount).toBe(0);
        // The fade belongs to this battle only: the mission's own placements keep their full light.
        for (const p of DISPLACER_CAVE_CRYSTAL_TILES) expect(p.emitsLight!.lightAmount).toBe(start);
        engine.destroy();
    });

    it('never offers the cave crystals to Devour Light, even while they still glow', () => {
        const engine = initMission();
        const cave = engine.specialTiles.filter((t) =>
            Object.values(EAST_CAVE_CRYSTAL_POINTS).some((pt) => pt.col === t.col && pt.row === t.row),
        );
        expect(cave.every((t) => t.emitsLight!.lightAmount > 0 && !isDevourableLight(t))).toBe(true);
        // From inside the cave, the nearest light the spirit would fly to is a ring crystal in the arena.
        const inCave = { x: 15 * CELL_SIZE, y: 10 * CELL_SIZE };
        const target = findNearestLightTile(engine.specialTiles, inCave)!;
        expect(target.col).toBeGreaterThanOrEqual(DISPLACER_ARENA_ORIGIN_COL);
        engine.destroy();
    });

    it('turns DayLight damage off (no burning light pulses)', () => {
        const engine = initMission();
        engine.state.worldModifierManager.install(DISPLACER.worldModifiers ?? []);
        expect(engine.state.worldModifierManager.getDayLightDamageMultiplier(1)).toBe(0);
        engine.destroy();
    });
});
