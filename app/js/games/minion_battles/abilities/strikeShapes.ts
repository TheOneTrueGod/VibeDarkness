/**
 * Strike shapes: the areas a telegraphed strike can cover, as plain data. One module answers "who does it hit" and
 * "what does the warning look like", so what is drawn on the floor is always what lands.
 *
 * `ShapeStrikeBehaviour` (`CastBehaviours/`) plans a list of these, draws them through the windup and hits everyone
 * inside any of them once. Shapes are JSON-safe: they live on the cast payload and in director states.
 */

import type { IAbilityPreviewGraphics } from './Ability';
import { placeInLane, stripAt } from './laneCover';
import { distanceToSegment } from '../game/tethers/tether';
import { CELL_SIZE } from '../terrain/TerrainGrid';

export interface Point {
    x: number;
    y: number;
}

/** An axis-aligned world-px rectangle (e.g. an arena's live floor), used to trim drawings. */
export interface WorldRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export type StrikeShape =
    | { kind: 'circle'; x: number; y: number; r: number }
    /** Everything between two distances from a point. */
    | { kind: 'ring'; x: number; y: number; r0: number; r1: number }
    /** A straight strip with flat ends. `reaches`: how far each part across it comes, where there is cover (`laneCover.ts`). */
    | { kind: 'lane'; x0: number; y0: number; x1: number; y1: number; width: number; reaches?: readonly number[] }
    /** A slice of a ring: between two distances and two angles (radians, `from` < `to`). `r0: 0` is a full wedge. */
    | { kind: 'sector'; x: number; y: number; r0: number; r1: number; from: number; to: number }
    /** Any set of map tiles, as runs along a row: `len` cells from (`col`, `row`). Made by `tilePatterns.ts`. */
    | { kind: 'tiles'; runs: readonly TileRun[] };

/** `len` tiles side by side, the first at (`col`, `row`). */
export interface TileRun {
    col: number;
    row: number;
    len: number;
}

/** A run as a rectangle in world px. */
function runRect({ col, row, len }: TileRun): WorldRect {
    return { x: col * CELL_SIZE, y: row * CELL_SIZE, w: len * CELL_SIZE, h: CELL_SIZE };
}

const TAU = Math.PI * 2;

/** `angle` measured forward from `from`, in [0, 2π). */
function angleFrom(from: number, angle: number): number {
    return (((angle - from) % TAU) + TAU) % TAU;
}

/** Is a body of radius `pad` at (x, y) touching the shape? `pad` 0 asks about the point itself. */
export function isInStrikeShape(shape: StrikeShape, x: number, y: number, pad = 0): boolean {
    switch (shape.kind) {
        case 'circle':
            return Math.hypot(x - shape.x, y - shape.y) <= shape.r + pad;
        case 'ring': {
            const d = Math.hypot(x - shape.x, y - shape.y);
            return d >= shape.r0 - pad && d <= shape.r1 + pad;
        }
        case 'lane': {
            const { along, aside, length } = placeInLane(shape, x, y);
            if (length < 1e-6) return Math.hypot(x - shape.x0, y - shape.y0) <= shape.width / 2 + pad;
            if (along < -pad || along > length + pad || Math.abs(aside) > shape.width / 2 + pad) return false;
            if (!shape.reaches) return true;
            // The middle of a body decides which part of the lane it stands in, so cover as wide as the body is enough.
            const reach = shape.reaches[stripAt(aside, shape.width, shape.reaches.length)]!;
            return reach > 0 && along <= reach + pad;
        }
        case 'sector': {
            const d = Math.hypot(x - shape.x, y - shape.y);
            if (d < shape.r0 - pad || d > shape.r1 + pad) return false;
            const spread = shape.to - shape.from;
            if (spread >= TAU) return true;
            if (angleFrom(shape.from, Math.atan2(y - shape.y, x - shape.x)) <= spread) return true;
            // Outside the slice: touching only when the body reaches one of its two straight edges.
            return [shape.from, shape.to].some((a) => {
                const cos = Math.cos(a);
                const sin = Math.sin(a);
                return distanceToSegment(
                    x, y,
                    shape.x + cos * shape.r0, shape.y + sin * shape.r0,
                    shape.x + cos * shape.r1, shape.y + sin * shape.r1,
                ) <= pad;
            });
        }
        case 'tiles':
            return shape.runs.some((run) => {
                const r = runRect(run);
                return Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)) <= pad;
            });
    }
}

/** Does any of the shapes touch the unit? `bodyShare` is how much of its radius counts (1 = its whole body). */
export function strikeShapesTouch(
    shapes: readonly StrikeShape[],
    unit: { x: number; y: number; radius: number },
    bodyShare = 1,
): boolean {
    return shapes.some((s) => isInStrikeShape(s, unit.x, unit.y, unit.radius * bodyShare));
}

/** The middle of a shape: where its impact effect goes. */
export function strikeShapeCentre(shape: StrikeShape): Point {
    if (shape.kind === 'lane') return { x: (shape.x0 + shape.x1) / 2, y: (shape.y0 + shape.y1) / 2 };
    if (shape.kind === 'tiles') {
        const cells = shape.runs.reduce((n, r) => n + r.len, 0) || 1;
        return {
            x: (shape.runs.reduce((sum, r) => sum + (r.col + r.len / 2) * r.len, 0) / cells) * CELL_SIZE,
            y: (shape.runs.reduce((sum, r) => sum + (r.row + 0.5) * r.len, 0) / cells) * CELL_SIZE,
        };
    }
    if (shape.kind === 'sector') {
        const a = (shape.from + shape.to) / 2;
        const r = (shape.r0 + shape.r1) / 2;
        return { x: shape.x + Math.cos(a) * r, y: shape.y + Math.sin(a) * r };
    }
    return { x: shape.x, y: shape.y };
}

function arc(cx: number, cy: number, r: number, from: number, to: number): Point[] {
    const steps = Math.max(2, Math.ceil((Math.abs(to - from) * Math.max(r, 24)) / 14));
    return Array.from({ length: steps + 1 }, (_, i) => {
        const a = from + ((to - from) * i) / steps;
        return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    });
}

/**
 * The shape as one polygon (a ring is cut open along a seam). Tiles can be several pieces with holes, so they have
 * none here: use `strikeShapeOutlines`, which answers for every kind.
 */
export function strikeShapeOutline(shape: StrikeShape): Point[] {
    switch (shape.kind) {
        case 'circle':
            return arc(shape.x, shape.y, shape.r, 0, TAU);
        case 'ring':
            return [...arc(shape.x, shape.y, shape.r1, 0, TAU), ...arc(shape.x, shape.y, shape.r0, TAU, 0)];
        case 'lane': {
            const len = Math.hypot(shape.x1 - shape.x0, shape.y1 - shape.y0) || 1;
            const nx = (-(shape.y1 - shape.y0) / len) * (shape.width / 2);
            const ny = ((shape.x1 - shape.x0) / len) * (shape.width / 2);
            if (shape.reaches) return steppedLane(shape, shape.reaches, len, { x: nx, y: ny });
            return [
                { x: shape.x0 + nx, y: shape.y0 + ny },
                { x: shape.x1 + nx, y: shape.y1 + ny },
                { x: shape.x1 - nx, y: shape.y1 - ny },
                { x: shape.x0 - nx, y: shape.y0 - ny },
            ];
        }
        case 'sector':
            return [
                ...arc(shape.x, shape.y, shape.r1, shape.from, shape.to),
                ...(shape.r0 > 0 ? arc(shape.x, shape.y, shape.r0, shape.to, shape.from) : [{ x: shape.x, y: shape.y }]),
            ];
        case 'tiles':
            return [];
    }
}

/** A lane whose parts end at different places. `half`: from its middle to its edge. */
function steppedLane(
    { x0, y0, x1, y1 }: Extract<StrikeShape, { kind: 'lane' }>,
    reaches: readonly number[],
    length: number,
    half: Point,
): Point[] {
    const put = (along: number, aside: number): Point => ({
        x: x0 + ((x1 - x0) * along) / length + half.x * aside,
        y: y0 + ((y1 - y0) * along) / length + half.y * aside,
    });
    return [
        put(0, -1),
        ...reaches.flatMap((reach, i) => {
            const end = Math.max(0, Math.min(length, reach));
            return [put(end, (2 * i) / reaches.length - 1), put(end, (2 * (i + 1)) / reaches.length - 1)];
        }),
        put(0, 1),
    ];
}

/** Every edge of the shape as closed loops: one for most kinds, for tiles one round each piece and each hole. */
export function strikeShapeOutlines(shape: StrikeShape): Point[][] {
    return shape.kind === 'tiles' ? tileGeometry(shape).loops : [strikeShapeOutline(shape)];
}

type TilesShape = Extract<StrikeShape, { kind: 'tiles' }>;

interface TileGeometry {
    /** The area as few rectangles that do not overlap (world px). */
    rects: WorldRect[];
    /** Its edges, corners only (world px). */
    loops: Point[][];
    centre: Point;
    /** Half the side of the square round `centre` that holds the whole area. */
    reach: number;
}

/** Worked out once per shape: a warning is redrawn every frame, and shapes are never changed after they are made. */
const tileCache = new WeakMap<TilesShape, TileGeometry>();

function tileGeometry(shape: TilesShape): TileGeometry {
    let geometry = tileCache.get(shape);
    if (geometry) return geometry;
    const rects = mergeRuns(shape.runs);
    const centre = strikeShapeCentre(shape);
    const reach = rects.reduce(
        (most, r) => Math.max(most, centre.x - r.x, r.x + r.w - centre.x, centre.y - r.y, r.y + r.h - centre.y),
        0,
    );
    geometry = { rects, loops: tileLoops(shape.runs), centre, reach };
    tileCache.set(shape, geometry);
    return geometry;
}

/** Runs of the same width on rows that follow each other become one rectangle. */
function mergeRuns(runs: readonly TileRun[]): WorldRect[] {
    const rects: WorldRect[] = [];
    /** The rectangle last started for a column and width. */
    const open = new Map<string, WorldRect>();
    for (const run of [...runs].sort((a, b) => a.row - b.row)) {
        const rect = runRect(run);
        const key = `${run.col},${run.len}`;
        const above = open.get(key);
        if (above && above.y + above.h === rect.y) above.h += rect.h;
        else {
            open.set(key, rect);
            rects.push(rect);
        }
    }
    return rects;
}

/** East, south, west, north: the next one along is a right turn on the screen. */
const HEADINGS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

/** One side of a cell with nothing beyond it, walked with the cell on the right. In cells. */
interface TileEdge {
    col: number;
    row: number;
    heading: number;
    used: boolean;
}

/** Join the outside sides of the cells into loops. */
function tileLoops(runs: readonly TileRun[]): Point[][] {
    const cells = new Set<string>();
    for (const { col, row, len } of runs) for (let i = 0; i < len; i++) cells.add(`${col + i},${row}`);
    const edges: TileEdge[] = [];
    const from = new Map<string, TileEdge[]>();
    const add = (col: number, row: number, heading: number) => {
        const edge = { col, row, heading, used: false };
        edges.push(edge);
        const key = `${col},${row}`;
        const there = from.get(key);
        if (there) there.push(edge);
        else from.set(key, [edge]);
    };
    for (const cell of cells) {
        const [col, row] = cell.split(',').map(Number) as [number, number];
        if (!cells.has(`${col},${row - 1}`)) add(col, row, 0);
        if (!cells.has(`${col + 1},${row}`)) add(col + 1, row, 1);
        if (!cells.has(`${col},${row + 1}`)) add(col + 1, row + 1, 2);
        if (!cells.has(`${col - 1},${row}`)) add(col, row + 1, 3);
    }

    const loops: Point[][] = [];
    for (const start of edges) {
        if (start.used) continue;
        const loop: TileEdge[] = [];
        let edge: TileEdge | undefined = start;
        while (edge && !edge.used) {
            edge.used = true;
            loop.push(edge);
            const [dx, dy] = HEADINGS[edge.heading]!;
            const next: TileEdge[] = from.get(`${edge.col + dx},${edge.row + dy}`) ?? [];
            // Right turn first, so that two cells touching at a corner stay two loops.
            const heading: number = edge.heading;
            edge = [1, 0, 3]
                .map((turn) => next.find((e) => e.heading === (heading + turn) % 4))
                .find((e) => e && (!e.used || e === start));
        }
        loops.push(
            loop
                .filter((e, i) => e.heading !== loop[(i + loop.length - 1) % loop.length]!.heading)
                .map((e) => ({ x: e.col * CELL_SIZE, y: e.row * CELL_SIZE })),
        );
    }
    return loops;
}

/** The part two rectangles share, or null. */
function overlap(a: WorldRect, b: WorldRect): WorldRect | null {
    const x = Math.max(a.x, b.x);
    const y = Math.max(a.y, b.y);
    const w = Math.min(a.x + a.w, b.x + b.w) - x;
    const h = Math.min(a.y + a.h, b.y + b.h) - y;
    return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/**
 * The part of the shape already filled in at `progress` (0-1): it grows outwards, or along a lane. Tiles fill in a
 * square that grows from their middle; here by whole cells, drawn with a smooth edge.
 */
export function strikeShapeAt(shape: StrikeShape, progress: number): StrikeShape {
    const k = Math.max(0, Math.min(1, progress));
    switch (shape.kind) {
        case 'circle':
            return { ...shape, r: shape.r * k };
        case 'lane':
            return { ...shape, x1: shape.x0 + (shape.x1 - shape.x0) * k, y1: shape.y0 + (shape.y1 - shape.y0) * k };
        case 'tiles':
            return k >= 1 ? shape : tilesWithin(shape, k);
        default:
            return { ...shape, r1: shape.r0 + (shape.r1 - shape.r0) * k };
    }
}

/** The cells whose middle is in the square that has grown `k` of the way out from the middle of the tiles. */
function tilesWithin(shape: TilesShape, k: number): StrikeShape {
    const { centre, reach } = tileGeometry(shape);
    const half = reach * k;
    const runs: TileRun[] = [];
    for (const { col, row, len } of shape.runs) {
        if (Math.abs((row + 0.5) * CELL_SIZE - centre.y) > half) continue;
        const first = Math.max(col, Math.ceil((centre.x - half) / CELL_SIZE - 0.5));
        const last = Math.min(col + len - 1, Math.floor((centre.x + half) / CELL_SIZE - 0.5));
        if (last >= first) runs.push({ col: first, row, len: last - first + 1 });
    }
    return { kind: 'tiles', runs };
}

/** A polygon trimmed to a rectangle (Sutherland-Hodgman). */
export function clipToRect(points: readonly Point[], rect: WorldRect): Point[] {
    const edges: { inside: (p: Point) => boolean; cut: (a: Point, b: Point) => Point }[] = [
        { inside: (p) => p.x >= rect.x, cut: (a, b) => atX(a, b, rect.x) },
        { inside: (p) => p.x <= rect.x + rect.w, cut: (a, b) => atX(a, b, rect.x + rect.w) },
        { inside: (p) => p.y >= rect.y, cut: (a, b) => atY(a, b, rect.y) },
        { inside: (p) => p.y <= rect.y + rect.h, cut: (a, b) => atY(a, b, rect.y + rect.h) },
    ];
    let out = [...points];
    for (const { inside, cut } of edges) {
        const from = out;
        out = [];
        for (let i = 0; i < from.length; i++) {
            const a = from[(i + from.length - 1) % from.length]!;
            const b = from[i]!;
            if (inside(b)) {
                if (!inside(a)) out.push(cut(a, b));
                out.push(b);
            } else if (inside(a)) out.push(cut(a, b));
        }
    }
    return out;
}

/** How far along a ray it enters and leaves a rectangle (px), or null when it misses. (dx, dy) is a unit vector. */
export function rayThroughRect(rect: WorldRect, from: Point, dx: number, dy: number): { enter: number; exit: number } | null {
    let enter = 0;
    let exit = Infinity;
    for (const [at, step, min, max] of [
        [from.x, dx, rect.x, rect.x + rect.w],
        [from.y, dy, rect.y, rect.y + rect.h],
    ] as const) {
        if (Math.abs(step) < 1e-9) {
            if (at < min || at > max) return null;
            continue;
        }
        const a = (min - at) / step;
        const b = (max - at) / step;
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
    }
    return exit > enter ? { enter, exit } : null;
}

function atX(a: Point, b: Point, x: number): Point {
    return { x, y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) };
}

function atY(a: Point, b: Point, y: number): Point {
    return { x: a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y), y };
}

function tracePolygon(gr: IAbilityPreviewGraphics, points: readonly Point[]): boolean {
    if (points.length < 3) return false;
    gr.moveTo(points[0]!.x, points[0]!.y);
    for (let i = 1; i < points.length; i++) gr.lineTo(points[i]!.x, points[i]!.y);
    gr.lineTo(points[0]!.x, points[0]!.y);
    return true;
}

export interface StrikeShapeDrawOptions {
    /** 0-1 through the warning: how much of each shape is filled in. */
    progress: number;
    color: number;
    /** Trim the drawing to this rectangle (an arena's live floor). */
    clip?: WorldRect;
    /** Scales every opacity (a light attack is drawn fainter than a big one). Default 1. */
    alpha?: number;
}

/** Draw the shapes as a warning: the whole area faintly, the filled part stronger, and an edge that firms up. */
export function drawStrikeShapes(gr: IAbilityPreviewGraphics, shapes: readonly StrikeShape[], options: StrikeShapeDrawOptions): void {
    const { progress, color, clip, alpha = 1 } = options;
    const trim = (points: Point[]) => (clip ? clipToRect(points, clip) : points);
    for (const shape of shapes) {
        if (shape.kind === 'tiles') {
            drawTiles(gr, shape, options);
            continue;
        }
        const outline = trim(strikeShapeOutline(shape));
        if (tracePolygon(gr, outline)) gr.fill({ color, alpha: 0.13 * alpha });
        if (progress > 0 && tracePolygon(gr, trim(strikeShapeOutline(strikeShapeAt(shape, progress))))) {
            gr.fill({ color, alpha: (0.16 + 0.14 * progress) * alpha });
        }
        if (tracePolygon(gr, outline)) gr.stroke({ color, width: 2, alpha: (0.45 + 0.5 * progress) * alpha });
    }
}

/**
 * Tiles as a warning, with the same opacities as any shape: filled as merged rectangles (no grid shows) and edged
 * only round the outside. One fill per layer and one stroke, however many cells.
 */
function drawTiles(gr: IAbilityPreviewGraphics, shape: TilesShape, options: StrikeShapeDrawOptions): void {
    const { progress, color, clip, alpha = 1 } = options;
    const { rects, loops, centre, reach } = tileGeometry(shape);
    const fill = (within: WorldRect | undefined, opacity: number) => {
        let traced = false;
        for (const rect of rects) {
            const part = within ? overlap(rect, within) : rect;
            if (!part) continue;
            const { x, y, w, h } = part;
            traced = tracePolygon(gr, [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]) || traced;
        }
        if (traced) gr.fill({ color, alpha: opacity * alpha });
    };
    fill(clip, 0.13);
    if (progress > 0) {
        const half = reach * Math.min(1, progress);
        const grown = { x: centre.x - half, y: centre.y - half, w: half * 2, h: half * 2 };
        const within = clip ? overlap(grown, clip) : grown;
        if (within) fill(within, 0.16 + 0.14 * progress);
    }
    let traced = false;
    for (const loop of loops) traced = tracePolygon(gr, clip ? clipToRect(loop, clip) : loop) || traced;
    if (traced) gr.stroke({ color, width: 2, alpha: (0.45 + 0.5 * progress) * alpha });
}
