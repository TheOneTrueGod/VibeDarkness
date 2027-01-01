import { describe, expect, it } from 'vitest';
import { TerrainGrid } from './TerrainGrid';
import { TerrainType } from './TerrainType';
import { TerrainManager } from './TerrainManager';
import { TerrainLayerManager } from '../game/TerrainLayerManager';
import {
    bresenhamGridLine,
    buildPlayerMovePathThroughWaypoints,
    buildPlayerPixelMove,
    buildPlayerWaypointMove,
    concatGridMoveSegments,
    isDirectGridLineTraversable,
    resolvePlayerMoveSegment,
    resolvePlayerMoveTargetPixel,
} from './playerMovePath';
import { pathCellAt, pathCellPoint } from './pathCell';
import { hasLineOfWalk } from '../pathfinding/lineOfWalk';

function managerFromTypes(rows: TerrainType[][]): TerrainManager {
    const grid = TerrainGrid.fromArray(rows, 40);
    const tm = new TerrainManager(grid);
    tm.setTerrainLayers(new TerrainLayerManager());
    return tm;
}

describe('bresenhamGridLine', () => {
    it('returns inclusive endpoints for axis-aligned lines', () => {
        expect(bresenhamGridLine(0, 0, 3, 0)).toEqual([
            { col: 0, row: 0 },
            { col: 1, row: 0 },
            { col: 2, row: 0 },
            { col: 3, row: 0 },
        ]);
    });

    it('returns diagonal steps for diagonal lines', () => {
        expect(bresenhamGridLine(0, 0, 2, 2)).toEqual([
            { col: 0, row: 0 },
            { col: 1, row: 1 },
            { col: 2, row: 2 },
        ]);
    });
});

describe('isDirectGridLineTraversable', () => {
    it('returns false when the line crosses bedrock rock', () => {
        const tm = managerFromTypes([
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
            [TerrainType.Grass, TerrainType.Rock, TerrainType.Grass],
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
        ]);
        expect(isDirectGridLineTraversable(tm, 0, 1, 2, 1)).toBe(false);
    });

    it('returns true for clear grass line', () => {
        const tm = managerFromTypes([
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
        ]);
        expect(isDirectGridLineTraversable(tm, 0, 0, 2, 0)).toBe(true);
    });

    it('returns false when a created rock blocks the line', () => {
        const tm = managerFromTypes([
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
        ]);
        // Line is clear initially.
        expect(isDirectGridLineTraversable(tm, 0, 1, 2, 1)).toBe(true);
        // Create a rock on the direct line.
        tm.createOrMarkRock(1, 1);
        tm.clearPathCache();
        // Now the line is blocked.
        expect(isDirectGridLineTraversable(tm, 0, 1, 2, 1)).toBe(false);
    });
});

describe('resolvePlayerMoveSegment', () => {
    it('uses a single destination cell when the grid line is unobstructed (straight world move)', () => {
        const tm = managerFromTypes([
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
        ]);
        const p = resolvePlayerMoveSegment(tm, 0, 0, 2, 0);
        expect(p).toEqual([{ col: 2, row: 0 }]);
    });

    it('falls back to A* when line crosses rock', () => {
        const tm = managerFromTypes([
            [TerrainType.Grass, TerrainType.Rock, TerrainType.Grass],
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
        ]);
        const direct = resolvePlayerMoveSegment(tm, 0, 0, 2, 0);
        expect(direct?.find((c) => c.col === 1 && c.row === 0)).toBeUndefined();
        expect(direct?.[direct.length - 1]).toEqual({ col: 2, row: 0 });
    });
});

describe('resolvePlayerMoveTargetPixel', () => {
    const grass = TerrainType.Grass;
    const rows = [
        [grass, grass, grass],
        [grass, TerrainType.Rock, grass],
        [grass, grass, grass],
    ];

    it('keeps a pixel inside the walkable final cell', () => {
        const tm = managerFromTypes(rows);
        const px = { x: 2 * 40 + 10, y: 0 * 40 + 30 };
        expect(resolvePlayerMoveTargetPixel(tm, [{ col: 2, row: 0 }], px, 20, 20)).toEqual(px);
    });

    it('drops a pixel inside an unwalkable cell (path snapped to a neighbour)', () => {
        const tm = managerFromTypes(rows);
        const path = buildPlayerMovePathThroughWaypoints(tm, 0, 1, [{ col: 1, row: 1 }])!;
        const px = { x: 1 * 40 + 20, y: 1 * 40 + 20 };
        expect(resolvePlayerMoveTargetPixel(tm, path, px, 20, 60)).toBeUndefined();
    });

    it('drops a pixel whose last leg is blocked by rock', () => {
        const tm = managerFromTypes([
            [grass, TerrainType.Rock, grass],
            [grass, grass, grass],
        ]);
        // From the centre of (0,0) straight to a pixel in (2,0) crosses the rock at (1,0).
        expect(resolvePlayerMoveTargetPixel(tm, [{ col: 2, row: 0 }], { x: 100, y: 20 }, 20, 20)).toBeUndefined();
    });
});

describe('concatGridMoveSegments', () => {
    it('drops duplicate junction cell', () => {
        expect(concatGridMoveSegments([{ col: 0, row: 0 }, { col: 1, row: 0 }], [{ col: 1, row: 0 }, { col: 1, row: 1 }])).toEqual([
            { col: 0, row: 0 },
            { col: 1, row: 0 },
            { col: 1, row: 1 },
        ]);
    });
});

describe('buildPlayerMovePathThroughWaypoints', () => {
    it('chains two clear segments', () => {
        const tm = managerFromTypes([
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
            [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
        ]);
        const path = buildPlayerMovePathThroughWaypoints(tm, 0, 0, [
            { col: 2, row: 0 },
            { col: 2, row: 1 },
        ]);
        expect(path).toEqual([{ col: 2, row: 0 }, { col: 2, row: 1 }]);
    });
});

describe('buildPlayerPixelMove', () => {
    const grass = TerrainType.Grass;
    const rows = [
        [grass, grass, grass],
        [grass, TerrainType.Rock, grass],
        [grass, grass, grass],
    ];

    it('moves to the exact pixel in another cell', () => {
        const tm = managerFromTypes(rows);
        const px = { x: 2 * 40 + 7, y: 0 * 40 + 33 };
        expect(buildPlayerPixelMove(tm, 20, 20, px)).toEqual({ path: [{ col: 2, row: 0 }], targetPixel: px });
    });

    it("moves to the exact pixel inside the unit's own cell", () => {
        const tm = managerFromTypes(rows);
        const px = { x: 5, y: 35 };
        expect(buildPlayerPixelMove(tm, 20, 20, px)).toEqual({ path: [{ col: 0, row: 0 }], targetPixel: px });
    });

    it('drops the pixel when the clicked cell is unwalkable', () => {
        const tm = managerFromTypes(rows);
        const move = buildPlayerPixelMove(tm, 20, 60, { x: 60, y: 60 });
        expect(move?.path.length).toBeGreaterThan(0);
        expect(move?.targetPixel).toBeUndefined();
    });
});

describe('buildPlayerWaypointMove', () => {
    const grass = TerrainType.Grass;
    const rock = TerrainType.Rock;
    const open = [[grass, grass, grass], [grass, grass, grass], [grass, grass, grass]];

    it('goes through the exact point of every waypoint', () => {
        const a = { x: 2 * 40 + 7, y: 33 };
        const b = { x: 2 * 40 + 31, y: 2 * 40 + 4 };
        expect(buildPlayerWaypointMove(managerFromTypes(open), 20, 20, [pathCellAt(a), pathCellAt(b)])).toEqual({
            path: [{ col: 2, row: 0, ...a }, { col: 2, row: 2 }],
            targetPixel: b,
        });
    });

    it('takes several waypoints inside one cell', () => {
        const a = { x: 5, y: 5 };
        const b = { x: 35, y: 30 };
        expect(buildPlayerWaypointMove(managerFromTypes(open), 20, 20, [pathCellAt(a), pathCellAt(b)])).toEqual({
            path: [{ col: 0, row: 0, ...a }, { col: 0, row: 0 }],
            targetPixel: b,
        });
    });

    it('goes through the centre of a waypoint without an exact point', () => {
        const b = { x: 2 * 40 + 31, y: 2 * 40 + 4 };
        expect(buildPlayerWaypointMove(managerFromTypes(open), 20, 20, [{ col: 2, row: 0 }, pathCellAt(b)])).toEqual({
            path: [{ col: 2, row: 0 }, { col: 2, row: 2 }],
            targetPixel: b,
        });
    });

    it('never cuts through rock on the way from one off-centre waypoint to the next', () => {
        const tm = managerFromTypes([
            [grass, grass, grass, grass],
            [grass, rock, grass, grass],
            [grass, grass, grass, grass],
            [grass, grass, rock, grass],
        ]);
        const spots = [3, 20, 37].flatMap((x) => [3, 20, 37].map((y) => ({ x, y })));
        const cells = [[0, 0], [2, 0], [0, 2], [3, 1], [3, 3], [1, 2]];
        const points = cells.flatMap(([c, r]) => spots.map((s) => ({ x: c! * 40 + s.x, y: r! * 40 + s.y })));
        for (const a of points) {
            for (const b of points) {
                const move = buildPlayerWaypointMove(tm, 20, 20, [pathCellAt(a), pathCellAt(b)])!;
                const stops = move.path.map(pathCellPoint);
                if (move.targetPixel) stops[stops.length - 1] = move.targetPixel;
                for (let i = 1; i < stops.length; i++) {
                    const [p, q] = [stops[i - 1]!, stops[i]!];
                    expect(hasLineOfWalk(tm.nav, 'default', p.x, p.y, q.x, q.y, 0), JSON.stringify({ a, b, stops })).toBe(true);
                }
            }
        }
    });
});
