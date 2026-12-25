/**
 * Strike shapes: the areas a telegraphed strike can cover, as plain data. One module answers "who does it hit" and
 * "what does the warning look like", so what is drawn on the floor is always what lands.
 *
 * `ShapeStrikeBehaviour` (`CastBehaviours/`) plans a list of these, draws them through the windup and hits everyone
 * inside any of them once. Shapes are JSON-safe: they live on the cast payload and in director states.
 */

import type { IAbilityPreviewGraphics } from './Ability';
import { distanceToSegment } from '../game/tethers/tether';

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
    /** A straight strip with flat ends. */
    | { kind: 'lane'; x0: number; y0: number; x1: number; y1: number; width: number }
    /** A slice of a ring: between two distances and two angles (radians, `from` < `to`). `r0: 0` is a full wedge. */
    | { kind: 'sector'; x: number; y: number; r0: number; r1: number; from: number; to: number };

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
            const dx = shape.x1 - shape.x0;
            const dy = shape.y1 - shape.y0;
            const len = Math.hypot(dx, dy);
            if (len < 1e-6) return Math.hypot(x - shape.x0, y - shape.y0) <= shape.width / 2 + pad;
            const along = ((x - shape.x0) * dx + (y - shape.y0) * dy) / len;
            const across = Math.abs((x - shape.x0) * dy - (y - shape.y0) * dx) / len;
            return along >= -pad && along <= len + pad && across <= shape.width / 2 + pad;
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

/** The shape as one polygon (a ring is cut open along a seam). */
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
    }
}

/** The part of the shape already filled in at `progress` (0-1): it grows outwards, or along a lane. */
export function strikeShapeAt(shape: StrikeShape, progress: number): StrikeShape {
    const k = Math.max(0, Math.min(1, progress));
    switch (shape.kind) {
        case 'circle':
            return { ...shape, r: shape.r * k };
        case 'lane':
            return { ...shape, x1: shape.x0 + (shape.x1 - shape.x0) * k, y1: shape.y0 + (shape.y1 - shape.y0) * k };
        default:
            return { ...shape, r1: shape.r0 + (shape.r1 - shape.r0) * k };
    }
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
        const outline = trim(strikeShapeOutline(shape));
        if (tracePolygon(gr, outline)) gr.fill({ color, alpha: 0.13 * alpha });
        if (progress > 0 && tracePolygon(gr, trim(strikeShapeOutline(strikeShapeAt(shape, progress))))) {
            gr.fill({ color, alpha: (0.16 + 0.14 * progress) * alpha });
        }
        if (tracePolygon(gr, outline)) gr.stroke({ color, width: 2, alpha: (0.45 + 0.5 * progress) * alpha });
    }
}
