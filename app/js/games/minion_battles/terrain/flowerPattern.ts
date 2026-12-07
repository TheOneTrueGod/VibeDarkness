/**
 * Flower pattern: the pixel flowers drawn over every Flowers cell (`surfacePattern: 'flowers'`), on the deep-grass fill.
 * Pure data and hashing; `MarchingSquaresLayerRenderer` draws the pixels.
 *
 * No repeating tile: every world cell builds its own layout from a hash of its (col, row), so there is no fixed set of
 * stamps to spot. On top of that, meadow "patches" drift across cells: two overlapping, offset 3x3-cell grids each pick
 * a favourite colour and a density, so flowers clump into loose drifts of one colour instead of an even confetti, and
 * the patch edges never line up with the tile grid.
 *
 * Flowers sit on a coarse pixel grid (`FLOWER_PIXEL_PX`) so they read as pixel art at battle zoom. A flower may spill a
 * pixel or two past its cell: the renderer draws, into each cell, the pixels of its own layout and of its neighbours'
 * that land inside it, so a lone repainted cell matches a full rebuild.
 */

import { hashCell, seededRng } from './gravelSpeckle';

/** Size of one art pixel in world px. */
export const FLOWER_PIXEL_PX = 2;

/** Bright petal colours. */
export const FLOWER_PETAL_COLORS: readonly string[] = [
    '#ff6fae', // pink
    '#ff4040', // red
    '#ffd93b', // yellow
    '#f7f4ff', // white
    '#b46cff', // violet
    '#ff9a3b', // orange
    '#62b8ff', // sky blue
    '#ff52d9', // magenta
];
/** Flower centres: gold for most, brown for yellow petals (so they do not vanish). */
const CENTRE_GOLD = '#ffe45e';
const CENTRE_BROWN = '#7a4210';
const YELLOW_PETAL = 2;
/** Leaves and stems (darker than the deep-grass fill), and light grass blades (lighter). */
const LEAF_DARK = '#1b5e20';
const BLADE_LIGHT = '#43a047';

/** One art pixel, in world px relative to the cell's top-left (may fall a little outside the cell). */
export interface FlowerPixel {
    x: number;
    y: number;
    color: string;
}

type Offset = readonly [number, number];

/** Flower shapes as art-pixel offsets from the flower's centre. `petals` take the petal colour, `centre` the centre. */
interface FlowerShape {
    petals: readonly Offset[];
    centre: readonly Offset[];
    leaves: readonly Offset[];
}

const SHAPES: readonly FlowerShape[] = [
    // Daisy: a plus of petals.
    { petals: [[0, -1], [1, 0], [0, 1], [-1, 0]], centre: [[0, 0]], leaves: [[1, 2], [0, 2]] },
    // Bloom: a diamond of petals two pixels out.
    {
        petals: [[0, -2], [2, 0], [0, 2], [-2, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]],
        centre: [[0, 0]],
        leaves: [[-2, 2], [2, 2]],
    },
    // Tulip: a cup on a stem.
    { petals: [[-1, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [0, -1]], centre: [], leaves: [[0, 1], [0, 2], [-1, 2]] },
    // Star: diagonal petals.
    { petals: [[-1, -1], [1, -1], [-1, 1], [1, 1]], centre: [[0, 0]], leaves: [[0, 2]] },
    // Bud: one petal pixel and a leaf.
    { petals: [[0, 0]], centre: [], leaves: [[0, 1]] },
];
const BUD_SHAPE = SHAPES.length - 1;

/** A meadow patch: favourite colour and density, from one of two offset 3x3-cell grids. */
function patchAt(col: number, row: number, grid: 0 | 1): { color: number; density: number } {
    const ox = grid === 0 ? 0 : 1;
    const oy = grid === 0 ? 0 : 2;
    const h = hashCell(Math.floor((col + ox) / 3), Math.floor((row + oy) / 3), 101 + grid);
    return { color: h % FLOWER_PETAL_COLORS.length, density: 0.55 + ((h >>> 8) % 1000) / 1000 };
}

/** Build one cell's art pixels. Deterministic in (col, row, cellSize). */
function buildCell(col: number, row: number, cellSize: number): FlowerPixel[] {
    const rand = seededRng(hashCell(col, row, 31));
    const patches = [patchAt(col, row, 0), patchAt(col, row, 1)];
    const density = (patches[0].density + patches[1].density) / 2;
    const span = Math.floor(cellSize / FLOWER_PIXEL_PX); // art pixels across the cell
    const out: FlowerPixel[] = [];
    const push = (px: number, py: number, color: string): void => {
        out.push({ x: px * FLOWER_PIXEL_PX, y: py * FLOWER_PIXEL_PX, color });
    };

    // A few light blades first, so flowers draw over them.
    const blades = 2 + Math.floor(rand() * 4);
    for (let i = 0; i < blades; i++) {
        const bx = Math.floor(rand() * span);
        const by = Math.floor(rand() * (span - 1));
        push(bx, by, BLADE_LIGHT);
        push(bx, by + 1, BLADE_LIGHT);
    }

    const flowers = Math.max(1, Math.round((2 + rand() * 4) * density));
    const buds = Math.round(rand() * 3 * density);
    const placed: Offset[] = [];
    const margin = 2;
    for (let i = 0; i < flowers + buds; i++) {
        const isBud = i >= flowers;
        // A few tries for a spot clear of the flowers already placed, so blooms do not merge into blobs.
        let spot: Offset | null = null;
        for (let attempt = 0; attempt < 6 && !spot; attempt++) {
            const cx = margin + Math.floor(rand() * (span - margin * 2));
            const cy = margin + Math.floor(rand() * (span - margin * 2));
            if (placed.every(([px, py]) => Math.abs(px - cx) + Math.abs(py - cy) >= (isBud ? 3 : 5))) spot = [cx, cy];
        }
        if (!spot) continue;
        placed.push(spot);
        const shape = SHAPES[isBud ? BUD_SHAPE : Math.floor(rand() * BUD_SHAPE)];
        // Mostly the local patch colours, sometimes any colour, so drifts have strays.
        const roll = rand();
        const petal =
            roll < 0.4 ? patches[0].color : roll < 0.75 ? patches[1].color : Math.floor(rand() * FLOWER_PETAL_COLORS.length);
        const [cx, cy] = spot;
        for (const [dx, dy] of shape.leaves) push(cx + dx, cy + dy, LEAF_DARK);
        for (const [dx, dy] of shape.petals) push(cx + dx, cy + dy, FLOWER_PETAL_COLORS[petal]);
        const centre = petal === YELLOW_PETAL ? CENTRE_BROWN : CENTRE_GOLD;
        for (const [dx, dy] of shape.centre) push(cx + dx, cy + dy, centre);
    }
    return out;
}

const cache = new Map<string, readonly FlowerPixel[]>();

/** The art pixels of the Flowers cell at world (col, row), relative to its top-left. Cached; deterministic. */
export function flowerCellPixels(col: number, row: number, cellSize: number): readonly FlowerPixel[] {
    const key = `${col},${row},${cellSize}`;
    let pixels = cache.get(key);
    if (!pixels) {
        pixels = buildCell(col, row, cellSize);
        cache.set(key, pixels);
    }
    return pixels;
}
