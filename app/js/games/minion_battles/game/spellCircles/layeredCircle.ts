/**
 * Layered spell circles (plan `docs/ideas/plans/0013_2026-11-26_light-spell-circle.md`): a circle built
 * from a stack of **layers** (a halo, a ring of darkness, motes), each a pure function from a frame to
 * shapes. Drawn **top-down**, as the battle camera sees it.
 *
 * This file is the one model of the look. It is pure: {@link circleFrame} turns the cast's phase and
 * time into a frame, and each layer turns a frame and a {@link CirclePalette} into {@link CircleShape}s in
 * circle space (centre at 0,0). The battle painter (`effect_defs/layeredSpellCircle.ts`, Pixi) and the
 * Ideas-page tiles (`Ideas/fxArt/circleShapesSvg.tsx`, SVG) both draw those shapes, so the art and the
 * game cannot drift apart.
 *
 * Layers stack in three buckets, across every layer in this order: `ground` (darkness, normal blending),
 * `glow` (light, added) and `over` (light on top, added). Every layer reads a continuous **intensity**
 * (0 = the faintest everyday cast, 1 = the strongest), blending its numbers between the two ends with
 * `f.L(a, b)`; nothing swaps at a threshold.
 *
 * Add a layer with {@link registerCircleLayer}; name a stack in {@link CIRCLE_LAYER_STACKS}. A style uses
 * them through `data.layers` (see the `light` style in `spellCircles.ts`).
 */
import { WORLD_DARKNESS_TONES } from '../../themes/abilityThemes';
import { windMotes, windPulse, windWall } from './windCircleLayers';

const TAU = Math.PI * 2;

/** The radius the layers' pixel sizes (stroke widths, mote sizes) are tuned for. Other radii scale them. */
export const CIRCLE_DESIGN_RADIUS = 62;

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

/** The colours a layered circle paints with. Light comes from the style; the dark is the world's. */
export interface CirclePalette {
    primary: number;
    secondary: number;
    /** Secondary lifted toward white: mote cores, the hot centre. */
    light: number;
    white: number;
    /** The world's darkness ({@link WORLD_DARKNESS_TONES}). */
    umbra: number;
    dusk: number;
    duskEdge: number;
}

const hexNum = (hex: string) => parseInt(hex.slice(1), 16);

/** Blend two 0xrrggbb colours. */
export function mixColor(a: number, b: number, t: number): number {
    const u = t < 0 ? 0 : t > 1 ? 1 : t;
    const ch = (shift: number) => Math.round(((a >> shift) & 255) * (1 - u) + ((b >> shift) & 255) * u) << shift;
    return ch(16) | ch(8) | ch(0);
}

export function circlePalette(primary: number, secondary: number): CirclePalette {
    return {
        primary,
        secondary,
        light: mixColor(secondary, 0xffffff, 0.55),
        white: 0xffffff,
        umbra: hexNum(WORLD_DARKNESS_TONES.umbra),
        dusk: hexNum(WORLD_DARKNESS_TONES.dusk),
        duskEdge: hexNum(WORLD_DARKNESS_TONES.edge),
    };
}

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

/** One stop of a soft radial fill: `at` is a share of the radius. */
export interface SoftStop {
    at: number;
    color: number;
    alpha: number;
}

/** One stop of a fill that depends on distance from the circle's centre: `r` in pixels. */
export interface RampStop {
    r: number;
    color: number;
    alpha: number;
}

export type CircleShape =
    /** A disc with a soft radial fill (a glow). */
    | { kind: 'soft'; x: number; y: number; r: number; stops: readonly SoftStop[]; alpha: number }
    /** A stroked circle. */
    | { kind: 'ring'; x: number; y: number; r: number; width: number; color: number; alpha: number }
    /** A filled circle, optionally outlined. */
    | { kind: 'disc'; x: number; y: number; r: number; color: number; alpha: number; strokeColor?: number; strokeWidth?: number }
    /** A round-capped line. */
    | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; color: number; alpha: number }
    /**
     * A ribbon between two edges (flat x,y lists running the same way, base to tip). With `ramp`, the fill
     * follows distance from the centre (times `alpha`) instead of `color`.
     */
    | { kind: 'strip'; left: readonly number[]; right: readonly number[]; color: number; alpha: number; ramp?: readonly RampStop[] };

export interface CircleLayerShapes {
    ground: CircleShape[];
    glow: CircleShape[];
    over: CircleShape[];
}

/** Colour and alpha of a stop list at `at` (stops sorted by position; clamps at both ends). */
export function sampleStops<T extends { color: number; alpha: number }>(stops: readonly T[], pos: (s: T) => number, at: number): { color: number; alpha: number } {
    const first = stops[0];
    if (!first) return { color: 0, alpha: 0 };
    if (at <= pos(first)) return { color: first.color, alpha: first.alpha };
    for (let i = 1; i < stops.length; i++) {
        const b = stops[i]!;
        if (at <= pos(b)) {
            const a = stops[i - 1]!;
            const span = pos(b) - pos(a);
            const t = span > 0 ? (at - pos(a)) / span : 1;
            return { color: mixColor(a.color, b.color, t), alpha: a.alpha + (b.alpha - a.alpha) * t };
        }
    }
    const last = stops[stops.length - 1]!;
    return { color: last.color, alpha: last.alpha };
}

// ---------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------

/** One frame of one cast, as every layer sees it. */
export interface CircleFrame {
    /** Seconds, continuous (breathing, creeping). */
    t: number;
    /** Seconds, frozen at the cast once it lands (particles that burst from where they were). */
    tc: number;
    /** 0..1 over the charge; 1 after the cast. */
    charge: number;
    /** 0 while charging; 0..1 over the linger after the cast. */
    linger: number;
    /** 0..1 as the circle opens over the start of the charge. */
    open: number;
    /** Intensity, 0..1. */
    I: number;
    /** `a` at intensity 0 blended to `b` at intensity 1. */
    L: (a: number, b: number) => number;
    radius: number;
    casterRadius: number;
    /** `radius / CIRCLE_DESIGN_RADIUS`: multiply tuned pixel sizes by it. */
    k: number;
}

/** Charge share over which the circle opens out. */
const OPEN_SHARE = 0.3;

export interface CircleFrameInput {
    /** Seconds on the caster's clock. */
    time: number;
    /** Seconds at which the cast landed (defaults to `time`); used once `linger` > 0. */
    castTime?: number;
    charge: number;
    linger: number;
    intensity: number;
    radius: number;
    casterRadius: number;
}

export function circleFrame(o: CircleFrameInput): CircleFrame {
    const I = clamp01(Number.isFinite(o.intensity) ? o.intensity : 0);
    return {
        t: o.time,
        tc: o.linger > 0 ? (o.castTime ?? o.time) : o.time,
        charge: clamp01(o.charge),
        linger: clamp01(o.linger),
        open: easeOut(o.charge / OPEN_SHARE),
        I,
        L: (a, b) => a + (b - a) * I,
        radius: o.radius,
        casterRadius: o.casterRadius,
        k: o.radius / CIRCLE_DESIGN_RADIUS,
    };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3;
const easeIn = (v: number) => clamp01(v) ** 2;
const fract = (v: number) => v - Math.floor(v);
/** Deterministic 0..1 noise per particle and channel, so every frame draws the same particles. */
const hash = (i: number, k: number) => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
const polar = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];

/** Light's breath (0..1): slow and shallow at low intensity, quicker and deeper when strong. */
const breath = (f: CircleFrame) => 0.5 + 0.5 * Math.sin((f.t * TAU) / f.L(2.6, 1.7));

/** A soft glow: hot `inner` at the centre, the secondary, then `outer` fading out. */
function glowStops(c: CirclePalette, inner = c.light, outer = c.primary): SoftStop[] {
    return [
        { at: 0, color: inner, alpha: 1 },
        { at: 0.35, color: c.secondary, alpha: 0.75 },
        { at: 0.7, color: outer, alpha: 0.3 },
        { at: 1, color: outer, alpha: 0 },
    ];
}

const MIN_ALPHA = 0.01;

/** Push a shape unless it would be invisible. */
function put(list: CircleShape[], shape: CircleShape): void {
    if (shape.alpha > MIN_ALPHA) list.push(shape);
}

/** A soft mote: a glow and a bright core. */
function mote(list: CircleShape[], c: CirclePalette, x: number, y: number, size: number, alpha: number, core: number): void {
    if (alpha <= MIN_ALPHA) return;
    put(list, { kind: 'soft', x, y, r: size * 3.4, stops: glowStops(c), alpha: alpha * 0.75 });
    put(list, { kind: 'disc', x, y, r: size, color: core, alpha });
}

const empty = (): CircleLayerShapes => ({ ground: [], glow: [], over: [] });

// ---------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------

/** Halo: a soft glow swells round the caster and breathes, white-hot on the body; at the cast it blooms out and fades. */
function halo(f: CircleFrame, c: CirclePalette): CircleLayerShapes {
    const out = empty();
    const { L, linger, radius: R, casterRadius: CR } = f;
    const b = breath(f);
    const bloom = easeOut(linger);
    const fade = 1 - bloom;
    const r = R * L(0.95, 1.3) * (0.5 + 0.5 * f.open) * (1 + L(0.25, 0.6) * bloom) * (1 + 0.03 * b);
    const a = L(0.5, 0.92) * (1 - L(0.12, 0.2) * (1 - b)) * f.open * fade;
    put(out.glow, { kind: 'soft', x: 0, y: 0, r, stops: glowStops(c), alpha: a });
    put(out.glow, {
        kind: 'soft',
        x: 0,
        y: 0,
        r: CR * L(1.15, 1.75),
        stops: [
            { at: 0, color: c.white, alpha: 1 },
            { at: 0.6, color: c.light, alpha: 0.5 },
            { at: 1, color: c.light, alpha: 0 },
        ],
        alpha: L(0.25, 0.75) * f.open * (0.8 + 0.2 * b) * fade,
    });
    if (linger > 0) {
        put(out.glow, { kind: 'ring', x: 0, y: 0, r: R * (1 + 0.6 * bloom), width: L(1.5, 4) * f.k * fade, color: c.light, alpha: L(0.4, 1) * fade });
    }
    return out;
}

/**
 * Lantern's edge: darkness rings the circle and smoky tendrils creep in toward the light; where one
 * touches the light's breathing edge it burns away in a spark. At the cast the light flares and the
 * shadows snap back. More tendrils at higher intensity, held further back.
 */
function lantern(f: CircleFrame, c: CirclePalette): CircleLayerShapes {
    const out = empty();
    const { L, linger, t, radius: R, k } = f;
    const win = easeOut(linger);
    const Rv = R * 1.45;
    const shadow = f.open * (1 - win);
    // The light's edge breathes: the push and the pull.
    const edge = R * (L(0.88, 1.02) + 0.045 * Math.sin((t * TAU) / 2.3)) * (1 + 0.45 * win);

    put(out.ground, {
        kind: 'soft',
        x: 0,
        y: 0,
        r: Rv * (1 + 0.4 * win),
        stops: [
            { at: 0, color: c.umbra, alpha: 0 },
            { at: 0.92 / 1.45, color: c.umbra, alpha: 0 },
            { at: 1.12 / 1.45, color: c.umbra, alpha: L(0.45, 0.8) },
            { at: 1, color: c.dusk, alpha: L(0.25, 0.5) },
        ],
        alpha: shadow,
    });

    const ramp: RampStop[] = [
        { r: R * 0.85, color: c.dusk, alpha: 0.25 },
        { r: R * 1.15, color: c.dusk, alpha: 0.8 },
        { r: Rv, color: c.umbra, alpha: 0.95 },
    ];
    const n = Math.round(L(5, 12));
    for (let i = 0; i < n; i++) {
        const period = 2.2 * (0.8 + 0.4 * hash(i, 1));
        const s = fract(t / period + hash(i, 2));
        const a = (i / n) * TAU + (hash(i, 3) - 0.5) * 0.5;
        // Creeps in over 70% of its life, then is burned back.
        const creep = s < 0.7 ? easeOut(s / 0.7) : 1 - easeIn((s - 0.7) / 0.3);
        const tip = edge + R * 0.5 * (1 - creep) + R * 0.6 * win;
        // A wide faint plume and a narrow dark core, both wavering: smoke, not blades.
        const edges = (width: number) => {
            const steps = 8;
            const left: number[] = [];
            const right: number[] = [];
            for (let j = 0; j <= steps; j++) {
                const share = j / steps;
                const r = Rv + (tip - Rv) * share;
                const wob = Math.sin(t * 2.4 + i * 1.9 + share * 4) * 0.05;
                const half = ((width * (1 - share) ** 0.7 + 1) * k) / r;
                left.push(...polar(r, a + wob - half));
                right.push(...polar(r, a + wob + half));
            }
            return { left, right };
        };
        if (shadow > MIN_ALPHA) {
            out.ground.push({ kind: 'strip', ...edges(L(14, 18)), color: c.dusk, alpha: 0.35 * shadow });
            out.ground.push({ kind: 'strip', ...edges(L(6, 8)), color: c.dusk, alpha: shadow, ramp });
        }
        if (s >= 0.62 && s < 0.85) {
            const burn = Math.sin(((s - 0.62) / 0.23) * Math.PI);
            const [x, y] = polar(tip, a);
            mote(out.over, c, x, y, L(1.2, 2) * k, burn * shadow, c.white);
        }
    }

    put(out.glow, { kind: 'soft', x: 0, y: 0, r: edge * 1.02, stops: glowStops(c), alpha: L(0.25, 0.55) * f.open * (1 - win * 0.7) * (1 - linger) });
    // The light's edge, drawn under the sparks.
    out.over.unshift(
        ...[
            { kind: 'ring' as const, x: 0, y: 0, r: edge, width: L(4, 7) * k, color: c.primary, alpha: 0.22 * shadow },
            { kind: 'ring' as const, x: 0, y: 0, r: edge, width: L(0.6, 1.3) * k, color: c.light, alpha: 0.6 * shadow },
        ].filter((s) => s.alpha > MIN_ALPHA),
    );
    return out;
}

/**
 * Kindling the dark: dark motes with smoky tails are drawn in from outside; at the rim each catches light
 * in a small flash and falls to the caster as gold. At the cast the gold bursts out and the dark motes are
 * blown away. A few at intensity 0, a swarm at 1.
 */
function kindle(f: CircleFrame, c: CirclePalette): CircleLayerShapes {
    const out = empty();
    const { L, linger, radius: R, casterRadius: CR, k } = f;
    const n = Math.round(L(8, 30));
    const burst = easeOut(linger);
    const r0 = R * 1.42;
    const r1 = CR * 1.05;
    const pow = 1.4;
    const sCross = ((R - r0) / (r1 - r0)) ** (1 / pow);
    for (let i = 0; i < n; i++) {
        // Motes join over the first half of the charge.
        if (hash(i, 6) > clamp01(f.charge * 1.8) && linger === 0) continue;
        const period = L(2.8, 1.9) * (0.8 + 0.4 * hash(i, 1));
        const s = fract(f.tc / period + hash(i, 2));
        const a = hash(i, 3) * TAU + (hash(i, 4) - 0.5) * 0.8 * s;
        const r = r0 + (r1 - r0) * s ** pow;
        const size = L(1.8, 2.8) * k * (0.75 + 0.5 * hash(i, 5));
        if (s < sCross) {
            // Still dark: blown away at the cast.
            const [x, y] = polar(r + R * 0.5 * burst, a);
            const alpha = Math.min(1, s * 5) * f.open * (1 - burst);
            if (alpha <= MIN_ALPHA) continue;
            // A smoky tail trails back out the way it came.
            const [tx, ty] = polar(size * 5, a);
            put(out.ground, { kind: 'line', x1: x, y1: y, x2: x + tx, y2: y + ty, width: size * 1.6, color: c.dusk, alpha: alpha * 0.55 });
            put(out.ground, { kind: 'disc', x, y, r: size * 2.6, color: c.dusk, alpha: alpha * 0.4 });
            put(out.ground, { kind: 'disc', x, y, r: size, color: c.umbra, alpha, strokeColor: c.duskEdge, strokeWidth: 0.7 * k });
            continue;
        }
        // Lit: a flash where it crosses the rim, then gold falling in; at the cast it bursts back out.
        const since = (s - sCross) / (1 - sCross);
        const [x, y] = polar(r + R * 0.9 * burst, a);
        const alpha = (1 - since * 0.6) * f.open * (1 - burst);
        if (since < 0.18) {
            const [fx, fy] = polar(R, a);
            const flash = 1 - since / 0.18;
            put(out.over, { kind: 'ring', x: fx, y: fy, r: size * (2 + 3 * (1 - flash)), width: 0.8 * k, color: c.white, alpha: flash * L(0.5, 0.95) * f.open * (1 - burst) });
        }
        mote(out.over, c, x, y, size * (1 - 0.45 * since), alpha, mixColor(c.light, c.primary, since * 0.5));
    }
    const rim = f.open * (1 - burst);
    put(out.glow, { kind: 'ring', x: 0, y: 0, r: R, width: L(3, 6) * k, color: c.primary, alpha: L(0.15, 0.3) * rim });
    put(out.glow, { kind: 'ring', x: 0, y: 0, r: R, width: 0.8 * k, color: c.light, alpha: L(0.35, 0.7) * rim });
    return out;
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export interface CircleLayerDef {
    id: string;
    name: string;
    /** Darkness pressing in behind the light. */
    dark: boolean;
    draw(f: CircleFrame, c: CirclePalette): CircleLayerShapes;
}

const LAYERS = new Map<string, CircleLayerDef>(
    [
        { id: 'halo', name: 'Halo', dark: false, draw: halo },
        { id: 'lantern', name: "Lantern's edge", dark: true, draw: lantern },
        { id: 'kindle', name: 'Kindling the dark', dark: true, draw: kindle },
        { id: 'windWall', name: 'Cyclone wall', dark: false, draw: windWall },
        { id: 'windMotes', name: 'Orbiting motes', dark: false, draw: windMotes },
        { id: 'windPulse', name: 'Pressure pulse', dark: false, draw: windPulse },
    ].map((l) => [l.id, l]),
);

/** Add or replace a layer. */
export function registerCircleLayer(def: CircleLayerDef): void {
    LAYERS.set(def.id, def);
}

export function getCircleLayer(id: string): CircleLayerDef | undefined {
    return LAYERS.get(id);
}

export function listCircleLayers(): CircleLayerDef[] {
    return [...LAYERS.values()];
}

/** Named stacks of layers, for styles to share. */
export const CIRCLE_LAYER_STACKS = {
    /** Light (plan 0013): a breathing halo holding off a ring of darkness, dark motes kindled into gold. */
    lastLight: ['halo', 'lantern', 'kindle'],
    /** Winddancer (plan 0014): a cyclone wall of short arcs, orbiting motes and a rippling pressure pulse. */
    eyeOfTheStorm: ['windWall', 'windMotes', 'windPulse'],
} as const satisfies Record<string, readonly string[]>;

/** The shapes of a stack of layers (unknown ids are skipped), each bucket in stack order. */
export function circleShapes(layerIds: readonly string[], f: CircleFrame, c: CirclePalette): CircleLayerShapes {
    const out = empty();
    for (const id of layerIds) {
        const layer = LAYERS.get(id);
        if (!layer) continue;
        const s = layer.draw(f, c);
        out.ground.push(...s.ground);
        out.glow.push(...s.glow);
        out.over.push(...s.over);
    }
    return out;
}
