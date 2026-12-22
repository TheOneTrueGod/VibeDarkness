import { TerrainLayerRenderer } from './TerrainLayerRenderer';
import { TerrainType, TERRAIN_PROPERTIES } from './TerrainType';
import { LAYER_ORDER } from './terrainLayerOrder';
import { FLOWER_PIXEL_PX, flowerCellPixels } from './flowerPattern';

/** Four cells that share vertex (vx, vy): NW, NE, SW, SE. */
const VERTEX_CELL_OFFSETS = [
    [-1, -1],
    [0, -1],
    [-1, 0],
    [0, 0],
] as const;

const CARDINAL_OFFSETS = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
] as const;

/** Marching-squares bit for the top-left vertex (TL << 3). */
export const MARCHING_SQUARE_TL = 8;
/** Marching-squares bit for the top-right vertex (TR << 2). */
export const MARCHING_SQUARE_TR = 4;
/** Marching-squares bit for the bottom-right vertex (BR << 1). */
export const MARCHING_SQUARE_BR = 2;
/** Marching-squares bit for the bottom-left vertex (BL << 0). */
export const MARCHING_SQUARE_BL = 1;
export const MARCHING_SQUARE_NONE = 0;
export const MARCHING_SQUARE_ALL =
    MARCHING_SQUARE_TL | MARCHING_SQUARE_TR | MARCHING_SQUARE_BR | MARCHING_SQUARE_BL;
/** Cardinal east grass of a dirt cell: left half (vertical dirt/grass edge). */
export const MARCHING_SQUARE_LEFT = MARCHING_SQUARE_TL | MARCHING_SQUARE_BL;
/** Grass north of a dirt run: bottom half (horizontal dirt/grass edge). */
export const MARCHING_SQUARE_BOTTOM = MARCHING_SQUARE_BL | MARCHING_SQUARE_BR;

function cellTouchesBlocker(
    col: number,
    row: number,
    getTypeAt: (c: number, r: number) => TerrainType,
    inGrid: (c: number, r: number) => boolean,
): boolean {
    for (const [dc, dr] of CARDINAL_OFFSETS) {
        const nc = col + dc;
        const nr = row + dr;
        if (!inGrid(nc, nr)) continue;
        if (TERRAIN_PROPERTIES[getTypeAt(nc, nr)].blocksBleed) return true;
    }
    return false;
}

/**
 * Marching-squares case for `terrainType` when painting cell (col, row).
 *
 * A vertex is inside if any of its 4 cells match `terrainType`. Rock is not a
 * same-material neighbour. On a grass cell that hugs rock, dirt at a rock-corner
 * vertex is ignored so the grass/dirt triangle sits on the open side of the cell
 * (horizontally opposite the wall), not against the rock face.
 *
 * Wrap: at a vertex on a rock corner, if both of this cell's sides at that vertex are
 * `terrainType`, the layer wraps around the rock and covers the corner. Without this, a
 * tile diagonal to the rock keeps a sliver of its own terrain pointing at the rock.
 *
 * Out-of-bounds cells are neither a type match nor a wall (the map edge is not a
 * rendered rock face). Pass `isInBounds` so OOB Rock from TerrainGrid.get is ignored.
 */
export function marchingSquareCase(
    col: number,
    row: number,
    terrainType: TerrainType,
    getTypeAt: (c: number, r: number) => TerrainType,
    isInBounds?: (c: number, r: number) => boolean,
): number {
    const inGrid = (c: number, r: number): boolean => (isInBounds ? isInBounds(c, r) : true);

    const huggingBlocker =
        getTypeAt(col, row) !== terrainType && cellTouchesBlocker(col, row, getTypeAt, inGrid);

    /** Both of this cell's sides at vertex (vx, vy) are `terrainType`. */
    const wrapsRockCorner = (vx: number, vy: number): boolean => {
        const sideCol = vx === col ? col - 1 : col + 1;
        const sideRow = vy === row ? row - 1 : row + 1;
        return (
            inGrid(col, sideRow) &&
            inGrid(sideCol, row) &&
            getTypeAt(col, sideRow) === terrainType &&
            getTypeAt(sideCol, row) === terrainType
        );
    };

    const vertexInside = (vx: number, vy: number): boolean => {
        let hasType = false;
        let hasBlocker = false;
        let hasTypeOnCell = false;
        let hasTypeDiagonalToCell = false;

        for (const [dx, dy] of VERTEX_CELL_OFFSETS) {
            const cx = vx + dx;
            const cy = vy + dy;
            if (!inGrid(cx, cy)) continue;
            const t = getTypeAt(cx, cy);
            if (TERRAIN_PROPERTIES[t].blocksBleed) {
                hasBlocker = true;
            }
            if (t !== terrainType) continue;
            hasType = true;
            if (cx === col && cy === row) {
                hasTypeOnCell = true;
            } else if (Math.abs(cx - col) === 1 && Math.abs(cy - row) === 1) {
                hasTypeDiagonalToCell = true;
            }
        }

        if (hasBlocker && wrapsRockCorner(vx, vy)) return true;
        if (huggingBlocker) {
            // Ignore dirt that shares a vertex with the rock so the triangle is
            // the horizontal mirror of a rock-adjacent corner (open side of the cell).
            return hasType && !hasBlocker;
        }
        if (!hasType) return false;
        if (!hasBlocker) return true;
        // Vertex sits on a rock corner, but this cell does not hug the wall.
        // Ignore cardinal-only matches so dirt does not paint a vertical half-cell
        // of bleed parallel to the rock face.
        return hasTypeOnCell || hasTypeDiagonalToCell;
    };

    const tl = vertexInside(col, row) ? MARCHING_SQUARE_TL : 0;
    const tr = vertexInside(col + 1, row) ? MARCHING_SQUARE_TR : 0;
    const br = vertexInside(col + 1, row + 1) ? MARCHING_SQUARE_BR : 0;
    const bl = vertexInside(col, row + 1) ? MARCHING_SQUARE_BL : 0;
    return tl | tr | br | bl;
}

/** Corners of cell (col, row) that soft layers above its own type cover between them, as marching-squares bits. */
function cornersCoveredByHigherLayers(
    col: number,
    row: number,
    getTypeAt: (c: number, r: number) => TerrainType,
    isInBounds?: (c: number, r: number) => boolean,
): number {
    const ownRank = LAYER_ORDER.indexOf(getTypeAt(col, row));
    let covered = MARCHING_SQUARE_NONE;
    if (ownRank < 0) return covered;
    for (let i = ownRank + 1; i < LAYER_ORDER.length; i++) {
        const layer = LAYER_ORDER[i];
        if (TERRAIN_PROPERTIES[layer].renderStrategy !== 'marching-squares') continue;
        covered |= marchingSquareCase(col, row, layer, getTypeAt, isInBounds);
        if (covered === MARCHING_SQUARE_ALL) break;
    }
    return covered;
}

/**
 * True when soft layers above the cell's own type would cover all four of its corners between
 * them. Such a cell (a lone shallow tile in water, a lone grass tile in dirt)
 * would vanish, so `drawCellCase` paints those layers as separate corner triangles instead,
 * leaving the cell's own terrain as a diamond between its edge midpoints. Cells next to one of their own
 * terrain are joined to it instead (`joinedStripPolygon`).
 */
export function isCellFullyCoveredByHigherLayers(
    col: number,
    row: number,
    getTypeAt: (c: number, r: number) => TerrainType,
    isInBounds?: (c: number, r: number) => boolean,
): boolean {
    return cornersCoveredByHigherLayers(col, row, getTypeAt, isInBounds) === MARCHING_SQUARE_ALL;
}

/** A cell's edges clockwise from north: step to the neighbour, and the two corners the edge joins. */
const CELL_EDGES = [
    { dc: 0, dr: -1, corners: MARCHING_SQUARE_TL | MARCHING_SQUARE_TR },
    { dc: 1, dr: 0, corners: MARCHING_SQUARE_TR | MARCHING_SQUARE_BR },
    { dc: 0, dr: 1, corners: MARCHING_SQUARE_BOTTOM },
    { dc: -1, dr: 0, corners: MARCHING_SQUARE_LEFT },
] as const;

/**
 * The part of cell (col, row) that stays its own terrain so a narrow strip reads as joined, as a convex
 * polygon in cell units (0 to 1), or null when no edge needs it.
 *
 * An edge needs it when higher soft layers cover both of its corners although the cell across it has the
 * same terrain: without this the two cells meet at a point (one-tile strips) or not at all (a strip running
 * into a wider patch). Such an edge stays open for `stripWidth` of its length, centred.
 */
export function joinedStripPolygon(
    col: number,
    row: number,
    stripWidth: number,
    getTypeAt: (c: number, r: number) => TerrainType,
    isInBounds: (c: number, r: number) => boolean,
): [number, number][] | null {
    if (stripWidth <= 0) return null;
    const own = getTypeAt(col, row);
    const covered = cornersCoveredByHigherLayers(col, row, getTypeAt, isInBounds);
    const pinched = CELL_EDGES.map((e) => (covered & e.corners) === e.corners);
    const open = CELL_EDGES.map(
        (e, i) => pinched[i] && isInBounds(col + e.dc, row + e.dr) && getTypeAt(col + e.dc, row + e.dr) === own,
    );
    if (!open.includes(true)) return null;

    const half = stripWidth / 2;
    const points: [number, number][] = [];
    CELL_EDGES.forEach(({ dc, dr }, i) => {
        if (open[i]) {
            // Both ends of the opening, in clockwise order.
            points.push([0.5 + dc / 2 + dr * half, 0.5 + dr / 2 - dc * half]);
            points.push([0.5 + dc / 2 - dr * half, 0.5 + dr / 2 + dc * half]);
            return;
        }
        // A closed side runs along the strip when the strip turns or passes beside it; otherwise it is the
        // strip's tapered end, or an edge the cell keeps anyway, and reaches the edge midpoint.
        const besideStrip = pinched[i] && (open[(i + 1) % 4] || open[(i + 3) % 4]);
        const reach = besideStrip ? half : 0.5;
        points.push([0.5 + dc * reach, 0.5 + dr * reach]);
    });
    return points;
}

/** Drawing options shared by every soft layer of a map. */
export interface MarchingSquaresOptions {
    /**
     * Width, as a fraction of a cell, kept open between same-terrain cells that higher soft layers would pinch
     * apart (see {@link joinedStripPolygon}). 0 leaves them as separate diamonds.
     */
    stripWidth?: number;
}

/** Strip width the game draws with. */
export const DEFAULT_STRIP_WIDTH = 0.75;

const SINGLE_CORNER_CASES = [MARCHING_SQUARE_TL, MARCHING_SQUARE_TR, MARCHING_SQUARE_BR, MARCHING_SQUARE_BL] as const;

export class MarchingSquaresLayerRenderer extends TerrainLayerRenderer {
    override readonly blocksBleed = false;

    private readonly stripWidth: number;

    constructor(
        private readonly terrainType: TerrainType,
        options: MarchingSquaresOptions = {},
    ) {
        super();
        this.stripWidth = options.stripWidth ?? DEFAULT_STRIP_WIDTH;
    }

    /**
     * Draw all cells of this terrain type using marching squares.
     * Skips cells whose terrain type blocks bleed (e.g. hard-edge rock).
     */
    override drawLayer(
        ctx: CanvasRenderingContext2D,
        getTypeAt: (c: number, r: number) => TerrainType,
        width: number,
        height: number,
        cellSize: number,
    ): void {
        const cs = cellSize;
        const terrainType = this.terrainType;

        ctx.fillStyle = TERRAIN_PROPERTIES[terrainType].color;
        const isInBounds = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < width && r < height;

        for (let row = 0; row < height; row++) {
            for (let col = 0; col < width; col++) {
                if (TERRAIN_PROPERTIES[getTypeAt(col, row)].blocksBleed) continue;
                const caseIdx = marchingSquareCase(col, row, terrainType, getTypeAt, isInBounds);
                if (caseIdx === MARCHING_SQUARE_NONE) continue;
                this.drawCellCase(ctx, col * cs, row * cs, cs, col, row, caseIdx, getTypeAt, isInBounds);
                this.drawSurfacePattern(ctx, col, row, cs, getTypeAt, isInBounds);
            }
        }
    }

    /**
     * Repaint a single cell via marching squares.
     * Skips if this cell's terrain type blocks bleed.
     * Vertex values are computed from getTypeAt (OOB-safe — returns Rock by convention).
     */
    override drawCell(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        _cellSize: number,
        col: number,
        row: number,
        getTypeAt: (c: number, r: number) => TerrainType,
        gridWidth?: number,
        gridHeight?: number,
    ): void {
        if (TERRAIN_PROPERTIES[getTypeAt(col, row)].blocksBleed) return;

        const isInBounds = (c: number, r: number): boolean =>
            gridWidth === undefined || gridHeight === undefined
                ? true
                : c >= 0 && r >= 0 && c < gridWidth && r < gridHeight;
        const caseIdx = marchingSquareCase(col, row, this.terrainType, getTypeAt, isInBounds);
        if (caseIdx === MARCHING_SQUARE_NONE) return;

        ctx.fillStyle = TERRAIN_PROPERTIES[this.terrainType].color;
        this.drawCellCase(ctx, x, y, _cellSize, col, row, caseIdx, getTypeAt, isInBounds);
        this.drawSurfacePattern(ctx, col, row, _cellSize, getTypeAt, isInBounds);
    }

    /**
     * Draw this layer's `surfacePattern` (Flowers) into cell (col, row): the art pixels of every cell of this type in
     * the 3x3 block around it that land inside this cell. Each pixel belongs to exactly one cell, so a full build and a
     * single repainted cell draw the same thing, and a flower may spill a little past its own cell. Restores this
     * layer's fill colour afterwards.
     */
    private drawSurfacePattern(
        ctx: CanvasRenderingContext2D,
        col: number,
        row: number,
        cs: number,
        getTypeAt: (c: number, r: number) => TerrainType,
        isInBounds: (c: number, r: number) => boolean,
    ): void {
        if (TERRAIN_PROPERTIES[this.terrainType].surfacePattern !== 'flowers') return;
        const x0 = col * cs;
        const y0 = row * cs;
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                const sc = col + dc;
                const sr = row + dr;
                if (!isInBounds(sc, sr) || getTypeAt(sc, sr) !== this.terrainType) continue;
                const ox = sc * cs;
                const oy = sr * cs;
                for (const p of flowerCellPixels(sc, sr, cs)) {
                    const px = ox + p.x;
                    const py = oy + p.y;
                    if (px < x0 || py < y0 || px + FLOWER_PIXEL_PX > x0 + cs || py + FLOWER_PIXEL_PX > y0 + cs) continue;
                    ctx.fillStyle = p.color;
                    ctx.fillRect(px, py, FLOWER_PIXEL_PX, FLOWER_PIXEL_PX);
                }
            }
        }
        ctx.fillStyle = TERRAIN_PROPERTIES[this.terrainType].color;
    }

    /**
     * Draw this layer's case on a cell. On a cell of another type that higher layers would cover
     * completely, draw each corner as its own triangle so the cell keeps its own diamond. On a lower cell
     * joined to its neighbours as a strip, draw around the strip.
     */
    private drawCellCase(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        s: number,
        col: number,
        row: number,
        caseIdx: number,
        getTypeAt: (c: number, r: number) => TerrainType,
        isInBounds: (c: number, r: number) => boolean,
    ): void {
        const own = getTypeAt(col, row);
        const strip =
            LAYER_ORDER.indexOf(this.terrainType) > LAYER_ORDER.indexOf(own)
                ? joinedStripPolygon(col, row, this.stripWidth, getTypeAt, isInBounds)
                : null;
        if (strip) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y, s, s);
            strip.forEach(([px, py], i) => {
                if (i === 0) ctx.moveTo(x + px * s, y + py * s);
                else ctx.lineTo(x + px * s, y + py * s);
            });
            ctx.closePath();
            ctx.clip('evenodd');
            this.drawMarchingCase(ctx, x, y, s, caseIdx);
            ctx.restore();
            return;
        }
        if (
            own !== this.terrainType &&
            isCellFullyCoveredByHigherLayers(col, row, getTypeAt, isInBounds)
        ) {
            for (const corner of SINGLE_CORNER_CASES) {
                if (caseIdx & corner) this.drawMarchingCase(ctx, x, y, s, corner);
            }
            return;
        }
        this.drawMarchingCase(ctx, x, y, s, caseIdx);
    }

    /**
     * Draw the filled shape for a single marching squares case.
     * Cell origin is (x, y), size is s × s. Midpoints of edges are the interpolation points.
     */
    private drawMarchingCase(
        ctx: CanvasRenderingContext2D,
        x: number,
        y: number,
        s: number,
        caseIdx: number,
    ): void {
        const h = s / 2;

        ctx.beginPath();

        switch (caseIdx) {
            case MARCHING_SQUARE_BL:
                ctx.moveTo(x, y + h);
                ctx.lineTo(x + h, y + s);
                ctx.lineTo(x, y + s);
                break;
            case MARCHING_SQUARE_BR:
                ctx.moveTo(x + h, y + s);
                ctx.lineTo(x + s, y + h);
                ctx.lineTo(x + s, y + s);
                break;
            case MARCHING_SQUARE_BOTTOM:
                ctx.moveTo(x, y + h);
                ctx.lineTo(x + s, y + h);
                ctx.lineTo(x + s, y + s);
                ctx.lineTo(x, y + s);
                break;
            case MARCHING_SQUARE_TR:
                ctx.moveTo(x + h, y);
                ctx.lineTo(x + s, y);
                ctx.lineTo(x + s, y + h);
                break;
            case MARCHING_SQUARE_TR | MARCHING_SQUARE_BL: // saddle — two triangles
                ctx.moveTo(x, y + h);
                ctx.lineTo(x + h, y + s);
                ctx.lineTo(x, y + s);
                ctx.closePath();
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(x + h, y);
                ctx.lineTo(x + s, y);
                ctx.lineTo(x + s, y + h);
                break;
            case MARCHING_SQUARE_TR | MARCHING_SQUARE_BR:
                ctx.moveTo(x + h, y);
                ctx.lineTo(x + s, y);
                ctx.lineTo(x + s, y + s);
                ctx.lineTo(x + h, y + s);
                break;
            case MARCHING_SQUARE_TR | MARCHING_SQUARE_BOTTOM:
                ctx.moveTo(x, y + h);
                ctx.lineTo(x + h, y);
                ctx.lineTo(x + s, y);
                ctx.lineTo(x + s, y + s);
                ctx.lineTo(x, y + s);
                break;
            case MARCHING_SQUARE_TL:
                ctx.moveTo(x, y);
                ctx.lineTo(x + h, y);
                ctx.lineTo(x, y + h);
                break;
            case MARCHING_SQUARE_LEFT:
                ctx.moveTo(x, y);
                ctx.lineTo(x + h, y);
                ctx.lineTo(x + h, y + s);
                ctx.lineTo(x, y + s);
                break;
            case MARCHING_SQUARE_TL | MARCHING_SQUARE_BR: // saddle — two triangles
                ctx.moveTo(x, y);
                ctx.lineTo(x + h, y);
                ctx.lineTo(x, y + h);
                ctx.closePath();
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(x + h, y + s);
                ctx.lineTo(x + s, y + h);
                ctx.lineTo(x + s, y + s);
                break;
            case MARCHING_SQUARE_LEFT | MARCHING_SQUARE_BR:
                ctx.moveTo(x, y);
                ctx.lineTo(x + h, y);
                ctx.lineTo(x + s, y + h);
                ctx.lineTo(x + s, y + s);
                ctx.lineTo(x, y + s);
                break;
            case MARCHING_SQUARE_TL | MARCHING_SQUARE_TR:
                ctx.moveTo(x, y);
                ctx.lineTo(x + s, y);
                ctx.lineTo(x + s, y + h);
                ctx.lineTo(x, y + h);
                break;
            case MARCHING_SQUARE_TL | MARCHING_SQUARE_TR | MARCHING_SQUARE_BL:
                ctx.moveTo(x, y);
                ctx.lineTo(x + s, y);
                ctx.lineTo(x + s, y + h);
                ctx.lineTo(x + h, y + s);
                ctx.lineTo(x, y + s);
                break;
            case MARCHING_SQUARE_TL | MARCHING_SQUARE_TR | MARCHING_SQUARE_BR:
                ctx.moveTo(x, y);
                ctx.lineTo(x + s, y);
                ctx.lineTo(x + s, y + s);
                ctx.lineTo(x + h, y + s);
                ctx.lineTo(x, y + h);
                break;
            case MARCHING_SQUARE_ALL:
                ctx.rect(x, y, s, s);
                break;
        }

        ctx.closePath();
        ctx.fill();
    }
}
