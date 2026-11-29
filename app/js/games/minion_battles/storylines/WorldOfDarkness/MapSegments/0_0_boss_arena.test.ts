import { describe, it, expect } from 'vitest';
import { TerrainType } from '../../../terrain/TerrainType';
import {
    ARENA_OUTSIDE_ROAD_SPAWN_POINTS,
    ARENA_RING_SPAWN_POINTS,
    ARENA_WEST_PATH_COL_END,
    ARENA_WEST_PATH_COL_START,
    ARENA_WEST_PATH_ROW_END,
    ARENA_WEST_PATH_ROW_START,
    BOSS_ARENA_CENTER,
    BOSS_ARENA_DIRT_RADIUS,
    BOSS_ARENA_OUTER_BOULDERS,
    BOSS_ARENA_ROCKS,
    BOSS_ARENA_SIZE,
    MAP_SEGMENT_0_0_BOSS_ARENA,
} from './0_0_boss_arena';

describe('boss arena outer boulders', () => {
    it('has ten distinct boulders that do not overlap the interior rocks', () => {
        const keys = new Set(BOSS_ARENA_OUTER_BOULDERS.map((b) => `${b.col},${b.row}`));
        expect(BOSS_ARENA_OUTER_BOULDERS).toHaveLength(10);
        expect(keys.size).toBe(10);
        for (const r of BOSS_ARENA_ROCKS) expect(keys.has(`${r.col},${r.row}`)).toBe(false);
    });

    it('are Rock tiles inside the map, outside the dirt circle and off the west path', () => {
        for (const b of BOSS_ARENA_OUTER_BOULDERS) {
            expect(b.col).toBeGreaterThanOrEqual(0);
            expect(b.row).toBeGreaterThanOrEqual(0);
            expect(b.col).toBeLessThan(BOSS_ARENA_SIZE);
            expect(b.row).toBeLessThan(BOSS_ARENA_SIZE);
            expect(MAP_SEGMENT_0_0_BOSS_ARENA[b.row][b.col]).toBe(TerrainType.Rock);
            const dc = b.col - BOSS_ARENA_CENTER.col;
            const dr = b.row - BOSS_ARENA_CENTER.row;
            expect(dc * dc + dr * dr).toBeGreaterThan(BOSS_ARENA_DIRT_RADIUS * BOSS_ARENA_DIRT_RADIUS);
            const onPath =
                b.col >= ARENA_WEST_PATH_COL_START &&
                b.col <= ARENA_WEST_PATH_COL_END &&
                b.row >= ARENA_WEST_PATH_ROW_START &&
                b.row <= ARENA_WEST_PATH_ROW_END;
            expect(onPath).toBe(false);
        }
    });

    it('leave ring spawn points and road spawn points open', () => {
        for (const p of [...ARENA_RING_SPAWN_POINTS, ...ARENA_OUTSIDE_ROAD_SPAWN_POINTS]) {
            expect(MAP_SEGMENT_0_0_BOSS_ARENA[p.row][p.col]).not.toBe(TerrainType.Rock);
        }
    });
});
