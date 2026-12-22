import { describe, expect, it } from 'vitest';
import { TerrainType } from './TerrainType';
import {
    MARCHING_SQUARE_ALL,
    MARCHING_SQUARE_BL,
    MARCHING_SQUARE_BR,
    MARCHING_SQUARE_LEFT,
    MARCHING_SQUARE_NONE,
    MARCHING_SQUARE_TL,
    MARCHING_SQUARE_TR,
    MarchingSquaresLayerRenderer,
    isCellFullyCoveredByHigherLayers,
    joinedStripPolygon,
    marchingSquareCase,
} from './MarchingSquaresLayerRenderer';

const R = TerrainType.Rock;
const D = TerrainType.Dirt;
const G = TerrainType.Grass;

function gridLookup(cells: TerrainType[][]): {
    getTypeAt: (c: number, r: number) => TerrainType;
    isInBounds: (c: number, r: number) => boolean;
} {
    const height = cells.length;
    const width = cells[0]!.length;
    return {
        getTypeAt: (c, r) => {
            if (c < 0 || r < 0 || c >= width || r >= height) return TerrainType.Rock;
            return cells[r]![c]!;
        },
        isInBounds: (c, r) => c >= 0 && r >= 0 && c < width && r < height,
    };
}

function dirtCase(cells: TerrainType[][], col: number, row: number): number {
    const { getTypeAt, isInBounds } = gridLookup(cells);
    return marchingSquareCase(col, row, TerrainType.Dirt, getTypeAt, isInBounds);
}

describe('marchingSquareCase dirt bleed', () => {
    it('keeps a vertical half-cell blend on grass east of dirt when no rock is adjacent', () => {
        const cells = [
            [G, G, G],
            [G, D, G],
            [G, G, G],
        ];
        expect(dirtCase(cells, 1, 1)).toBe(MARCHING_SQUARE_ALL);
        expect(dirtCase(cells, 2, 1)).toBe(MARCHING_SQUARE_LEFT);
        expect(dirtCase(cells, 2, 0)).toBe(MARCHING_SQUARE_BL);
        expect(dirtCase(cells, 2, 2)).toBe(MARCHING_SQUARE_TL);
    });

    it('does not treat a rock face as adjacent on the grass/dirt edge', () => {
        // Cave mouth: dirt sandwiched by rock, grass to the east.
        const cells = [
            [R, G],
            [D, G],
            [R, G],
        ];
        expect(dirtCase(cells, 0, 1)).toBe(MARCHING_SQUARE_ALL);
        expect(dirtCase(cells, 1, 1)).toBe(MARCHING_SQUARE_NONE);
        // Dirt only shares vertices with the rock; those are ignored (no open-side dirt).
        expect(dirtCase(cells, 1, 0)).toBe(MARCHING_SQUARE_NONE);
        expect(dirtCase(cells, 1, 2)).toBe(MARCHING_SQUARE_NONE);
    });

    it('puts the dirt triangle on the open side of grass when a path meets a west wall', () => {
        const cells = [
            [R, G, G],
            [D, D, D],
            [R, D, D],
            [R, G, G],
        ];
        expect(dirtCase(cells, 1, 1)).toBe(MARCHING_SQUARE_ALL);
        // Horizontal flip of a rock-adjacent SW / NW triangle: SE and NE.
        expect(dirtCase(cells, 1, 0)).toBe(MARCHING_SQUARE_BR);
        expect(dirtCase(cells, 1, 3)).toBe(MARCHING_SQUARE_TR);
    });

    it('puts the dirt triangle on the open side of grass when a path meets an east wall', () => {
        const cells = [
            [G, G, R],
            [D, D, D],
            [D, D, R],
            [G, G, R],
        ];
        expect(dirtCase(cells, 1, 0)).toBe(MARCHING_SQUARE_BL);
        expect(dirtCase(cells, 1, 3)).toBe(MARCHING_SQUARE_TL);
    });

    it('ignores rock-corner dirt when the wall is north or south', () => {
        const northRock = [
            [R, R, R],
            [G, D, D],
            [G, D, G],
        ];
        expect(dirtCase(northRock, 0, 1)).toBe(MARCHING_SQUARE_BR);

        const southRock = [
            [G, D, G],
            [G, D, D],
            [R, R, R],
        ];
        expect(dirtCase(southRock, 0, 1)).toBe(MARCHING_SQUARE_TR);
    });
});

describe('marchingSquareCase wrap around a rock corner', () => {
    const W = TerrainType.Water;
    const S = TerrainType.ShallowWater;

    it('covers the corner of a tile diagonal to a rock when the layer is on both of its sides there', () => {
        const cells = [
            [W, W, W],
            [W, S, W],
            [R, W, W],
        ];
        const { getTypeAt, isInBounds } = gridLookup(cells);
        expect(marchingSquareCase(1, 1, W, getTypeAt, isInBounds)).toBe(MARCHING_SQUARE_ALL);
    });

    it('does not wrap when only one side of the tile at the rock corner is that layer', () => {
        const cells = [
            [W, W, W],
            [S, S, W],
            [R, W, W],
        ];
        const { getTypeAt, isInBounds } = gridLookup(cells);
        expect(marchingSquareCase(1, 1, W, getTypeAt, isInBounds) & MARCHING_SQUARE_BL).toBe(0);
    });
});

describe('lone soft tiles stay visible', () => {
    const W = TerrainType.Water;
    const S = TerrainType.ShallowWater;

    /** Counts fill() calls; everything else is a no-op. */
    function countingContext(): { ctx: CanvasRenderingContext2D; fills: () => number } {
        let fills = 0;
        const target: Record<string, unknown> = { fill: () => fills++ };
        const ctx = new Proxy(target, {
            get: (t, prop: string) => (prop in t ? t[prop] : () => {}),
            set: (t, prop: string, value) => {
                t[prop] = value;
                return true;
            },
        }) as unknown as CanvasRenderingContext2D;
        return { ctx, fills: () => fills };
    }

    it('reports a tile whose four corners all go to higher layers', () => {
        const lone = gridLookup([
            [W, W, W],
            [W, S, W],
            [W, W, W],
        ]);
        expect(isCellFullyCoveredByHigherLayers(1, 1, lone.getTypeAt, lone.isInBounds)).toBe(true);

        const pair = gridLookup([
            [W, W, W, W],
            [W, S, S, W],
            [W, S, S, W],
            [W, W, W, W],
        ]);
        expect(isCellFullyCoveredByHigherLayers(1, 1, pair.getTypeAt, pair.isInBounds)).toBe(false);
    });

    it('paints a fully covered tile as four corner triangles, leaving its own diamond', () => {
        const lone = gridLookup([
            [W, W, W],
            [W, S, W],
            [W, W, W],
        ]);
        const { ctx, fills } = countingContext();
        new MarchingSquaresLayerRenderer(W).drawCell(ctx, 40, 40, 40, 1, 1, lone.getTypeAt, 3, 3);
        expect(fills()).toBe(4);
    });

    it('paints a tile in a 2x2 patch as one shape, as before', () => {
        const pair = gridLookup([
            [W, W, W, W],
            [W, S, S, W],
            [W, S, S, W],
            [W, W, W, W],
        ]);
        const { ctx, fills } = countingContext();
        new MarchingSquaresLayerRenderer(W).drawCell(ctx, 40, 40, 40, 1, 1, pair.getTypeAt, 4, 4);
        expect(fills()).toBe(1);
    });
});

describe('joinedStripPolygon', () => {
    const WIDTH = 0.5;
    const polygon = (cells: TerrainType[][], col: number, row: number, width = WIDTH) => {
        const { getTypeAt, isInBounds } = gridLookup(cells);
        return joinedStripPolygon(col, row, width, getTypeAt, isInBounds);
    };
    /** Where the kept shape meets the cell's north, east, south and west edges, sorted along each edge. */
    const contacts = (points: [number, number][] | null) => {
        const along = (axis: 0 | 1, at: number) =>
            (points ?? []).filter((p) => p[axis] === at).map((p) => p[1 - axis]).sort((a, b) => a - b);
        return { n: along(1, 0), e: along(0, 1), s: along(1, 1), w: along(0, 0) };
    };
    const OPEN = [0.25, 0.75];

    it('keeps the shared edges of a vertical and a horizontal strip open', () => {
        const vertical = [[D, D, D], [D, G, D], [D, G, D], [D, G, D], [D, D, D]];
        expect(contacts(polygon(vertical, 1, 2))).toEqual({ n: OPEN, e: [], s: OPEN, w: [] });
        const horizontal = [[D, D, D, D, D], [D, G, G, G, D], [D, D, D, D, D]];
        expect(contacts(polygon(horizontal, 2, 1))).toEqual({ n: [], e: OPEN, s: [], w: OPEN });
    });

    it('tapers the end of a strip to the middle of its far edge', () => {
        const cells = [[D, D, D], [D, G, D], [D, G, D], [D, D, D]];
        expect(contacts(polygon(cells, 1, 1))).toEqual({ n: [0.5], e: [], s: OPEN, w: [] });
    });

    it('joins both arms of a bend', () => {
        const cells = [[D, D, D, D], [D, G, G, D], [D, G, D, D], [D, D, D, D]];
        expect(contacts(polygon(cells, 1, 1))).toEqual({ n: [], e: OPEN, s: OPEN, w: [] });
    });

    it('opens the wider patch where a strip runs into it', () => {
        const cells = [[D, D, G, D, D], [D, D, G, D, D], [D, G, G, G, D], [D, G, G, G, D], [D, D, D, D, D]];
        expect(contacts(polygon(cells, 2, 2)).n).toEqual(OPEN);
    });

    it('leaves lone tiles, diagonal pairs, wide patches and width 0 alone', () => {
        const lone = [[D, D, D], [D, G, D], [D, D, D]];
        expect(polygon(lone, 1, 1)).toBeNull();
        const diagonal = [[D, D, D, D], [D, G, D, D], [D, D, G, D], [D, D, D, D]];
        expect(polygon(diagonal, 1, 1)).toBeNull();
        const patch = [[D, D, D, D], [D, G, G, D], [D, G, G, D], [D, D, D, D]];
        expect(polygon(patch, 1, 1)).toBeNull();
        const strip = [[D, D, D], [D, G, D], [D, G, D], [D, D, D]];
        expect(polygon(strip, 1, 1, 0)).toBeNull();
    });
});
