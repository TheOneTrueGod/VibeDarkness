/**
 * Visual effects of the Jailor fight: chains, iron and stone. All render-only.
 *
 * Every def draws into one `Graphics` around the effect's `x`/`y`, from the effect's progress alone, so any
 * `duration` works. Scatter is seeded from `effectData.seed`, or from the effect id (no Math.random).
 */

import { Graphics, type Container } from 'pixi.js';
import { clipToRect, strikeShapeOutline, type Point, type StrikeShape, type WorldRect } from '../../abilities/strikeShapes';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { Effect } from '../effects/Effect';
import type { IEffectDef } from './types';

/** A shackle snaps shut: links fly in and close round a ring on the floor. `effectRadius` = the ring. */
export const SHACKLE_SNAP_EFFECT_TYPE = 'ShackleSnap';
/** A chain gives way at (x, y): broken links scatter and drop. */
export const CHAIN_BREAK_EFFECT_TYPE = 'ChainBreak';
/** Iron comes down on a strike shape: the area flashes, flagstones crack, sparks jump. `effectData` is `IronStrikeEffectData`. */
export const IRON_STRIKE_EFFECT_TYPE = 'IronStrike';
/** The bell: rings of pale light roll out over the floor. `effectRadius` = how far. */
export const BELL_TOLL_EFFECT_TYPE = 'BellToll';
/** The key ring comes round: a fan of keys sweeps a full circle. `effectRadius` = its reach. */
export const KEY_SWING_EFFECT_TYPE = 'KeySwing';
/** Something heavy trips over a chain: dust, sparks and a skid. `effectData.angle` = the way it was going. */
export const TRIP_EFFECT_TYPE = 'Trip';
/** A post comes up out of the floor in a ring of broken stone. */
export const POST_RISE_EFFECT_TYPE = 'PostRise';
/** Small jaws snapping shut, never wider than `effectRadius` * 2. `effectData.angle` = the way it bites. */
export const RAT_BITE_EFFECT_TYPE = 'RatBite';

/** `effectData` of an `IronStrike`: world-space shapes, trimmed to `clip` when given. */
export interface IronStrikeEffectData {
    shapes: readonly StrikeShape[];
    color: number;
    /** Seeds the cracks and sparks. */
    seed: number;
    clip?: WorldRect;
}

const TAU = Math.PI * 2;

const IRON_GLOW = 0xffb44d;
const IRON = 0x9aa1ab;
const IRON_DARK = 0x3b3f46;
const HOT_WHITE = 0xfff3ea;
const SPARK = 0xffe08a;
const STONE = 0x8d8577;
const STONE_DARK = 0x4a443b;
const DUST = 0x9c8f7a;
const BELL_GOLD = 0xffe7a8;

/** Small deterministic hash -> [0, 1). */
function hash01(n: number): number {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
}

function seedOf(effect: Effect): number {
    const seed = effect.effectData.seed;
    if (typeof seed === 'number') return seed;
    let h = 0;
    for (let i = 0; i < effect.id.length; i++) h = (h * 31 + effect.id.charCodeAt(i)) % 9973;
    return h;
}

function angleOf(effect: Effect): number {
    const angle = effect.effectData.angle;
    return typeof angle === 'number' ? angle : 0;
}

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
/** Fast start, soft landing. */
const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 2;

function graphicsDef(draw: (g: Graphics, effect: Effect, progress: number) => void, drawUnderUnits?: boolean): IEffectDef {
    return {
        drawUnderUnits,
        createVisual: () => new Graphics(),
        updateVisual(visual: Container, effect: Effect): void {
            const g = visual as Graphics;
            g.clear();
            draw(g, effect, effect.progress);
        },
    };
}

/** One iron link: a small flat hexagon outline, `angle` along its long axis. */
function drawLink(g: Graphics, x: number, y: number, angle: number, long: number, alpha: number): void {
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const half = long / 2;
    const side = long * 0.3;
    const at = (along: number, across: number) => [x + ux * along - uy * across, y + uy * along + ux * across];
    const points = [
        ...at(-half, 0), ...at(-half * 0.55, -side), ...at(half * 0.55, -side),
        ...at(half, 0), ...at(half * 0.55, side), ...at(-half * 0.55, side),
    ];
    g.poly(points, true);
    g.stroke({ color: IRON_DARK, width: 3.5, alpha });
    g.poly(points, true);
    g.stroke({ color: IRON, width: 1.8, alpha });
}

/** A short bright streak from `from` to `to` px out along `angle`. */
function drawSpark(g: Graphics, x: number, y: number, angle: number, from: number, to: number, alpha: number): void {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    g.moveTo(x + c * from, y + s * from);
    g.lineTo(x + c * to, y + s * to);
    g.stroke({ color: SPARK, width: 2, alpha });
}

// --- Shackle and chain -------------------------------------------------------

/** Share of the snap the links spend flying in. */
const SNAP_AT = 0.45;

const shackleSnapDef = graphicsDef((g, effect, p) => {
    const radius = effect.effectRadius ?? 26;
    const seed = seedOf(effect);
    const fly = clamp01(p / SNAP_AT);
    const after = clamp01((p - SNAP_AT) / (1 - SNAP_AT));
    const fade = 1 - after * after;

    const out = radius * (1.6 - 1.45 * fly * fly);
    for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + hash01(seed + i) * 0.4;
        drawLink(g, Math.cos(a) * out, Math.sin(a) * out, a + (1 - fly) * 1.5, 11, fade);
    }

    g.circle(0, 0, radius * (1.5 - 0.9 * fly * fly));
    g.stroke({ color: IRON_GLOW, width: 2 + 3 * fly * (1 - after), alpha: (0.35 + 0.65 * fly) * fade });

    if (p < SNAP_AT) return;
    if (after < 0.4) {
        g.circle(0, 0, radius * 0.5);
        g.fill({ color: HOT_WHITE, alpha: 0.7 * (1 - after / 0.4) });
    }
    const base = hash01(seed + 9) * TAU;
    for (const a of [base, base + Math.PI + 0.5]) {
        const reach = radius * (0.6 + easeOut(after) * 1.1);
        drawSpark(g, 0, 0, a, reach, reach + 9 * (1 - after), 1 - after);
    }
});

const chainBreakDef = graphicsDef((g, effect, p) => {
    const radius = effect.effectRadius ?? 34;
    const seed = seedOf(effect);
    if (p < 0.2) {
        g.circle(0, 0, 6 + 60 * p);
        g.fill({ color: HOT_WHITE, alpha: 0.8 * (1 - p / 0.2) });
    }
    const alpha = p < 0.55 ? 1 : 1 - (p - 0.55) / 0.45;
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + hash01(seed + i) * 0.7;
        const reach = radius * (0.5 + hash01(seed + i * 5.3) * 0.6) * easeOut(p * 1.4);
        const hop = Math.sin(clamp01(p * 1.7) * Math.PI) * 14 * (0.4 + hash01(seed + i * 2.9));
        const spin = a + p * (hash01(seed + i * 8.1) - 0.5) * 18;
        drawLink(g, Math.cos(a) * reach, Math.sin(a) * reach - hop, spin, 9, alpha);
    }
});

// --- Iron on the floor -------------------------------------------------------

/** A spot in a shape from two numbers in [0, 1): `a` picks the way round (or along), `b` how far out (or across). */
function spotIn(shape: Exclude<StrikeShape, { kind: 'tiles' }>, a: number, b: number): Point {
    if (shape.kind === 'lane') {
        const dx = shape.x1 - shape.x0;
        const dy = shape.y1 - shape.y0;
        const len = Math.hypot(dx, dy) || 1;
        const across = (b - 0.5) * shape.width;
        return { x: shape.x0 + dx * a - (dy / len) * across, y: shape.y0 + dy * a + (dx / len) * across };
    }
    const r0 = shape.kind === 'circle' ? 0 : shape.r0;
    const r1 = shape.kind === 'circle' ? shape.r : shape.r1;
    const from = shape.kind === 'sector' ? shape.from : 0;
    const to = shape.kind === 'sector' ? shape.to : TAU;
    const angle = from + (to - from) * a;
    const r = r0 + (r1 - r0) * b;
    return { x: shape.x + Math.cos(angle) * r, y: shape.y + Math.sin(angle) * r };
}

/**
 * The cracks of one shape as polylines, all inside it: out from the middle of a circle, along a lane both ways from
 * its middle, and wandering through the band of a ring or a slice.
 */
function cracksOf(shape: StrikeShape, seed: number): Point[][] {
    const jitter = (n: number) => hash01(seed + n) - 0.5;
    const steps = 5;
    const line = (at: (t: number, s: number) => Point) => Array.from({ length: steps + 1 }, (_, s) => at(s / steps, s));
    switch (shape.kind) {
        case 'circle':
            return Array.from({ length: 7 }, (_, i) => {
                const base = (i / 7 + jitter(i) * 0.08) * TAU;
                const reach = 0.7 + hash01(seed + i * 3.1) * 0.28;
                return line((t, s) => spotIn(shape, (base + jitter(i * 7.3 + s) * 0.5 * t) / TAU, reach * t));
            });
        case 'lane':
            return Array.from({ length: 4 }, (_, i) => {
                const end = i % 2;
                const lane = i < 2 ? 0.38 : 0.66;
                return line((t, s) => spotIn(shape, 0.5 + (end - 0.5) * t, clamp01(lane + jitter(i * 11.3 + s) * 0.35)));
            });
        case 'tiles':
            // Iron never lands on single tiles.
            return [];
        default: {
            const spread = shape.kind === 'sector' ? shape.to - shape.from : TAU;
            const length = spread * ((shape.r0 + shape.r1) / 2);
            const count = Math.max(3, Math.min(12, Math.round(length / 70)));
            return Array.from({ length: count }, (_, i) => {
                const start = (i + 0.5) / count;
                const depth = 0.2 + hash01(seed + i * 3.7) * 0.6;
                // Alternately round the band and across it.
                const round = i % 3 !== 2;
                const way = jitter(i * 5.1) < 0 ? -1 : 1;
                return line((t, s) => {
                    const wobble = jitter(i * 13.1 + s) * 0.3;
                    const a = round ? start + (way * t * 0.8) / count : start + wobble / count;
                    const b = round ? depth + wobble : depth + way * t * 0.6;
                    return spotIn(shape, clamp01(a), clamp01(b));
                });
            });
        }
    }
}

/** The closed edges of a shape, trimmed. A ring is two circles, so no seam shows. */
function edgesOf(shape: StrikeShape, trim: (points: Point[]) => Point[]): Point[][] {
    if (shape.kind !== 'ring') return [trim(strikeShapeOutline(shape))];
    return [shape.r0, shape.r1]
        .filter((r) => r > 0)
        .map((r) => trim(strikeShapeOutline({ kind: 'circle', x: shape.x, y: shape.y, r })));
}

const ironStrikeDef = graphicsDef((g, effect, p) => {
    const data = effect.effectData as Partial<IronStrikeEffectData>;
    const { shapes, clip, color = 0xff4d3d } = data;
    if (!shapes) return;
    const seed = seedOf(effect);
    // Shapes are in world space; the visual sits at the effect.
    const flat = (points: Point[]) => points.flatMap((q) => [q.x - effect.x, q.y - effect.y]);
    const trim = (points: Point[]) => (clip ? clipToRect(points, clip) : points);
    const shows = (q: Point) => !clip || (q.x >= clip.x && q.x <= clip.x + clip.w && q.y >= clip.y && q.y <= clip.y + clip.h);

    const flash = clamp01(p / 0.45);
    const crackAlpha = p < 0.6 ? 0.9 : 0.9 * (1 - (p - 0.6) / 0.4);
    const grow = clamp01(p / 0.18);

    shapes.forEach((shape, index) => {
        const outline = trim(strikeShapeOutline(shape));
        if (outline.length < 3) return;
        // One white-red flash: white at the blow, cooling to the strike's colour as it goes.
        if (flash < 1) {
            g.poly(flat(outline), true);
            g.fill({ color: flash < 0.2 ? HOT_WHITE : color, alpha: 0.7 * (1 - flash) });
            for (const edge of edgesOf(shape, trim)) {
                if (edge.length < 3) continue;
                g.poly(flat(edge), true);
                g.stroke({ color: flash < 0.2 ? HOT_WHITE : color, width: 1 + 3 * (1 - flash), alpha: 1 - flash });
            }
        }

        const own = seed + index * 101;
        for (const crack of cracksOf(shape, own)) {
            // Stroked twice: a dark gap with a thin hot line in it.
            for (const [tone, width, alpha] of [[0x000000, 3.5, 0.55], [color, 1.2, 0.9]] as const) {
                let drawn = false;
                for (let s = 1; s <= Math.ceil(grow * (crack.length - 1)); s++) {
                    const a = crack[s - 1]!;
                    const b = crack[s]!;
                    if (!shows(a) || !shows(b)) continue;
                    g.moveTo(a.x - effect.x, a.y - effect.y);
                    g.lineTo(b.x - effect.x, b.y - effect.y);
                    drawn = true;
                }
                if (drawn) g.stroke({ color: tone, width, alpha: alpha * crackAlpha });
            }
        }

        if (shape.kind === 'tiles') return;
        // Flagstone chips hop up and settle; a few sparks jump and die early.
        for (let i = 0; i < 9; i++) {
            const spot = spotIn(shape, hash01(own + i * 17.7), 0.1 + hash01(own + i * 23.9) * 0.8);
            if (!shows(spot)) continue;
            const x = spot.x - effect.x;
            const y = spot.y - effect.y;
            if (i % 3 === 0) {
                if (p < 0.4) drawSpark(g, x, y - p * 30, -Math.PI / 2 + (hash01(own + i) - 0.5) * 2.4, p * 25, p * 25 + 7, 1 - p / 0.4);
                continue;
            }
            const hop = Math.sin(clamp01(p * 2) * Math.PI) * (8 + hash01(own + i * 4.1) * 12);
            const size = 3 + hash01(own + i * 6.7) * 3;
            g.rect(x - size / 2, y - hop - size / 2, size, size);
            g.fill({ color: i % 2 === 0 ? STONE : STONE_DARK, alpha: 0.9 * (1 - p * p) });
        }
    });
}, true);

// --- The bell ----------------------------------------------------------------

/** A bell seen from the front, hung at (0, y) and swung by `swing` radians. */
function drawBell(g: Graphics, y: number, swing: number, alpha: number): void {
    const c = Math.cos(swing);
    const s = Math.sin(swing);
    const at = (px: number, py: number): [number, number] => [px * c - py * s, y + px * s + py * c];
    g.moveTo(...at(-22, 40));
    g.bezierCurveTo(...at(-13, 34), ...at(-18, 4), ...at(0, 4));
    g.bezierCurveTo(...at(18, 4), ...at(13, 34), ...at(22, 40));
    g.closePath();
    g.stroke({ color: BELL_GOLD, width: 3, alpha });
    g.circle(...at(0, 46), 4);
    g.fill({ color: BELL_GOLD, alpha });
    g.circle(...at(0, 0), 3);
    g.stroke({ color: BELL_GOLD, width: 2, alpha });
}

const bellTollDef = graphicsDef((g, effect, p) => {
    const radius = effect.effectRadius ?? 320;
    for (let i = 0; i < 3; i++) {
        const t = clamp01((p - i * 0.14) / 0.72);
        if (t <= 0 || t >= 1) continue;
        const r = radius * easeOut(t);
        // The ripple trailing each ring.
        g.circle(0, 0, r * 0.9);
        g.stroke({ color: BELL_GOLD, width: radius * 0.05, alpha: 0.1 * (1 - t) });
        g.circle(0, 0, r);
        g.stroke({ color: BELL_GOLD, width: 2 + 5 * (1 - t), alpha: 0.8 * (1 - t) });
    }
    const alpha = p < 0.65 ? 0.9 : 0.9 * (1 - (p - 0.65) / 0.35);
    drawBell(g, -22, Math.sin(p * TAU) * 0.6, alpha);
}, true);

// --- Keys, trip, post --------------------------------------------------------

/** A key pointing outwards: a bow, a shank and two teeth, its tip `reach` px out along `angle`. */
function drawKey(g: Graphics, angle: number, reach: number, alpha: number): void {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const at = (along: number, across: number): [number, number] => [c * along - s * across, s * along + c * across];
    for (const [color, width] of [[IRON_DARK, 5], [IRON_GLOW, 2.5]] as const) {
        g.circle(...at(reach - 20, 0), 4.5);
        g.moveTo(...at(reach - 15, 0));
        g.lineTo(...at(reach, 0));
        g.moveTo(...at(reach, 0));
        g.lineTo(...at(reach, 6));
        g.moveTo(...at(reach - 5, 0));
        g.lineTo(...at(reach - 5, 5));
        g.stroke({ color, width, alpha });
    }
}

const keySwingDef = graphicsDef((g, effect, p) => {
    const radius = effect.effectRadius ?? 100;
    const fan = 1.2;
    const head = angleOf(effect) + p * TAU;
    const alpha = p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;

    const tail = Math.min(p * TAU + fan, TAU * 0.6);
    const bands = 8;
    for (let i = 0; i < bands; i++) {
        const from = head - (tail * (i + 1)) / bands;
        const to = head - (tail * i) / bands;
        const r = radius - 9;
        g.moveTo(Math.cos(from) * r, Math.sin(from) * r);
        g.arc(0, 0, r, from, to);
        g.stroke({ color: HOT_WHITE, width: 14, alpha: 0.3 * (1 - i / bands) * alpha });
    }
    for (let i = 0; i < 5; i++) drawKey(g, head - (i / 4) * fan, radius - 2, alpha * (1 - i * 0.1));
});

const tripDef = graphicsDef((g, effect, p) => {
    const radius = effect.effectRadius ?? 70;
    const seed = seedOf(effect);
    const angle = angleOf(effect);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const at = (along: number, across: number): [number, number] => [c * along - s * across, s * along + c * across];
    const fade = 1 - clamp01((p - 0.5) / 0.5);

    // Skid marks: from where his feet went, onwards the way he was going.
    const slide = easeOut(p * 3);
    for (const across of [-11, 9]) {
        g.moveTo(...at(-radius * 0.7, across));
        g.lineTo(...at(-radius * 0.7 + radius * 1.5 * slide, across * 1.2));
        g.stroke({ color: 0x000000, width: 7, alpha: 0.4 * fade });
    }

    for (let i = 0; i < 16; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const along = radius * (hash01(seed + i) - 0.4);
        const across = side * (12 + radius * 0.6 * hash01(seed + i * 3.3) * easeOut(p * 1.3));
        g.circle(...at(along + radius * 0.25 * p, across), 3 + 6 * p * hash01(seed + i * 7.1));
        g.fill({ color: DUST, alpha: 0.55 * (1 - p) });
    }

    if (p >= 0.45) return;
    const t = p / 0.45;
    g.circle(0, 0, 5 + 14 * t);
    g.fill({ color: HOT_WHITE, alpha: 0.75 * (1 - t) });
    for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + hash01(seed + i * 9.7) * 0.6;
        const reach = radius * (0.2 + 0.7 * easeOut(t) * (0.5 + hash01(seed + i * 4.9)));
        drawSpark(g, 0, 0, a, reach, reach + 11 * (1 - t), 1 - t);
    }
});

const postRiseDef = graphicsDef((g, effect, p) => {
    const radius = effect.effectRadius ?? CELL_SIZE;
    const seed = seedOf(effect);

    // The post's shadow fills its tile as it comes up.
    const rise = easeOut(p * 2);
    const half = (CELL_SIZE / 2) * (0.4 + 0.6 * rise);
    g.rect(-half, -half, half * 2, half * 2);
    g.fill({ color: 0x000000, alpha: 0.55 * rise * (1 - clamp01((p - 0.75) / 0.25)) });

    const out = easeOut(p * 1.5);
    for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + hash01(seed + i) * 0.4;
        const dist = CELL_SIZE * 0.45 + (radius - CELL_SIZE * 0.45) * out * (0.6 + 0.4 * hash01(seed + i * 2.3));
        const x = Math.cos(a) * dist;
        const y = Math.sin(a) * dist;
        const hop = Math.sin(clamp01(p * 1.6) * Math.PI) * (10 + 14 * hash01(seed + i * 5.7));
        const size = 4 + 4 * hash01(seed + i * 8.9);
        g.circle(x, y, 4 + 7 * p);
        g.fill({ color: DUST, alpha: 0.4 * (1 - p) });
        g.rect(x - size / 2, y - hop - size / 2, size, size);
        g.fill({ color: i % 2 === 0 ? STONE : STONE_DARK, alpha: 1 - p * p });
    }
}, true);

// --- Rat bite ----------------------------------------------------------------

const ratBiteDef = graphicsDef((g, effect, p) => {
    const radius = effect.effectRadius ?? 10;
    const angle = angleOf(effect);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    // Every point is kept inside the circle of `radius`, and nothing is stroked, so the bite can never be wider.
    const poly = (points: [number, number][], color: number, alpha: number) => {
        g.poly(points.flatMap(([along, across]) => {
            const k = Math.min(1, radius / (Math.hypot(along, across) || 1));
            return [(c * along - s * across) * k, (s * along + c * across) * k];
        }), true);
        g.fill({ color, alpha });
    };

    const shut = clamp01(p / 0.4);
    const gap = radius * 0.62 * (1 - shut * shut);
    const alpha = p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35;
    const tooth = radius * 0.36;
    // Two rows running along the bite, one either side, closing on the middle.
    for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
            const along = (i - 1) * radius * 0.42 + (side * radius) / 12;
            const root = side * (gap + tooth);
            poly([[along - radius * 0.24, root], [along + radius * 0.24, root], [along, side * gap - side * 1]], 0x2a1418, alpha);
            poly([[along - radius * 0.15, root - side * 0.8], [along + radius * 0.15, root - side * 0.8], [along, side * gap]], HOT_WHITE, alpha);
        }
    }
    if (shut < 1) return;
    const nick = radius * 0.34;
    poly([[-nick, 0], [0, -nick * 0.35], [nick, 0], [0, nick * 0.35]], 0xd9372b, alpha);
});

export const JAILOR_EFFECT_DEFS: Record<string, IEffectDef> = {
    [SHACKLE_SNAP_EFFECT_TYPE]: shackleSnapDef,
    [CHAIN_BREAK_EFFECT_TYPE]: chainBreakDef,
    [IRON_STRIKE_EFFECT_TYPE]: ironStrikeDef,
    [BELL_TOLL_EFFECT_TYPE]: bellTollDef,
    [KEY_SWING_EFFECT_TYPE]: keySwingDef,
    [TRIP_EFFECT_TYPE]: tripDef,
    [POST_RISE_EFFECT_TYPE]: postRiseDef,
    [RAT_BITE_EFFECT_TYPE]: ratBiteDef,
};
