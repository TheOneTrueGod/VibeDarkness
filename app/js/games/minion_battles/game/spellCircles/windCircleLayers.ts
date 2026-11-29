/**
 * The Eye of the storm circle layers (plan 0014, chosen look; art in `Ideas/fxArt/winddancerArt.tsx`):
 * a cyclone wall of short fast arcs, orbiting motes and a pressure pulse. Pure layer functions over a
 * {@link CircleFrame}; they use only the {@link CircleShape} kinds, so the battle painter and the Ideas tiles
 * draw them identically. They are registered in `layeredCircle.ts` (the functions are called at draw time,
 * so the circular import between the two files is safe).
 *
 * The wind gray ({@link WIND_GRAY}) is the one colour the shared {@link CirclePalette} does not carry.
 */
import { WIND_GRAY } from '../../themes/abilityThemes';
import type { CircleFrame, CircleLayerShapes, CirclePalette, CircleShape } from './layeredCircle';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const MIN_ALPHA = 0.01;

const GRAY = parseInt(WIND_GRAY.slice(1), 16);

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fract = (v: number) => v - Math.floor(v);
/** Deterministic 0..1 noise per particle and channel, so every frame draws the same particles. */
const hash = (i: number, k: number) => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
const polar = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];

/** A fractional count: `n` items, the last one faded in by the fraction, so counts slide with intensity. */
function counted(x: number): { n: number; alpha: (i: number) => number } {
    return { n: Math.max(0, Math.ceil(x - 1e-6)), alpha: (i) => clamp01(x - i) };
}

const empty = (): CircleLayerShapes => ({ ground: [], glow: [], over: [] });

function put(list: CircleShape[], shape: CircleShape): void {
    if (shape.alpha > MIN_ALPHA) list.push(shape);
}

/** A thin ribbon along a circle of radius `r` from angle `a0` to `a1`, `width` px wide. */
function arcStrip(r: number, a0: number, a1: number, width: number, color: number, alpha: number): CircleShape {
    const steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (20 * DEG)));
    const left: number[] = [];
    const right: number[] = [];
    for (let j = 0; j <= steps; j++) {
        const a = lerp(a0, a1, j / steps);
        left.push(...polar(r - width / 2, a));
        right.push(...polar(r + width / 2, a));
    }
    return { kind: 'strip', left, right, color, alpha };
}

/** Cyclone wall: a band of short fast arcs at the rim, like a tornado seen from above. */
export function windWall(f: CircleFrame, c: CirclePalette): CircleLayerShapes {
    const out = empty();
    const { L, k, radius: R } = f;
    const win = easeOut(f.linger);
    const many = counted(L(18, 64));
    const band = L(0.1, 0.3);
    const fade = f.open * (1 - win);
    if (fade <= MIN_ALPHA) return out;
    put(out.ground, { kind: 'ring', x: 0, y: 0, r: R * (0.8 + band / 2) * (1 + 0.4 * win), width: R * band, color: c.primary, alpha: 0.08 * fade });
    for (let i = 0; i < many.n; i++) {
        const rr = R * (0.78 + band * hash(i, 1)) * (1 + 0.4 * win);
        const len = (10 + 18 * hash(i, 2)) * DEG;
        const w = L(140, 260) * (0.75 + 0.5 * hash(i, 3)) * DEG * (1 + win);
        const a0 = hash(i, 4) * TAU + w * f.t;
        const color = i % 3 === 0 ? c.primary : i % 3 === 1 ? GRAY : c.light;
        put(out.ground, arcStrip(rr, a0, a0 + len, (0.55 + 0.55 * hash(i, 5)) * k, color, many.alpha(i) * (0.35 + 0.55 * hash(i, 6)) * fade));
    }
    return out;
}

/** Orbiting motes: dots on tilted orbits, drawn in as the charge opens, flung off at the cast. */
export function windMotes(f: CircleFrame, c: CirclePalette): CircleLayerShapes {
    const out = empty();
    const { L, k, radius: R } = f;
    const win = easeOut(f.linger);
    const many = counted(L(8, 32));
    const at = (i: number, t: number, rr: number): [number, number] => {
        const ratio = 0.55 + 0.45 * hash(i, 2);
        const tilt = hash(i, 3) * Math.PI;
        const dir = hash(i, 4) < 0.8 ? 1 : -1;
        const w = dir * (0.7 + 1.4 * hash(i, 5)) * L(1, 2.2);
        const th = hash(i, 6) * TAU + w * t;
        const x = Math.cos(th) * rr;
        const y = Math.sin(th) * rr * ratio;
        return [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
    };
    for (let i = 0; i < many.n; i++) {
        const rr = R * (0.42 + 0.62 * hash(i, 1)) * (1 + 0.6 * (1 - f.open));
        const t = f.linger > 0 ? f.tc : f.t;
        let p = at(i, t, rr);
        const prev = at(i, t - 0.09, rr);
        if (f.linger > 0) {
            // Flung off along the orbit's tangent and outward.
            const dx = p[0] - prev[0];
            const dy = p[1] - prev[1];
            const len = Math.hypot(dx, dy) || 1;
            const pl = Math.hypot(p[0], p[1]) || 1;
            p = [p[0] + (dx / len) * 45 * win * k + (p[0] / pl) * 20 * win * k, p[1] + (dy / len) * 45 * win * k + (p[1] / pl) * 20 * win * k];
        }
        const alpha = many.alpha(i) * (1 - win) * L(0.7, 1);
        const h = hash(i, 7);
        const color = h < 0.45 ? c.primary : h < 0.86 ? GRAY : c.light;
        const size = (0.8 + 1.0 * hash(i, 9)) * k;
        if (f.linger === 0) put(out.over, { kind: 'line', x1: prev[0], y1: prev[1], x2: p[0], y2: p[1], width: 0.6 * k, color, alpha: alpha * 0.5 });
        put(out.over, { kind: 'disc', x: p[0], y: p[1], r: size, color, alpha });
    }
    return out;
}

/** Share of a ring's circumference drawn as (start, end) pairs: on, gap, on, gap, repeated twice round. */
const PULSE_DASHES: readonly (readonly [number, number])[] = [
    [0, 0.15],
    [0.17, 0.23],
    [0.25, 0.4],
    [0.42, 0.48],
];

/** Pressure pulse: thin broken rings of air ripple outward; the cast is a push ring with air shoved before it. */
export function windPulse(f: CircleFrame, c: CirclePalette): CircleLayerShapes {
    const out = empty();
    const { L, k, radius: R, casterRadius: CR } = f;
    const period = L(1.1, 0.45);
    const life = 1.2;
    const last = Math.floor(f.tc / period);
    for (let n = Math.floor((f.t - life) / period); n <= last; n++) {
        const u = (f.t - n * period) / life;
        if (u < 0 || u > 1) continue;
        const rr = lerp(CR * 1.1, R * 1.05, easeOut(u));
        const width = ((1 - u) * L(0.9, 1.6) + 0.3) * k;
        const alpha = (1 - u) * L(0.45, 0.85) * f.open;
        const color = n % 2 ? GRAY : c.primary;
        const base = hash(n, 1) * TAU;
        for (const [s0, s1] of PULSE_DASHES) {
            put(out.ground, arcStrip(rr, base + s0 * TAU, base + s1 * TAU, width, color, alpha));
        }
    }
    if (f.linger > 0) {
        const u = f.linger;
        const rr = lerp(CR, R * L(1.15, 1.5), easeOut(u));
        const fade = 1 - u;
        put(out.over, { kind: 'ring', x: 0, y: 0, r: rr, width: L(5, 10) * k, color: c.primary, alpha: 0.18 * fade });
        put(out.over, { kind: 'ring', x: 0, y: 0, r: rr, width: (L(2, 5) * (1 - u) + 0.5) * k, color: c.light, alpha: fade });
        const streaks = counted(L(8, 16));
        for (let i = 0; i < streaks.n; i++) {
            const a = (i / streaks.n) * TAU + hash(i, 2) * 0.3;
            const [x1, y1] = polar(rr - 9 * k, a);
            const [x2, y2] = polar(rr + 2 * k, a);
            put(out.over, { kind: 'line', x1, y1, x2, y2, width: 0.8 * k, color: GRAY, alpha: streaks.alpha(i) * 0.8 * fade });
        }
    }
    return out;
}
