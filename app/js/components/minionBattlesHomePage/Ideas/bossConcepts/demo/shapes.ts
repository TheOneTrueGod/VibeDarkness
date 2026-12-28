/** Areas an attack can cover in a demo, in world px, with one question: how far inside is this point? */

export interface Vec {
    x: number;
    y: number;
}

export type Shape =
    | { kind: 'circle'; x: number; y: number; r: number }
    /** The band between two circles: standing close in or far out is safe. */
    | { kind: 'ring'; x: number; y: number; r0: number; r1: number }
    /** `from` leaves the part nearer than that safe: a slice of a ring. */
    | { kind: 'cone'; x: number; y: number; angle: number; half: number; range: number; from?: number }
    /** A straight strip `w` wide from one point to another. */
    | { kind: 'lane'; x0: number; y0: number; x1: number; y1: number; w: number }
    /** Any set of floor tiles, `size` px across. Make one with {@link tileShape}. */
    | TileShape;

export interface TileShape {
    kind: 'tiles';
    /** The middle of it, for labels. */
    x: number;
    y: number;
    size: number;
    cells: readonly TileCell[];
    keys: ReadonlySet<number>;
}

/** Column and row of a floor tile. */
export type TileCell = readonly [col: number, row: number];

/** One number per tile, for sets and maps of them. */
export function tileKey(col: number, row: number): number {
    return row * 4096 + col;
}

/** An attack on exactly these tiles, whatever shape they make. */
export function tileShape(cells: readonly TileCell[], size: number): TileShape {
    const n = Math.max(1, cells.length);
    return {
        kind: 'tiles',
        x: (cells.reduce((sum, [c]) => sum + c + 0.5, 0) / n) * size,
        y: (cells.reduce((sum, [, r]) => sum + r + 0.5, 0) / n) * size,
        size,
        cells,
        keys: new Set(cells.map(([c, r]) => tileKey(c, r))),
    };
}

/** Inside: how far to the nearest way out along a row or column. Outside: minus the distance to the nearest tile. */
function depthInTiles({ size, keys }: TileShape, x: number, y: number, pad: number): number {
    const col = Math.floor(x / size);
    const row = Math.floor(y / size);
    if (keys.has(tileKey(col, row))) {
        const run = (dc: number, dr: number) => {
            let n = 0;
            while (keys.has(tileKey(col + dc * (n + 1), row + dr * (n + 1)))) n++;
            return n * size;
        };
        return pad + Math.min(run(-1, 0) + x - col * size, run(1, 0) + (col + 1) * size - x, run(0, -1) + y - row * size, run(0, 1) + (row + 1) * size - y);
    }
    let gap = size * 2;
    for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
            if (!keys.has(tileKey(col + dc, row + dr))) continue;
            const left = (col + dc) * size;
            const top = (row + dr) * size;
            gap = Math.min(gap, Math.hypot(Math.max(0, left - x, x - left - size), Math.max(0, top - y, y - top - size)));
        }
    }
    return pad - gap;
}

export function dist(a: Vec, b: Vec): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

/** Signed smallest turn from `a` to `b`, in radians. */
export function angleDelta(a: number, b: number): number {
    let d = (b - a) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
}

/** The point on the segment `p0`-`p1` nearest to (x, y). */
export function nearestOnSegment(x: number, y: number, x0: number, y0: number, x1: number, y1: number): Vec {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : clamp(((x - x0) * dx + (y - y0) * dy) / len2, 0, 1);
    return { x: x0 + dx * t, y: y0 + dy * t };
}

/** How many px (x, y) is inside `shape` grown by `pad`. Zero or less is outside. */
export function depthInside(shape: Shape, x: number, y: number, pad = 0): number {
    switch (shape.kind) {
        case 'circle':
            return shape.r + pad - Math.hypot(x - shape.x, y - shape.y);
        case 'ring': {
            const d = Math.hypot(x - shape.x, y - shape.y);
            return Math.min(d - (shape.r0 - pad), shape.r1 + pad - d);
        }
        case 'cone': {
            const d = Math.hypot(x - shape.x, y - shape.y);
            const off = Math.abs(angleDelta(shape.angle, Math.atan2(y - shape.y, x - shape.x)));
            const near = shape.from ? d - (shape.from - pad) : Infinity;
            return Math.min(shape.range + pad - d, (shape.half - off) * d + pad, near);
        }
        case 'lane': {
            const p = nearestOnSegment(x, y, shape.x0, shape.y0, shape.x1, shape.y1);
            return shape.w / 2 + pad - Math.hypot(x - p.x, y - p.y);
        }
        case 'tiles':
            return depthInTiles(shape, x, y, pad);
    }
}
