/**
 * Concept art for the Winddancer core (plan `docs/ideas/plans/0014_2026-11-28_winddancer-core-look.md`):
 * a wind tree of green slashing blades, sword-like wind cuts, nudges and the Swift keyword.
 *
 * Four option sets, each painted from the palette so the studio can recolour it, and each built to
 * combine with the others:
 *
 * - **Projectiles** (3): wind blades fired at close or mid range, on slight curves, that thin out and
 *   scatter where their range ends.
 * - **Melee** (3): larger wind-blade sword cuts that nudge what they hit.
 * - **Spell-circle layers** (8): top-down round the caster, on a 0..1 intensity, stackable.
 * - **Particle effects** (4): what a moving body, blade or cut sheds. Any projectile or melee scene
 *   can take any particle set (`particles`), so the styles can be tried on every context.
 *
 * The pieces are built like engine parts so the chosen ones can move into the game as data:
 *
 * - A {@link Track} is anything that moves (a unit, a blade, the head of a cut). Every particle style
 *   reads only a track (position over time; heading, speed and bend are derived), so one emitter
 *   serves every context. Curls spawn from the track's bend, which is what makes them appear when a
 *   body moves at an angle and not on a straight.
 * - A melee option is a list of {@link Swing}s (arc or line, with timing, reach and push weights). The
 *   smear, the particles, the hit time and the nudge on each enemy are all worked out from that data.
 *
 * Every scene loops on the same {@link WIND_LOOP_SECONDS} clock, so one Freeze / Time scrub works for all
 * of them. The circle phase (`charge` to the cast at {@link WIND_CAST_SECONDS}, then `linger`) matches
 * the one in-game painters get from `spellCirclePhase`.
 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { FxColors } from '../fxColors';
import { ART_BACKGROUNDS, type FxArtPiece, type FxArtProps } from './types';
import { VORTEX_PLAYER_SHARE } from '../../../../games/minion_battles/game/spellCircles/gravityVortex';

// ---------------------------------------------------------------------------
// Option lists (the contract the plan and the Storybook entry read)
// ---------------------------------------------------------------------------

export type WindProjectileId = 'crescent' | 'shears' | 'whirl';
export type WindMeleeId = 'arc' | 'cross' | 'cyclone';
export type WindCircleLayerId = 'breeze' | 'spiral' | 'motes' | 'glyphs' | 'chase' | 'wall' | 'compass' | 'pulse';
export type WindParticleId = 'streams' | 'curls' | 'specks' | 'ribbons';

export interface WindOption<Id extends string> {
    id: Id;
    name: string;
    /** A short line on what it looks like. */
    caption: string;
}

export interface WindPalette {
    name: string;
    primary: string;
    secondary: string;
}

/** The six palettes, in plan order. Keep in step with the plan's FX_PALETTE cards. */
export const WIND_PALETTES: readonly WindPalette[] = [
    { name: 'Zephyr', primary: '#4ade80', secondary: '#e5e7eb' },
    { name: 'Jade gale', primary: '#10b981', secondary: '#d1fae5' },
    { name: 'Sage', primary: '#8fb996', secondary: '#cbd5e1' },
    { name: 'Spring mint', primary: '#86efac', secondary: '#f8fafc' },
    { name: 'Slate gale', primary: '#94a3b8', secondary: '#4ade80' },
    { name: 'Highland', primary: '#16a34a', secondary: '#bbf7d0' },
];

export const WIND_PROJECTILES: readonly (WindOption<WindProjectileId> & { defaultParticles: readonly WindParticleId[] })[] = [
    { id: 'crescent', name: 'Crescent blade', caption: 'one thin crescent on a gentle curve, breaking into curls at its range', defaultParticles: ['streams'] },
    { id: 'shears', name: 'Twin shears', caption: 'two blades bow out either side and cross on the target', defaultParticles: ['streams', 'specks'] },
    { id: 'whirl', name: 'Whirling edge', caption: 'three blades spin as a disc that drifts on a slow curve', defaultParticles: ['curls'] },
];

export const WIND_MELEES: readonly (WindOption<WindMeleeId> & { defaultParticles: readonly WindParticleId[] })[] = [
    { id: 'arc', name: 'Gale arc', caption: 'one wide crescent sweep; the enemy is nudged back along it', defaultParticles: ['streams'] },
    { id: 'cross', name: 'Cross cut', caption: 'two fast diagonal cuts form an X; each nudges sideways', defaultParticles: ['specks'] },
    { id: 'cyclone', name: 'Cyclone spin', caption: 'a full spin ring; everything near is pushed outward', defaultParticles: ['curls'] },
];

export const WIND_CIRCLE_LAYERS: readonly (WindOption<WindCircleLayerId> & { low: string; high: string })[] = [
    { id: 'breeze', name: 'Breeze rings', caption: 'dashed current lines circle at different speeds', low: 'two faint broken rings', high: 'five rings, fast, both ways round' },
    { id: 'spiral', name: 'Outward spiral', caption: 'thin spiral arms unwind out of the caster', low: 'three short arms', high: 'eight long arms, quick' },
    { id: 'motes', name: 'Orbiting motes', caption: 'green and gray dots and pixels on tilted orbits', low: 'a handful, slow', high: 'a swarm on many orbits' },
    { id: 'glyphs', name: 'Blade glyphs', caption: 'small crescent blades stand round a ring and turn', low: 'four blades, thin ring', high: 'eight blades, double ring' },
    { id: 'chase', name: 'Chasing crescents', caption: 'big crescents chase each other round the rim', low: 'two slow crescents', high: 'four crescents, long tails' },
    { id: 'wall', name: 'Cyclone wall', caption: 'a band of short fast arcs at the rim, like a tornado from above', low: 'a thin, sparse band', high: 'a dense, wide band' },
    { id: 'compass', name: 'Compass rose', caption: 'sharp blade points turn slowly, like a wind rose', low: 'four short points', high: 'eight long points, inner rose' },
    { id: 'pulse', name: 'Pressure pulse', caption: 'thin rings of air ripple outward; the cast is a push ring', low: 'one slow ripple', high: 'quick ripples, a big push ring' },
];

/** Suggested stacks, each its own art piece (`wind-combo-<id>`). */
export const WIND_CIRCLE_COMBOS: readonly { id: string; name: string; caption: string; layers: readonly WindCircleLayerId[] }[] = [
    { id: 'eye', name: 'Eye of the storm', caption: 'cyclone wall + orbiting motes + pressure pulse', layers: ['wall', 'motes', 'pulse'] },
    { id: 'bladesong', name: 'Bladesong', caption: 'blade glyphs + breeze rings + chasing crescents', layers: ['breeze', 'glyphs', 'chase'] },
    { id: 'zephyr', name: 'Zephyr', caption: 'outward spiral + orbiting motes', layers: ['spiral', 'motes'] },
    { id: 'windrose', name: 'Windrose', caption: 'compass rose + breeze rings + pressure pulse', layers: ['breeze', 'compass', 'pulse'] },
];

export const WIND_PARTICLES: readonly WindOption<WindParticleId>[] = [
    { id: 'streams', name: 'Breeze lines', caption: 'thin green and gray streaks run back along the motion' },
    { id: 'curls', name: 'Turning curls', caption: 'small circling lines peel off when the path bends; few on a straight' },
    { id: 'specks', name: 'Motes and pixels', caption: 'small green and gray circles and square pixels drift and fade' },
    { id: 'ribbons', name: 'Twin ribbons', caption: 'two thin wavy ribbons twist round each other behind the mover' },
];

/**
 * The look chosen in plan 0014 (2026-11-28). Several projectiles and melee cuts are kept: each is a
 * look a different Winddancer card can use. Everything else in this file is the artbook's other options.
 */
export const WIND_CHOSEN: {
    palette: string;
    projectiles: readonly WindProjectileId[];
    melees: readonly WindMeleeId[];
    /** The circle combo id (`WIND_CIRCLE_COMBOS`) and its layers. */
    combo: string;
    layers: readonly WindCircleLayerId[];
    particles: readonly WindParticleId[];
} = {
    palette: 'Highland',
    projectiles: ['crescent', 'whirl'],
    melees: ['arc', 'cross', 'cyclone'],
    combo: 'eye',
    layers: ['wall', 'motes', 'pulse'],
    particles: ['streams'],
};

/** viewBox sizes of each scene component. */
export const WIND_SCENE_SIZES = {
    projectile: [200, 150],
    melee: [200, 150],
    circle: [180, 180],
    particles: [200, 150],
    loadout: [320, 200],
} as const satisfies Record<string, readonly [number, number]>;

/** Parses a comma list (`breeze,motes`) into known ids, in the options' order. */
export function parseWindList<Id extends string>(raw: string, options: readonly WindOption<Id>[]): Id[] {
    const wanted = new Set(raw.split(',').map((s) => s.trim()));
    return options.filter((o) => wanted.has(o.id)).map((o) => o.id);
}

// ---------------------------------------------------------------------------
// Clock and helpers
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** Circle loop: seconds of charge (held long so the motion reads), linger after the cast, and gap. */
const CHARGE_S = 2.4;
const LINGER_S = 0.8;
const GAP_S = 0.4;
const CYCLE_S = CHARGE_S + LINGER_S + GAP_S;

/** Seconds in one loop of every Winddancer scene, for a scrub control. */
export const WIND_LOOP_SECONDS = CYCLE_S;
/** Seconds into the loop at which a spell circle's cast lands. */
export const WIND_CAST_SECONDS = CHARGE_S;

const clockListeners = new Set<(t: number) => void>();
let clockRaf = 0;
let clockStart = 0;

/** Seconds since the first tile mounted. One animation-frame loop drives every tile on the page. */
function useWindClock(): number {
    const [t, setT] = useState(0);
    useEffect(() => {
        clockListeners.add(setT);
        if (clockListeners.size === 1) {
            clockStart = performance.now();
            const loop = (now: number) => {
                const s = (now - clockStart) / 1000;
                clockListeners.forEach((listener) => listener(s));
                clockRaf = requestAnimationFrame(loop);
            };
            clockRaf = requestAnimationFrame(loop);
        }
        return () => {
            clockListeners.delete(setT);
            if (clockListeners.size === 0) cancelAnimationFrame(clockRaf);
        };
    }, []);
    return t;
}

/** A unique, id-safe prefix per tile, for gradient ids and keys. */
function useUid(prefix: string): string {
    return `${prefix}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3;
const easeInOut = (v: number) => {
    const x = clamp01(v);
    return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};
/** Inverse of {@link easeOut}: the 0..1 progress at which the eased value reaches `x`. */
const easeOutInv = (x: number) => 1 - (1 - clamp01(x)) ** (1 / 3);
const fract = (v: number) => v - Math.floor(v);
/** Deterministic 0..1 noise per particle and channel. */
const hash = (i: number, k: number) => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number) => n.toFixed(2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Seconds into the loop (0..CYCLE_S). */
const loopTime = (seconds: number) => fract(seconds / CYCLE_S) * CYCLE_S;

type Vec = [number, number];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
const vlen = (a: Vec) => Math.hypot(a[0], a[1]);
const norm = (a: Vec): Vec => {
    const l = vlen(a);
    return l < 1e-9 ? [1, 0] : [a[0] / l, a[1] / l];
};
/** The right-hand normal on screen (y down): for a heading of +x it points down. */
const perp = (a: Vec): Vec => [-a[1], a[0]];
const polar = (r: number, a: number): Vec => [Math.cos(a) * r, Math.sin(a) * r];
const bez = (p0: Vec, c: Vec, p1: Vec, u: number): Vec => {
    const v = 1 - u;
    return [v * v * p0[0] + 2 * v * u * c[0] + u * u * p1[0], v * v * p0[1] + 2 * v * u * c[1] + u * u * p1[1]];
};
const pts = (list: readonly Vec[]) => list.map((p) => `${f1(p[0])},${f1(p[1])}`).join(' ');
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** An SVG arc path round the origin from angle `a0` to `a1` (radians, clockwise on screen when a1 > a0). */
function arcD(r: number, a0: number, a1: number, centre: Vec = [0, 0]): string {
    const [sx, sy] = add(centre, polar(r, a0));
    const [ex, ey] = add(centre, polar(r, a1));
    const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
    const sweep = a1 > a0 ? 1 : 0;
    return `M ${f1(sx)} ${f1(sy)} A ${f1(r)} ${f1(r)} 0 ${large} ${sweep} ${f1(ex)} ${f1(ey)}`;
}
/** A fractional count: `n` items, the last one faded in by the fraction, so counts slide with intensity. */
function counted(x: number): { n: number; alpha: (i: number) => number } {
    return { n: Math.max(0, Math.ceil(x - 1e-6)), alpha: (i) => clamp01(x - i) };
}
/** Slot order that spreads 8 slots evenly as more of them fill. */
const SPREAD_8 = [0, 4, 2, 6, 1, 5, 3, 7];

/** The wind's own gray, a cool mid gray that sits beside any green. */
const WIND_GRAY = '#9ca3af';

/** Picks one of the three wind colours for a particle: mostly primary and gray, a few highlights. */
function windColor(h: number, c: FxColors): string {
    return h < 0.45 ? c.primary : h < 0.86 ? WIND_GRAY : c.light;
}

// ---------------------------------------------------------------------------
// Bodies: caster, enemies, blades
// ---------------------------------------------------------------------------

/** The caster (a player body) with a nub showing where it faces. */
function Caster({ p, face, r = 7.5, opacity = 1 }: { p: Vec; face: number; r?: number; opacity?: number }) {
    const nub = add(p, polar(r * 0.6, face));
    return (
        <g opacity={f2(opacity)}>
            <circle cx={f1(p[0])} cy={f1(p[1])} r={f1(r)} fill="#334155" stroke="#94a3b8" strokeWidth={1} />
            <circle cx={f1(nub[0])} cy={f1(nub[1])} r={f1(r * 0.34)} fill="#64748b" />
        </g>
    );
}

function Enemy({ p, flash }: { p: Vec; flash: number }) {
    return (
        <g>
            <circle cx={f1(p[0])} cy={f1(p[1])} r={8} fill="#3f3f46" stroke="#71717a" strokeWidth={1} />
            {flash > 0 && <circle cx={f1(p[0])} cy={f1(p[1])} r={8} fill="#ffffff" opacity={f2(flash * 0.45)} />}
        </g>
    );
}

/**
 * A crescent wind blade, its convex front facing +x, tips swept back by `sweep`. `len` is tip to tip,
 * `bow` how far the front bulges, `thick` the width at the middle.
 */
function bladeD(len: number, bow: number, thick: number, sweep: number): string {
    const h = len / 2;
    const c1 = 2 * bow + sweep;
    const c2 = 2 * (bow - thick) + sweep;
    return `M ${f1(-sweep)} ${f1(-h)} Q ${f1(c1)} 0 ${f1(-sweep)} ${f1(h)} Q ${f1(c2)} 0 ${f1(-sweep)} ${f1(-h)} Z`;
}
function bladeEdgeD(len: number, bow: number, sweep: number): string {
    const h = len / 2;
    return `M ${f1(-sweep)} ${f1(-h)} Q ${f1(2 * bow + sweep)} 0 ${f1(-sweep)} ${f1(h)}`;
}

interface BladeLook {
    len: number;
    bow: number;
    thick: number;
    sweep: number;
}

/** One blade at `p` heading `angle` (radians): a primary body with a bright leading edge. */
function Blade({ p, angle, look, c, opacity = 1, scale = 1 }: { p: Vec; angle: number; look: BladeLook; c: FxColors; opacity?: number; scale?: number }) {
    if (opacity <= 0.01) return null;
    return (
        <g transform={`translate(${f1(p[0])} ${f1(p[1])}) rotate(${f1(angle / DEG)}) scale(${f2(scale)})`} opacity={f2(opacity)}>
            <path d={bladeD(look.len * 1.25, look.bow * 1.1, look.thick * 2.2, look.sweep)} fill={c.primary} opacity={0.18} />
            <path d={bladeD(look.len, look.bow, look.thick, look.sweep)} fill={c.primary} opacity={0.88} />
            <path d={bladeEdgeD(look.len, look.bow, look.sweep)} fill="none" stroke={c.light} strokeWidth={0.9} strokeLinecap="round" />
        </g>
    );
}

// ---------------------------------------------------------------------------
// Tracks and the particle emitter (one emitter for every context)
// ---------------------------------------------------------------------------

/**
 * Anything that moves: a position over time, live from `t0` to `t1` (in the scene's clock). `spin`
 * (radians a second) is a body's own turning, for a disc that spins while flying straight; it feeds
 * the curls as a bend does.
 */
interface Track {
    pos: (s: number) => Vec;
    t0: number;
    t1: number;
    spin?: number;
}

interface TrackFrame {
    p: Vec;
    dir: Vec;
    speed: number;
    /** Signed bend in radians a pixel; positive turns clockwise on screen. */
    bend: number;
}

const TRACK_EPS = 0.012;

function trackFrame(tr: Track, s: number): TrackFrame {
    const a = tr.pos(Math.max(tr.t0, s - TRACK_EPS));
    const p = tr.pos(s);
    const b = tr.pos(Math.min(tr.t1, s + TRACK_EPS));
    const d = sub(b, a);
    const dist = vlen(d);
    const speed = dist / (2 * TRACK_EPS);
    if (dist < 0.05) return { p, dir: [1, 0], speed: 0, bend: 0 };
    const h0 = Math.atan2(p[1] - a[1], p[0] - a[0]);
    const h1 = Math.atan2(b[1] - p[1], b[0] - p[0]);
    const bend = vlen(sub(p, a)) < 0.02 || vlen(sub(b, p)) < 0.02 ? 0 : wrapAngle(h1 - h0) / (dist / 2);
    return { p, dir: norm(d), speed, bend };
}

interface EmitOpts {
    /** Unique key prefix. */
    key: string;
    /** How far either side of the track particles start, px. */
    spread: number;
    /** Spawn-rate multiplier. */
    density?: number;
}

/** The spawn times of a steady emitter that fall inside the particles' life window. */
function spawnIndices(tr: Track, now: number, life: number, rate: number): number[] {
    const dt = 1 / rate;
    const lo = Math.max(tr.t0, now - life);
    const hi = Math.min(tr.t1, now);
    if (hi < lo) return [];
    const k0 = Math.ceil((lo - tr.t0) / dt);
    const k1 = Math.floor((hi - tr.t0) / dt);
    const out: number[] = [];
    for (let k = k0; k <= k1; k++) out.push(k);
    return out;
}

/** Breeze lines: thin streaks along the heading that slide back and stretch as they fade. */
function streamParticles(tr: Track, now: number, c: FxColors, o: EmitOpts): ReactNode[] {
    const life = 0.5;
    const rate = 38 * (o.density ?? 1);
    return spawnIndices(tr, now, life, rate).map((k) => {
        const s = tr.t0 + k / rate;
        const fr = trackFrame(tr, s);
        if (fr.speed < 8) return null;
        const age = now - s;
        const u = age / life;
        const n = perp(fr.dir);
        const lat = (hash(k, 1) - 0.5) * 2 * o.spread;
        const head = add(add(fr.p, mul(n, lat)), mul(fr.dir, -age * fr.speed * 0.15));
        const l = (7 + 11 * hash(k, 2)) * (1 + 0.6 * u) * Math.min(1, fr.speed / 90);
        const tail = add(head, mul(fr.dir, -l));
        return (
            <line
                key={`${o.key}s${k}`}
                x1={f1(tail[0])}
                y1={f1(tail[1])}
                x2={f1(head[0])}
                y2={f1(head[1])}
                stroke={windColor(hash(k, 3), c)}
                strokeWidth={f2(0.65 + 0.55 * hash(k, 4))}
                strokeLinecap="round"
                opacity={f2((1 - u) ** 1.3 * 0.85)}
            />
        );
    });
}

/**
 * Turning curls: small open circles of line that peel off the outside of a bend and spin the way the
 * path turns. The spawn chance follows the bend (and a body's spin), so a straight sheds almost none.
 */
function curlParticles(tr: Track, now: number, c: FxColors, o: EmitOpts): ReactNode[] {
    const life = 0.62;
    const rate = 46 * (o.density ?? 1);
    return spawnIndices(tr, now, life, rate).map((k) => {
        const s = tr.t0 + k / rate;
        const fr = trackFrame(tr, s);
        if (fr.speed < 8) return null;
        const chance = 0.04 + Math.min(0.9, Math.abs(fr.bend) * 20 + (tr.spin ?? 0) * 0.014);
        if (hash(k, 7) > chance) return null;
        const age = now - s;
        const u = age / life;
        const turn = fr.bend !== 0 ? Math.sign(fr.bend) : hash(k, 8) < 0.5 ? -1 : 1;
        const outside = mul(perp(fr.dir), -turn);
        const centre = add(add(fr.p, mul(outside, 2 + o.spread * 0.6 + 4 * hash(k, 1))), mul(fr.dir, -age * fr.speed * 0.1));
        const r = (2.2 + 3.2 * hash(k, 2)) * (1 + 0.8 * u);
        const a0 = hash(k, 3) * TAU + turn * u * 4.4;
        const sweep = 3.3 + 1.3 * hash(k, 4);
        const d = turn > 0 ? arcD(r, a0, a0 + sweep, centre) : arcD(r, a0 + sweep, a0, centre);
        return (
            <path
                key={`${o.key}c${k}`}
                d={d}
                fill="none"
                stroke={hash(k, 5) < 0.55 ? c.primary : WIND_GRAY}
                strokeWidth={f2(0.65 + 0.35 * (1 - u))}
                strokeLinecap="round"
                opacity={f2((1 - u) * 0.9)}
            />
        );
    });
}

/** Motes and pixels: small circles and square pixels that drift back and out, with a slight swirl. */
function speckParticles(tr: Track, now: number, c: FxColors, o: EmitOpts): ReactNode[] {
    const life = 0.85;
    const rate = 24 * (o.density ?? 1);
    return spawnIndices(tr, now, life, rate).map((k) => {
        const s = tr.t0 + k / rate;
        const fr = trackFrame(tr, s);
        if (fr.speed < 8) return null;
        const age = now - s;
        const u = age / life;
        const n = perp(fr.dir);
        const start = add(fr.p, mul(n, (hash(k, 1) - 0.5) * 2.8 * o.spread));
        const swirl = (hash(k, 3) - 0.5) * 2.4 * u;
        const v0 = add(mul(fr.dir, -(10 + 16 * hash(k, 2))), mul(n, (hash(k, 6) - 0.5) * 26));
        const v: Vec = [v0[0] * Math.cos(swirl) - v0[1] * Math.sin(swirl), v0[0] * Math.sin(swirl) + v0[1] * Math.cos(swirl)];
        const p = add(start, mul(v, age));
        const size = 0.6 + 1.1 * hash(k, 4);
        const color = windColor(hash(k, 5), c);
        const alpha = f2((1 - u) ** 1.2 * 0.9);
        if (hash(k, 9) < 0.45) {
            const side = size * 1.7;
            return (
                <rect
                    key={`${o.key}p${k}`}
                    x={f1(p[0] - side / 2)}
                    y={f1(p[1] - side / 2)}
                    width={f1(side)}
                    height={f1(side)}
                    fill={color}
                    opacity={alpha}
                />
            );
        }
        return <circle key={`${o.key}p${k}`} cx={f1(p[0])} cy={f1(p[1])} r={f1(size)} fill={color} opacity={alpha} />;
    });
}

/** Twin ribbons: two thin wavy lines twisting round each other along the last stretch of the track. */
function ribbonParticles(tr: Track, now: number, c: FxColors, o: EmitOpts): ReactNode[] {
    const span = 0.42;
    const s0 = Math.max(tr.t0, now - span);
    const s1 = Math.min(tr.t1, now);
    if (s1 <= s0) return [];
    const N = 18;
    const out: ReactNode[] = [];
    for (let strand = 0; strand < 2; strand++) {
        let prev: Vec | null = null;
        for (let i = 0; i <= N; i++) {
            const s = lerp(s0, s1, i / N);
            const fr = trackFrame(tr, s);
            const v = clamp01((s - (now - span)) / span);
            const amp = (2 + o.spread * 0.9) * (0.4 + 0.6 * v);
            const off = amp * Math.sin(s * TAU * 2.6 + strand * Math.PI);
            const p = add(fr.p, mul(perp(fr.dir), off));
            if (prev && fr.speed >= 8) {
                out.push(
                    <line
                        key={`${o.key}r${strand}-${i}`}
                        x1={f1(prev[0])}
                        y1={f1(prev[1])}
                        x2={f1(p[0])}
                        y2={f1(p[1])}
                        stroke={strand === 0 ? c.primary : WIND_GRAY}
                        strokeWidth={f2(0.5 + 0.7 * v)}
                        strokeLinecap="round"
                        opacity={f2(v * 0.85)}
                    />,
                );
            }
            prev = p;
        }
    }
    return out;
}

const PARTICLE_STYLES: Record<WindParticleId, (tr: Track, now: number, c: FxColors, o: EmitOpts) => ReactNode[]> = {
    streams: streamParticles,
    curls: curlParticles,
    specks: speckParticles,
    ribbons: ribbonParticles,
};

/** Everything `styles` sheds off one track at `now`. */
function emit(styles: readonly WindParticleId[], tr: Track, now: number, c: FxColors, o: EmitOpts): ReactNode {
    return <g key={o.key}>{styles.map((id) => PARTICLE_STYLES[id](tr, now, c, { ...o, key: `${o.key}${id}` }))}</g>;
}

/** A blade breaking up at the end of its range: a few curls and specks spread out and fade. */
function windBurst(p: Vec, dir: Vec, age: number, c: FxColors, key: string): ReactNode {
    const life = 0.55;
    if (age < 0 || age > life) return null;
    const u = age / life;
    const items: ReactNode[] = [];
    for (let i = 0; i < 10; i++) {
        const a = Math.atan2(dir[1], dir[0]) + (hash(i, 11) - 0.5) * 2.4;
        const dist = (6 + 18 * hash(i, 12)) * easeOut(u);
        const q = add(p, polar(dist, a));
        if (i < 4) {
            const r = (2.5 + 2.5 * hash(i, 13)) * (1 + 0.6 * u);
            const a0 = hash(i, 14) * TAU + u * 3;
            items.push(<path key={i} d={arcD(r, a0, a0 + 3.6, q)} fill="none" stroke={i % 2 ? WIND_GRAY : c.primary} strokeWidth={0.7} opacity={f2((1 - u) * 0.9)} />);
        } else {
            items.push(<circle key={i} cx={f1(q[0])} cy={f1(q[1])} r={f1(0.7 + hash(i, 15))} fill={windColor(hash(i, 16), c)} opacity={f2((1 - u) * 0.9)} />);
        }
    }
    return <g key={key}>{items}</g>;
}

/** A blade landing: a quick flash ring, a thin cut across the body and air shoved past it. */
function windImpact(p: Vec, dir: Vec, age: number, c: FxColors, key: string): ReactNode {
    const life = 0.38;
    if (age < 0 || age > life) return null;
    const u = age / life;
    const n = perp(dir);
    const cutA = add(p, mul(n, -9));
    const cutB = add(p, mul(n, 9));
    const bow = add(p, mul(dir, 4));
    const streaks = [-5, 0, 5].map((o, i) => {
        const base = add(add(p, mul(n, o)), mul(dir, 9 + 14 * easeOut(u)));
        const tail = add(base, mul(dir, -7));
        return <line key={i} x1={f1(tail[0])} y1={f1(tail[1])} x2={f1(base[0])} y2={f1(base[1])} stroke={i === 1 ? c.primary : WIND_GRAY} strokeWidth={0.8} opacity={f2((1 - u) * 0.85)} />;
    });
    return (
        <g key={key}>
            <circle cx={f1(p[0])} cy={f1(p[1])} r={f1(5 + 10 * easeOut(u))} fill="none" stroke={c.light} strokeWidth={f2(1.6 * (1 - u) + 0.3)} opacity={f2(1 - u)} />
            <path d={`M ${f1(cutA[0])} ${f1(cutA[1])} Q ${f1(bow[0])} ${f1(bow[1])} ${f1(cutB[0])} ${f1(cutB[1])}`} fill="none" stroke={c.light} strokeWidth={1.2} strokeLinecap="round" opacity={f2((1 - u) ** 0.6)} />
            {streaks}
        </g>
    );
}

// ---------------------------------------------------------------------------
// The smear: one tapered band along any curve (melee cuts, chasing crescents)
// ---------------------------------------------------------------------------

/** Width along a cut, tail (0) to head (1): needle-thin tail, fullest near the head, a rounded front. */
const smearTaper = (v: number) => Math.sin(Math.PI * v ** 2.2 * 0.86);

/**
 * A wind-blade smear between `uTail` and `uHead` along `curve`, `w` at its widest. `outBias` is the
 * share of the width on the `normal` side (1 = all outward, 0.5 = centred). The outer edge is the bright
 * blade edge; two thin streaks inside give it the grain of moving air.
 */
function smear(curve: (u: number) => Vec, normal: (u: number) => Vec, uTail: number, uHead: number, w: number, outBias: number, c: FxColors, alpha: number, key: string): ReactNode {
    if (uHead - uTail < 0.004 || alpha <= 0.01) return null;
    const N = 28;
    const outer: Vec[] = [];
    const inner: Vec[] = [];
    const halo: Vec[] = [];
    const haloIn: Vec[] = [];
    const streakA: Vec[] = [];
    const streakB: Vec[] = [];
    for (let i = 0; i <= N; i++) {
        const v = i / N;
        const u = lerp(uTail, uHead, v);
        const p = curve(u);
        const n = normal(u);
        const wv = w * smearTaper(v);
        outer.push(add(p, mul(n, wv * outBias)));
        inner.push(add(p, mul(n, -wv * (1 - outBias))));
        halo.push(add(p, mul(n, wv * outBias + wv * 0.35)));
        haloIn.push(add(p, mul(n, -wv * (1 - outBias) - wv * 0.25)));
        if (v > 0.3) {
            streakA.push(add(p, mul(n, wv * outBias - wv * 0.42)));
            streakB.push(add(p, mul(n, wv * outBias - wv * 0.72)));
        }
    }
    return (
        <g key={key} opacity={f2(alpha)}>
            <polygon points={pts([...halo, ...haloIn.reverse()])} fill={c.primary} opacity={0.14} />
            <polygon points={pts([...outer, ...[...inner].reverse()])} fill={c.primary} opacity={0.6} />
            <polyline points={pts(streakA)} fill="none" stroke={WIND_GRAY} strokeWidth={0.6} opacity={0.8} />
            <polyline points={pts(streakB)} fill="none" stroke={c.light} strokeWidth={0.5} opacity={0.55} />
            <polyline points={pts(outer)} fill="none" stroke={c.light} strokeWidth={1.1} strokeLinecap="round" />
        </g>
    );
}

// ---------------------------------------------------------------------------
// Projectiles
// ---------------------------------------------------------------------------

interface Shot {
    from: Vec;
    to: Vec;
    t0: number;
    flight: number;
    /** True when it lands on an enemy; false when it breaks up at the end of its range. */
    hit: boolean;
}

/** One blade's flight path inside a shot. */
interface BladePath {
    track: Track;
    look: BladeLook;
    /** The disc's spin (radians a second), for the whirling edge. */
    spin?: number;
}

const CRESCENT_LOOK: BladeLook = { len: 17, bow: 4.2, thick: 2.2, sweep: 2.4 };
const SHEAR_LOOK: BladeLook = { len: 12, bow: 3.4, thick: 1.8, sweep: 2 };
const WHIRL_LOOK: BladeLook = { len: 10, bow: 2.8, thick: 1.6, sweep: 1.8 };

/** How much longer the whirling disc takes over the same distance. */
const WHIRL_SLOWDOWN = 1.3;

function shotFlight(id: WindProjectileId, shot: Shot): number {
    return id === 'whirl' ? shot.flight * WHIRL_SLOWDOWN : shot.flight;
}

/** The blade paths a projectile option flies for one shot: every curve is a quadratic bow off the line. */
function bladePaths(id: WindProjectileId, shot: Shot): BladePath[] {
    const flight = shotFlight(id, shot);
    const d = sub(shot.to, shot.from);
    const n = perp(norm(d));
    const mid = mul(add(shot.from, shot.to), 0.5);
    const along = (bow: number): Track => {
        const ctrl = add(mid, mul(n, vlen(d) * bow));
        return { pos: (s) => bez(shot.from, ctrl, shot.to, clamp01((s - shot.t0) / flight)), t0: shot.t0, t1: shot.t0 + flight };
    };
    if (id === 'crescent') return [{ track: along(-0.17), look: CRESCENT_LOOK }];
    if (id === 'shears') return [{ track: along(-0.36), look: SHEAR_LOOK }, { track: along(0.36), look: SHEAR_LOOK }];
    const spin = 15;
    return [{ track: { ...along(0.14), spin }, look: WHIRL_LOOK, spin }];
}

/** Where a shot's blades are heading as it lands, for the impact and the nudge. */
function shotArrival(id: WindProjectileId, shot: Shot): { t: number; dir: Vec } {
    const paths = bladePaths(id, shot);
    const t = paths[0].track.t1;
    const dir = norm(paths.reduce<Vec>((acc, bp) => add(acc, trackFrame(bp.track, t - 0.02).dir), [0, 0]));
    return { t, dir };
}

/** A shot in flight: its blades (with fading after-images), their particles, and the landing. */
function drawShot(id: WindProjectileId, shot: Shot, now: number, c: FxColors, particles: readonly WindParticleId[], key: string): ReactNode {
    const paths = bladePaths(id, shot);
    const nodes: ReactNode[] = [];
    paths.forEach((bp, bi) => {
        const tr = bp.track;
        nodes.push(emit(particles, tr, now, c, { key: `${key}e${bi}`, spread: 3.5 }));
        if (now < tr.t0 || now > tr.t1) return;
        const progress = (now - tr.t0) / (tr.t1 - tr.t0);
        const grow = 0.5 + 0.5 * easeOut((now - tr.t0) / 0.09);
        const fadeOut = shot.hit ? 1 : 1 - clamp01((progress - 0.72) / 0.28) * 0.75;
        // After-images trail a flying blade; a spinning disc draws only itself (its ghosts would smear into a blur).
        (bp.spin ? [0] : [0.06, 0.03, 0]).forEach((lag, gi, lags) => {
            const s = Math.max(tr.t0, now - lag);
            const fr = trackFrame(tr, s);
            const ghost = gi === lags.length - 1 ? 1 : gi === lags.length - 2 ? 0.22 : 0.08;
            const angle = Math.atan2(fr.dir[1], fr.dir[0]);
            if (bp.spin) {
                const centre = fr.p;
                const spinA = s * bp.spin;
                nodes.push(
                    <g key={`${key}b${bi}g${gi}`} opacity={f2(ghost * fadeOut)}>
                        <circle cx={f1(centre[0])} cy={f1(centre[1])} r={f1(7.5 * grow)} fill="none" stroke={WIND_GRAY} strokeWidth={0.6} opacity={0.45} />
                        {[0, 1, 2].map((j) => {
                            const a = spinA + (j * TAU) / 3;
                            return <Blade key={j} p={add(centre, polar(5.4 * grow, a))} angle={a + Math.PI / 2} look={bp.look} c={c} scale={grow} />;
                        })}
                    </g>,
                );
            } else {
                nodes.push(<Blade key={`${key}b${bi}g${gi}`} p={fr.p} angle={angle} look={bp.look} c={c} opacity={ghost * fadeOut} scale={grow} />);
            }
        });
    });
    const arrive = shotArrival(id, shot);
    const age = now - arrive.t;
    if (age >= 0) {
        nodes.push(shot.hit ? windImpact(shot.to, arrive.dir, age, c, `${key}hit`) : windBurst(shot.to, arrive.dir, age, c, `${key}burst`));
        if (shot.hit && id === 'shears' && age < 0.3) {
            const u = age / 0.3;
            const n = perp(arrive.dir);
            const arm = (sign: number) => {
                const a = add(shot.to, mul(add(mul(arrive.dir, 1), mul(n, sign)), 8 * (0.6 + 0.4 * u)));
                const b = add(shot.to, mul(add(mul(arrive.dir, -1), mul(n, -sign)), 8 * (0.6 + 0.4 * u)));
                return <line key={sign} x1={f1(a[0])} y1={f1(a[1])} x2={f1(b[0])} y2={f1(b[1])} stroke={c.light} strokeWidth={1.3} strokeLinecap="round" opacity={f2(1 - u)} />;
            };
            nodes.push(<g key={`${key}x`}>{[arm(1), arm(-1)]}</g>);
        }
    }
    return <g key={key}>{nodes}</g>;
}

/** The quick flick of the caster's hand just before a throw: a small smear round the aim. */
function castFlick(p: Vec, aim: number, t0: number, now: number, c: FxColors, key: string): ReactNode {
    const start = t0 - 0.16;
    const pr = (now - start) / 0.16;
    if (pr < 0 || pr > 1.8) return null;
    const a0 = aim - 75 * DEG;
    const a1 = aim + 45 * DEG;
    const head = easeOut(Math.min(pr, 1));
    const tail = easeInOut(clamp01((pr - 0.2) / 1.4));
    return smear(
        (u) => add(p, polar(12, lerp(a0, a1, u))),
        (u) => polar(1, lerp(a0, a1, u)),
        tail,
        head,
        4.5,
        0.3,
        c,
        pr <= 1 ? 1 : 1 - (pr - 1) / 0.8,
        key,
    );
}

/** A nudge: the shove eases in over a moment and stays. */
const NUDGE_PX = 7;
const nudgeAt = (dir: Vec, age: number): Vec => (age < 0 ? [0, 0] : mul(dir, NUDGE_PX * easeOut(age / 0.2)));

// ---------------------------------------------------------------------------
// Melee: swings as data
// ---------------------------------------------------------------------------

/**
 * One cut, in the caster's frame (caster at the origin, facing up: -y). `beat` groups cuts thrown
 * together (the loadout plays beat 0). Arc angles are degrees, -90 = straight ahead, increasing
 * clockwise. `push` weighs an arc's nudge between outward (radial) and along the sweep (tangential).
 */
type Swing = {
    beat: number;
    t0: number;
    dur: number;
    w: number;
    /** Seconds a thin scar of the cut's path stays after it, so quick cuts (an X) read as a shape. */
    scar?: number;
} & (
    | { kind: 'arc'; a0: number; a1: number; r: number; maxSpan: number; push: [number, number] }
    | { kind: 'line'; p0: Vec; p1: Vec; bow: number }
);

const MELEE_SWINGS: Record<WindMeleeId, readonly Swing[]> = {
    arc: [
        { beat: 0, kind: 'arc', t0: 0.6, dur: 0.2, a0: -168, a1: -12, r: 46, w: 16, maxSpan: 150, push: [0.75, 0.55] },
        { beat: 1, kind: 'arc', t0: 2.0, dur: 0.2, a0: -12, a1: -168, r: 46, w: 16, maxSpan: 150, push: [0.75, 0.55] },
    ],
    cross: [
        { beat: 0, kind: 'line', t0: 0.6, dur: 0.13, w: 8, scar: 0.5, p0: [-34, -14], p1: [40, -74], bow: 7 },
        { beat: 0, kind: 'line', t0: 0.82, dur: 0.13, w: 8, scar: 0.5, p0: [34, -14], p1: [-40, -74], bow: -7 },
        { beat: 1, kind: 'line', t0: 2.0, dur: 0.13, w: 8, scar: 0.5, p0: [-34, -14], p1: [40, -74], bow: 7 },
        { beat: 1, kind: 'line', t0: 2.22, dur: 0.13, w: 8, scar: 0.5, p0: [34, -14], p1: [-40, -74], bow: -7 },
    ],
    cyclone: [
        { beat: 0, kind: 'arc', t0: 0.7, dur: 0.38, a0: -90, a1: 330, r: 40, w: 14, maxSpan: 300, push: [1, 0.2] },
        { beat: 1, kind: 'arc', t0: 2.1, dur: 0.38, a0: -90, a1: 330, r: 40, w: 14, maxSpan: 300, push: [1, 0.2] },
    ],
};

/** Enemies for each melee scene, in the caster's frame. */
const MELEE_ENEMIES: Record<WindMeleeId, readonly Vec[]> = {
    arc: [
        [-30, -38],
        [32, -34],
    ],
    cross: [[0, -44]],
    cyclone: [
        [0, -36],
        [31, 18],
        [-31, 18],
    ],
};

const SWING_FADE = 0.3;

function swingCurve(sw: Swing): { curve: (u: number) => Vec; normal: (u: number) => Vec; outBias: number } {
    if (sw.kind === 'arc') {
        const a = (u: number) => lerp(sw.a0, sw.a1, u) * DEG;
        return { curve: (u) => polar(sw.r, a(u)), normal: (u) => polar(1, a(u)), outBias: 0.3 };
    }
    const ctrl = add(mul(add(sw.p0, sw.p1), 0.5), mul(perp(norm(sub(sw.p1, sw.p0))), sw.bow));
    return {
        curve: (u) => bez(sw.p0, ctrl, sw.p1, u),
        normal: (u) => {
            const d = sub(bez(sw.p0, ctrl, sw.p1, Math.min(1, u + 0.01)), bez(sw.p0, ctrl, sw.p1, Math.max(0, u - 0.01)));
            return perp(norm(d));
        },
        outBias: 0.5,
    };
}

/** The track of a cut's leading point, for its particles. */
function swingTrack(sw: Swing): Track {
    const { curve } = swingCurve(sw);
    return { pos: (s) => curve(easeOut((s - sw.t0) / sw.dur)), t0: sw.t0, t1: sw.t0 + sw.dur };
}

/** When a cut reaches a point, and which way it shoves it; null when the point is out of its reach. */
function swingHit(sw: Swing, e: Vec): { t: number; dir: Vec } | null {
    if (sw.kind === 'arc') {
        if (Math.abs(vlen(e) - sw.r) > sw.w + 10) return null;
        const phi = Math.atan2(e[1], e[0]) / DEG;
        const span = sw.a1 - sw.a0;
        let x = -1;
        for (let k = -2; k <= 2; k++) {
            const xx = (phi + 360 * k - sw.a0) / span;
            if (xx >= 0 && xx <= 1 && (x < 0 || xx < x)) x = xx;
        }
        if (x < 0) return null;
        const radial = norm(e);
        const tangent = mul(perp(radial), Math.sign(span));
        return { t: sw.t0 + easeOutInv(x) * sw.dur, dir: norm(add(mul(radial, sw.push[0]), mul(tangent, sw.push[1]))) };
    }
    const d = sub(sw.p1, sw.p0);
    const u = clamp01((sub(e, sw.p0)[0] * d[0] + sub(e, sw.p0)[1] * d[1]) / (d[0] * d[0] + d[1] * d[1]));
    const { curve } = swingCurve(sw);
    if (vlen(sub(curve(u), e)) > sw.w + 12) return null;
    return { t: sw.t0 + easeOutInv(u) * sw.dur, dir: norm(d) };
}

/** A cut at `now`: its smear, the faint guide that shows where it will land, and nothing once faded. */
function drawSwing(sw: Swing, now: number, c: FxColors, key: string): ReactNode {
    const { curve, normal, outBias } = swingCurve(sw);
    const nodes: ReactNode[] = [];
    const pre = (now - (sw.t0 - 0.32)) / 0.32;
    if (pre >= 0 && pre < 1) {
        const guide: Vec[] = Array.from({ length: 25 }, (_, i) => curve(i / 24));
        nodes.push(<polyline key="guide" points={pts(guide)} fill="none" stroke={WIND_GRAY} strokeWidth={0.6} strokeDasharray="2 4" opacity={f2(easeOut(pre) * 0.35)} />);
    }
    const scarAge = now - (sw.t0 + sw.dur);
    if (sw.scar && scarAge >= 0 && scarAge < sw.scar) {
        const line: Vec[] = Array.from({ length: 25 }, (_, i) => curve(i / 24));
        nodes.push(<polyline key="scar" points={pts(line)} fill="none" stroke={c.light} strokeWidth={0.8} strokeLinecap="round" opacity={f2((1 - scarAge / sw.scar) * 0.7)} />);
    }
    const p = (now - sw.t0) / sw.dur;
    if (p >= 0 && now <= sw.t0 + sw.dur + SWING_FADE) {
        const head = easeOut(Math.min(p, 1));
        let tail = easeInOut(clamp01((p - 0.2) / 1.15));
        if (sw.kind === 'arc') tail = Math.max(tail, head - sw.maxSpan / Math.abs(sw.a1 - sw.a0));
        const alpha = p <= 1 ? 1 : 1 - (now - sw.t0 - sw.dur) / SWING_FADE;
        nodes.push(smear(curve, normal, tail, head, sw.w, outBias, c, alpha, 'smear'));
    }
    return <g key={key}>{nodes}</g>;
}

/**
 * A melee option at `now`, in the caster's frame: enemies (nudged by every cut that reached them), the
 * cuts, their particles and the hits. `beats` limits which cuts play; `reset` (0..1) eases the enemies
 * back to where they started for the next loop.
 */
function drawMelee(id: WindMeleeId, now: number, c: FxColors, particles: readonly WindParticleId[], enemies: readonly Vec[], key: string, beats?: readonly number[], reset = 0): ReactNode {
    const swings = MELEE_SWINGS[id].filter((sw) => !beats || beats.includes(sw.beat));
    const enemyNodes: ReactNode[] = [];
    const hitNodes: ReactNode[] = [];
    enemies.forEach((e, ei) => {
        let off: Vec = [0, 0];
        let flash = 0;
        swings.forEach((sw, si) => {
            const hit = swingHit(sw, add(e, off));
            if (!hit) return;
            const age = now - hit.t;
            if (age >= 0) {
                hitNodes.push(windImpact(add(e, off), hit.dir, age, c, `${key}h${ei}-${si}`));
                if (age < 0.25) flash = Math.max(flash, 1 - age / 0.25);
            }
            off = add(off, nudgeAt(hit.dir, age));
        });
        enemyNodes.push(<Enemy key={`${key}en${ei}`} p={add(e, mul(off, 1 - reset))} flash={flash} />);
    });
    return (
        <g key={key}>
            {enemyNodes}
            {swings.map((sw, si) => emit(particles, swingTrack(sw), now, c, { key: `${key}e${si}`, spread: sw.w * 0.45 }))}
            {swings.map((sw, si) => drawSwing(sw, now, c, `${key}s${si}`))}
            {hitNodes}
        </g>
    );
}

// ---------------------------------------------------------------------------
// Spell-circle layers
// ---------------------------------------------------------------------------

/** One frame of one cast, as every layer sees it. */
interface Frame {
    /** Seconds, continuous (turning, orbiting). */
    t: number;
    /** Seconds, frozen at the cast once it lands (bodies that fly off from where they were). */
    tc: number;
    /** 0..1 over the charge; 1 after the cast. */
    charge: number;
    /** 0 while charging; 0..1 over the linger after the cast. */
    linger: number;
    /** 0..1 as the circle opens over the start of the charge. */
    open: number;
    /** Intensity 0..1. */
    I: number;
    /** `a` at intensity 0 blended to `b` at intensity 1. */
    L: (a: number, b: number) => number;
    c: FxColors;
    uid: string;
    /** Circle radius and the caster's body radius. */
    R: number;
    CR: number;
}

function makeFrame(t: number, tc: number, charge: number, linger: number, intensity: number, c: FxColors, uid: string, R: number): Frame {
    const I = clamp01(intensity);
    return { t, tc, charge, linger, open: easeOut(charge / 0.3), I, L: (a, b) => a + (b - a) * I, c, uid, R, CR: R * VORTEX_PLAYER_SHARE };
}

/** The circle loop: charge, cast, linger, gap (null in the gap). */
function circleFrameAt(seconds: number, intensity: number, c: FxColors, uid: string, R: number): Frame | null {
    const u = loopTime(seconds);
    if (u >= CHARGE_S + LINGER_S) return null;
    const charging = u < CHARGE_S;
    return makeFrame(seconds, charging ? seconds : seconds - (u - CHARGE_S), charging ? u / CHARGE_S : 1, charging ? 0 : (u - CHARGE_S) / LINGER_S, intensity, c, uid, R);
}

interface LayerOut {
    /** Under the caster's body. */
    ground?: ReactNode;
    /** Over it. */
    over?: ReactNode;
}

/** 1. Breeze rings: broken current lines circling at different speeds, alternate ways round. */
function breeze(f: Frame): LayerOut {
    const { L, c, R } = f;
    const win = easeOut(f.linger);
    const rings = counted(L(2, 5));
    return {
        ground: (
            <g key="breeze">
                {Array.from({ length: rings.n }, (_, i) => {
                    const rr = R * (0.52 + 0.13 * i) * (1 + 0.35 * win);
                    const circ = TAU * rr;
                    const d1 = 0.13 + 0.05 * hash(i, 1);
                    const pattern = [d1, 0.05, 0.06, 0.5 - d1 - 0.11].map((x) => f1(x * circ)).join(' ');
                    const appear = easeOut((f.charge - i * 0.08) / 0.35);
                    const speed = (i % 2 ? -1 : 1) * L(30, 110) * (1 + 0.25 * i) * (1 + 2 * win);
                    return (
                        <circle
                            key={i}
                            r={f1(rr)}
                            fill="none"
                            stroke={i % 2 ? WIND_GRAY : c.primary}
                            strokeWidth={f2(L(0.7, 1.3))}
                            strokeLinecap="round"
                            strokeDasharray={pattern}
                            transform={`rotate(${f1(f.t * speed + i * 47)})`}
                            opacity={f2(L(0.45, 0.9) * appear * rings.alpha(i) * (1 - win))}
                        />
                    );
                })}
            </g>
        ),
    };
}

/** 2. Outward spiral: thin arms unwinding out of the caster, the dashes flowing outward along them. */
function spiral(f: Frame): LayerOut {
    const { L, c, R, CR } = f;
    const win = easeOut(f.linger);
    const arms = counted(L(3, 8));
    const rot = f.t * L(0.6, 1.4);
    return {
        ground: (
            <g key="spiral">
                {Array.from({ length: arms.n }, (_, i) => {
                    const slot = (SPREAD_8[i] * TAU) / 8;
                    const reach = lerp(CR * 1.1, R * L(0.85, 1.15), f.open) * (1 + 0.5 * win);
                    const line: Vec[] = Array.from({ length: 16 }, (_, k) => {
                        const r = lerp(CR * 1.05, reach, k / 15);
                        return polar(r, slot + rot + 1.8 * (r / R));
                    });
                    return (
                        <polyline
                            key={i}
                            points={pts(line)}
                            fill="none"
                            stroke={i % 2 ? WIND_GRAY : c.primary}
                            strokeWidth={f2(L(0.7, 1.2))}
                            strokeLinecap="round"
                            strokeDasharray="6 6"
                            strokeDashoffset={f1(-f.t * L(25, 60) * (1 + 2 * win))}
                            opacity={f2(L(0.5, 0.9) * arms.alpha(i) * (1 - win))}
                        />
                    );
                })}
            </g>
        ),
    };
}

/** 3. Orbiting motes: dots and pixels on tilted orbits, drawn in as the charge opens, flung off at the cast. */
function motes(f: Frame): LayerOut {
    const { L, c, R } = f;
    const win = easeOut(f.linger);
    const many = counted(L(8, 32));
    const at = (i: number, t: number, rr: number): Vec => {
        const ratio = 0.55 + 0.45 * hash(i, 2);
        const tilt = hash(i, 3) * Math.PI;
        const dir = hash(i, 4) < 0.8 ? 1 : -1;
        const w = dir * (0.7 + 1.4 * hash(i, 5)) * L(1, 2.2);
        const th = hash(i, 6) * TAU + w * t;
        const x = Math.cos(th) * rr;
        const y = Math.sin(th) * rr * ratio;
        return [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
    };
    return {
        over: (
            <g key="motes">
                {Array.from({ length: many.n }, (_, i) => {
                    const rr = R * (0.42 + 0.62 * hash(i, 1)) * (1 + 0.6 * (1 - f.open));
                    const t = f.linger > 0 ? f.tc : f.t;
                    let p = at(i, t, rr);
                    const prev = at(i, t - 0.09, rr);
                    if (f.linger > 0) {
                        const tangent = norm(sub(p, prev));
                        p = add(add(p, mul(tangent, 45 * win)), mul(norm(p), 20 * win));
                    }
                    const alpha = many.alpha(i) * (1 - win) * L(0.7, 1);
                    const color = windColor(hash(i, 7), c);
                    const size = 0.8 + 1.0 * hash(i, 9);
                    return (
                        <g key={i} opacity={f2(alpha)}>
                            {f.linger === 0 && <line x1={f1(prev[0])} y1={f1(prev[1])} x2={f1(p[0])} y2={f1(p[1])} stroke={color} strokeWidth={0.6} opacity={0.5} />}
                            {hash(i, 8) < 0.4 ? (
                                <rect x={f1(p[0] - size)} y={f1(p[1] - size)} width={f1(size * 2)} height={f1(size * 2)} fill={color} />
                            ) : (
                                <circle cx={f1(p[0])} cy={f1(p[1])} r={f1(size)} fill={color} />
                            )}
                        </g>
                    );
                })}
            </g>
        ),
    };
}

/** 4. Blade glyphs: crescent blades standing round a ring like a turbine; they fly outward at the cast. */
function glyphs(f: Frame): LayerOut {
    const { L, c, R } = f;
    const win = easeOut(f.linger);
    const ringR = R * 0.8;
    const circ = TAU * ringR;
    const drawn = easeOut(f.charge / 0.45);
    const blades = counted(L(4, 8));
    const rot = f.t * L(40, 90) * DEG;
    const inner = clamp01((f.I - 0.35) / 0.4);
    const look: BladeLook = { len: L(10, 15), bow: 3, thick: 1.6, sweep: 2 };
    return {
        ground: (
            <g key="glyphs-ring" opacity={f2(1 - win)}>
                <circle
                    r={f1(ringR * (1 + 0.15 * win))}
                    fill="none"
                    stroke={win > 0 ? c.light : c.primary}
                    strokeWidth={f2(L(0.8, 1.4) * (1 + 1.5 * win))}
                    strokeDasharray={`${f1(circ * drawn)} ${f1(circ)}`}
                    transform="rotate(-90)"
                    opacity={f2(L(0.45, 0.8))}
                />
                {inner > 0 && <circle r={f1(R * 0.6)} fill="none" stroke={WIND_GRAY} strokeWidth={0.7} strokeDasharray="3 4" transform={`rotate(${f1(-f.t * 30)})`} opacity={f2(inner * 0.6 * f.open)} />}
            </g>
        ),
        over: (
            <g key="glyphs-blades">
                {Array.from({ length: blades.n }, (_, i) => {
                    const a = (SPREAD_8[i] * TAU) / 8 + (f.linger > 0 ? f.tc * L(40, 90) * DEG : rot);
                    const appear = easeOut((f.charge - 0.3 - i * 0.06) / 0.2);
                    const p = polar(ringR * (1 + 0.7 * win), a);
                    return <Blade key={i} p={p} angle={a + Math.PI / 2 + win * Math.PI} look={look} c={c} opacity={appear * blades.alpha(i) * (1 - win)} />;
                })}
            </g>
        ),
    };
}

/** 5. Chasing crescents: big crescents chasing each other round the rim, flung wide at the cast. */
function chase(f: Frame): LayerOut {
    const { L, c, R } = f;
    const win = easeOut(f.linger);
    const many = counted(L(2, 4));
    const order = [0, 2, 1, 3];
    const speed = L(140, 260) * DEG;
    const head0 = f.linger > 0 ? f.tc * speed + (f.t - f.tc) * speed * 2.5 : f.t * speed;
    const r = R * 0.93 * (1 + 0.3 * win);
    const span = L(55, 95) * DEG * f.open;
    return {
        over: (
            <g key="chase">
                {Array.from({ length: many.n }, (_, i) => {
                    const head = head0 + (order[i] * TAU) / 4;
                    return smear(
                        (u) => polar(r, head - span * (1 - u)),
                        (u) => polar(1, head - span * (1 - u)),
                        0,
                        1,
                        L(6, 11),
                        0.35,
                        c,
                        many.alpha(i) * (1 - win) * f.open,
                        `c${i}`,
                    );
                })}
            </g>
        ),
    };
}

/** 6. Cyclone wall: a band of short fast arcs at the rim, like a tornado seen from above. */
function wall(f: Frame): LayerOut {
    const { L, c, R } = f;
    const win = easeOut(f.linger);
    const many = counted(L(18, 64));
    const band = L(0.1, 0.3);
    return {
        ground: (
            <g key="wall" opacity={f2(f.open * (1 - win))}>
                <circle r={f1(R * (0.8 + band / 2) * (1 + 0.4 * win))} fill="none" stroke={c.primary} strokeWidth={f1(R * band)} opacity={0.08} />
                {Array.from({ length: many.n }, (_, i) => {
                    const rr = R * (0.78 + band * hash(i, 1)) * (1 + 0.4 * win);
                    const len = (10 + 18 * hash(i, 2)) * DEG;
                    const w = L(140, 260) * (0.75 + 0.5 * hash(i, 3)) * DEG * (1 + win);
                    const a0 = hash(i, 4) * TAU + w * f.t;
                    return (
                        <path
                            key={i}
                            d={arcD(rr, a0, a0 + len)}
                            fill="none"
                            stroke={i % 3 === 0 ? c.primary : i % 3 === 1 ? WIND_GRAY : c.light}
                            strokeWidth={f2(0.55 + 0.55 * hash(i, 5))}
                            strokeLinecap="round"
                            opacity={f2(many.alpha(i) * (0.35 + 0.55 * hash(i, 6)))}
                        />
                    );
                })}
            </g>
        ),
    };
}

/** 7. Compass rose: four blade points (four more grow in with intensity) turning slowly; they shoot long at the cast. */
function compass(f: Frame): LayerOut {
    const { L, c, R, CR } = f;
    const win = easeOut(f.linger);
    const rot = f.t * L(8, 16) * DEG;
    const kite = (a: number, len: number, half: number, key: string, color: string, alpha: number) => {
        const r0 = CR * 1.15;
        const tip = polar(len, a);
        const shape = [polar(r0, a - half), tip, polar(r0, a + half), polar(r0 * 0.85, a)];
        return (
            <g key={key} opacity={f2(alpha)}>
                <polygon points={pts(shape)} fill={color} fillOpacity={0.16} stroke={color} strokeWidth={0.9} strokeLinejoin="round" />
                <line x1={f1(Math.cos(a) * r0)} y1={f1(Math.sin(a) * r0)} x2={f1(tip[0])} y2={f1(tip[1])} stroke={win > 0 ? '#ffffff' : c.light} strokeWidth={0.6} />
            </g>
        );
    };
    const mainLen = lerp(CR * 1.2, R * L(0.85, 1.15), f.open) * (1 + 0.45 * win);
    const minorLen = lerp(CR * 1.2, R * 0.72, clamp01(f.I / 0.6) * f.open) * (1 + 0.45 * win);
    const rose = clamp01((f.I - 0.4) / 0.4);
    return {
        ground: (
            <g key="compass" opacity={f2(1 - win)}>
                <circle r={f1(R * 0.66)} fill="none" stroke={WIND_GRAY} strokeWidth={0.7} opacity={f2(0.4 * f.open)} />
                {rose > 0 && Array.from({ length: 8 }, (_, i) => kite(-rot * 1.5 + ((i + 0.5) * TAU) / 8, R * 0.5, 0.09, `r${i}`, WIND_GRAY, rose * 0.7 * f.open))}
                {f.I > 0.02 && Array.from({ length: 4 }, (_, i) => kite(rot + ((i + 0.5) * TAU) / 4, minorLen, 0.12, `m${i}`, WIND_GRAY, clamp01(f.I / 0.2) * 0.85))}
                {Array.from({ length: 4 }, (_, i) => kite(rot + (i * TAU) / 4, mainLen, 0.16, `M${i}`, c.primary, 0.95))}
            </g>
        ),
    };
}

/** 8. Pressure pulse: thin broken rings of air ripple outward; the cast is a push ring with air shoved before it. */
function pulse(f: Frame): LayerOut {
    const { L, c, R, CR } = f;
    const period = L(1.1, 0.45);
    const life = 1.2;
    const rings: ReactNode[] = [];
    const last = Math.floor(f.tc / period);
    for (let k = Math.floor((f.t - life) / period); k <= last; k++) {
        const age = f.t - k * period;
        const u = age / life;
        if (u < 0 || u > 1) continue;
        const rr = lerp(CR * 1.1, R * 1.05, easeOut(u));
        const circ = TAU * rr;
        rings.push(
            <circle
                key={k}
                r={f1(rr)}
                fill="none"
                stroke={k % 2 ? WIND_GRAY : c.primary}
                strokeWidth={f2((1 - u) * L(0.9, 1.6) + 0.3)}
                strokeDasharray={[0.3, 0.04, 0.12, 0.04].map((x) => f1(x * circ)).join(' ')}
                transform={`rotate(${f1(hash(k, 1) * 360)})`}
                opacity={f2((1 - u) * L(0.45, 0.85) * f.open)}
            />,
        );
    }
    let push: ReactNode = null;
    if (f.linger > 0) {
        const u = f.linger;
        const rr = lerp(CR, R * L(1.15, 1.5), easeOut(u));
        const streaks = counted(L(8, 16));
        push = (
            <g key="push" opacity={f2(1 - u)}>
                <circle r={f1(rr)} fill="none" stroke={c.primary} strokeWidth={f1(L(5, 10))} opacity={0.18} />
                <circle r={f1(rr)} fill="none" stroke={c.light} strokeWidth={f2(L(2, 5) * (1 - u) + 0.5)} />
                {Array.from({ length: streaks.n }, (_, i) => {
                    const a = (i / streaks.n) * TAU + hash(i, 2) * 0.3;
                    const p0 = polar(rr - 9, a);
                    const p1 = polar(rr + 2, a);
                    return <line key={i} x1={f1(p0[0])} y1={f1(p0[1])} x2={f1(p1[0])} y2={f1(p1[1])} stroke={WIND_GRAY} strokeWidth={0.8} opacity={f2(streaks.alpha(i) * 0.8)} />;
                })}
            </g>
        );
    }
    return { ground: <g key="pulse">{rings}</g>, over: push };
}

const CIRCLE_LAYERS: Record<WindCircleLayerId, (f: Frame) => LayerOut> = { breeze, spiral, motes, glyphs, chase, wall, compass, pulse };

/** The circle's layers round a caster at the origin: ground layers, then the body, then the over layers. */
function circleBody(layers: readonly WindCircleLayerId[], f: Frame | null, caster: ReactNode): ReactNode {
    const outs = f ? layers.map((id) => CIRCLE_LAYERS[id](f)) : [];
    return (
        <>
            {outs.map((o, i) => (
                <g key={`g${i}`}>{o.ground}</g>
            ))}
            {caster}
            {outs.map((o, i) => (
                <g key={`o${i}`}>{o.over}</g>
            ))}
        </>
    );
}

// ---------------------------------------------------------------------------
// The particle scene's running path
// ---------------------------------------------------------------------------

/** Waypoints of a closed run: a straight along the bottom, a tight right turn, a long diagonal, a sharp hook, a gentle bend home. */
const RUN_WAYPOINTS: readonly Vec[] = [
    [40, 122],
    [95, 122],
    [148, 122],
    [174, 108],
    [170, 84],
    [134, 74],
    [98, 66],
    [66, 52],
    [58, 30],
    [36, 26],
    [22, 48],
    [26, 92],
];

/** The run sampled along a closed Catmull-Rom spline, with cumulative lengths for constant-speed lookup. */
const RUN_SAMPLES: { p: Vec[]; d: number[] } = (() => {
    const P = RUN_WAYPOINTS;
    const n = P.length;
    const p: Vec[] = [];
    for (let i = 0; i < n; i++) {
        const p0 = P[(i - 1 + n) % n];
        const p1 = P[i];
        const p2 = P[(i + 1) % n];
        const p3 = P[(i + 2) % n];
        for (let j = 0; j < 30; j++) {
            const t = j / 30;
            const t2 = t * t;
            const t3 = t2 * t;
            const ax = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
            const ay = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
            p.push([ax, ay]);
        }
    }
    p.push(p[0]);
    const d = [0];
    for (let i = 1; i < p.length; i++) d.push(d[i - 1] + vlen(sub(p[i], p[i - 1])));
    return { p, d };
})();

/** A point on the run at `s` seconds (one lap per loop, constant speed). */
function runAt(s: number): Vec {
    const { p, d } = RUN_SAMPLES;
    const total = d[d.length - 1];
    const target = fract(s / CYCLE_S) * total;
    let lo = 0;
    let hi = d.length - 1;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (d[mid] <= target) lo = mid;
        else hi = mid;
    }
    const t = (target - d[lo]) / Math.max(1e-6, d[hi] - d[lo]);
    return [lerp(p[lo][0], p[hi][0], t), lerp(p[lo][1], p[hi][1], t)];
}

/** Seconds of history the run starts with, so particles are already trailing at time 0 and when scrubbed. */
const RUN_HISTORY = CYCLE_S * 10;

// ---------------------------------------------------------------------------
// Public scene components
// ---------------------------------------------------------------------------

type SceneExtras = { at?: number };

const PROJ_CASTER: Vec = [34, 120];
const PROJ_ENEMY: Vec = [150, 46];
const PROJ_RANGE = 140;
const PROJ_MISS: Vec = add(PROJ_CASTER, polar(PROJ_RANGE, -10 * DEG));

/** One projectile option in a `0 0 200 150` viewBox: the caster low left firing up-right at an enemy. `particles` overrides the option's default trail. */
export function WindProjectileScene(props: FxArtProps & SceneExtras & { projectile: WindProjectileId; particles?: readonly WindParticleId[] }) {
    const { colors: c, background, projectile } = props;
    const uid = useUid('wp');
    const clock = useWindClock();
    const now = loopTime(props.at ?? clock);
    const particles = props.particles ?? WIND_PROJECTILES.find((o) => o.id === projectile)?.defaultParticles ?? [];
    const hitShot: Shot = { from: PROJ_CASTER, to: PROJ_ENEMY, t0: 0.4, flight: 0.62, hit: true };
    const missShot: Shot = { from: PROJ_CASTER, to: PROJ_MISS, t0: 1.85, flight: 0.66, hit: false };
    const arrive = shotArrival(projectile, hitShot);
    const reset = easeInOut((now - 3.1) / 0.45);
    const enemyAt = add(PROJ_ENEMY, mul(nudgeAt(arrive.dir, now - arrive.t), 1 - reset));
    const flash = now >= arrive.t && now < arrive.t + 0.25 ? 1 - (now - arrive.t) / 0.25 : 0;
    const aimAt = now < 1.4 ? PROJ_ENEMY : PROJ_MISS;
    const aim = Math.atan2(aimAt[1] - PROJ_CASTER[1], aimAt[0] - PROJ_CASTER[0]);
    return (
        <g>
            <rect width={200} height={150} fill={ART_BACKGROUNDS[background]} />
            <path d={arcD(PROJ_RANGE, -62 * DEG, 8 * DEG, PROJ_CASTER)} fill="none" stroke={WIND_GRAY} strokeWidth={0.6} strokeDasharray="2 5" opacity={0.22} />
            <Enemy p={enemyAt} flash={flash} />
            <Caster p={PROJ_CASTER} face={aim} />
            {castFlick(PROJ_CASTER, aim, hitShot.t0, now, c, `${uid}f1`)}
            {castFlick(PROJ_CASTER, aim, missShot.t0, now, c, `${uid}f2`)}
            {drawShot(projectile, hitShot, now, c, particles, `${uid}a`)}
            {drawShot(projectile, missShot, now, c, particles, `${uid}b`)}
        </g>
    );
}

/** One melee option in a `0 0 200 150` viewBox: the caster facing up, enemies in reach, nudged by the cut. */
export function WindMeleeScene(props: FxArtProps & SceneExtras & { melee: WindMeleeId; particles?: readonly WindParticleId[] }) {
    const { colors: c, background, melee } = props;
    const uid = useUid('wm');
    const clock = useWindClock();
    const now = loopTime(props.at ?? clock);
    const particles = props.particles ?? WIND_MELEES.find((o) => o.id === melee)?.defaultParticles ?? [];
    const origin: Vec = melee === 'cyclone' ? [100, 80] : [100, 112];
    const reset = easeInOut((now - 3.1) / 0.45);
    return (
        <g>
            <rect width={200} height={150} fill={ART_BACKGROUNDS[background]} />
            <g transform={`translate(${origin[0]} ${origin[1]})`}>
                {drawMelee(melee, now, c, particles, MELEE_ENEMIES[melee], `${uid}m`, undefined, reset)}
                <Caster p={[0, 0]} face={-Math.PI / 2} />
            </g>
        </g>
    );
}

/** The circle tile's radius in its `0 0 180 180` viewBox. */
const CIRCLE_R = 62;

/** A Winddancer spell circle made of `layers`, top-down in a `0 0 180 180` viewBox at `intensity`. */
export function WindCircle(props: FxArtProps & SceneExtras & { layers: readonly WindCircleLayerId[] }) {
    const { colors: c, background, layers, intensity } = props;
    const uid = useUid('wc');
    const clock = useWindClock();
    const f = circleFrameAt(props.at ?? clock, intensity, c, uid, CIRCLE_R);
    const cr = CIRCLE_R * VORTEX_PLAYER_SHARE;
    return (
        <g>
            <rect width={180} height={180} fill={ART_BACKGROUNDS[background]} />
            <g transform="translate(90 90)">
                {circleBody(
                    layers,
                    f,
                    <g key="caster">
                        <circle r={f1(cr)} fill="#334155" stroke="#94a3b8" strokeWidth={1} />
                        <circle r={f1(cr * 0.35)} cy={f1(-cr * 0.45)} fill="#64748b" />
                    </g>,
                )}
            </g>
        </g>
    );
}

/** A unit running a path with straights, a bend and a sharp turn, shedding `particles`, in a `0 0 200 150` viewBox. */
export function WindParticleScene(props: FxArtProps & SceneExtras & { particles: readonly WindParticleId[] }) {
    const { colors: c, background, particles } = props;
    const uid = useUid('wf');
    const clock = useWindClock();
    const now = (props.at ?? clock) + RUN_HISTORY;
    const track: Track = { pos: runAt, t0: 0, t1: Number.POSITIVE_INFINITY };
    const fr = trackFrame({ ...track, t1: now + 1 }, now);
    return (
        <g>
            <rect width={200} height={150} fill={ART_BACKGROUNDS[background]} />
            <polyline points={pts(RUN_SAMPLES.p)} fill="none" stroke={WIND_GRAY} strokeWidth={0.5} strokeDasharray="1 5" opacity={0.18} />
            {emit(particles, track, now, c, { key: `${uid}e`, spread: 5 })}
            <Caster p={fr.p} face={Math.atan2(fr.dir[1], fr.dir[0])} />
        </g>
    );
}

/** Loadout timeline, seconds into the loop. */
const LO = {
    start: [52, 160] as Vec,
    enemyA: [200, 46] as Vec,
    dashCtrl: [168, 196] as Vec,
    dashEnd: [228, 150] as Vec,
    /** Where the caster faces for the cut, and the enemy it cuts, 42 px ahead. */
    face: -55 * DEG,
    circleEnd: 0.9,
    circleLinger: 0.6,
    shotT0: 0.95,
    shotFlight: 0.6,
    dashT0: 1.5,
    dashT1: 2.2,
    meleeT0: 2.3,
    returnT0: 2.95,
    returnT1: 3.5,
    circleR: 38,
};
const LO_ENEMY_B: Vec = add(LO.dashEnd, polar(42, LO.face));

/**
 * Everything at once in a `0 0 320 200` viewBox: the caster charges a circle (`layers`), fires the
 * projectile, dashes in on a curve shedding `particles`, and finishes with the melee cut.
 */
export function WindLoadoutScene(
    props: FxArtProps & SceneExtras & { projectile: WindProjectileId; melee: WindMeleeId; layers: readonly WindCircleLayerId[]; particles: readonly WindParticleId[] },
) {
    const { colors: c, background, projectile, melee, layers, particles, intensity } = props;
    const uid = useUid('wl');
    const clock = useWindClock();
    const now = loopTime(props.at ?? clock);
    const reset = easeInOut((now - LO.returnT0) / (LO.returnT1 - LO.returnT0));

    // The circle: charged at the start, cast as the blade leaves.
    const circleF =
        now < LO.circleEnd + LO.circleLinger
            ? makeFrame(
                  now,
                  Math.min(now, LO.circleEnd),
                  Math.min(1, now / LO.circleEnd),
                  now < LO.circleEnd ? 0 : (now - LO.circleEnd) / LO.circleLinger,
                  intensity,
                  c,
                  `${uid}c`,
                  LO.circleR,
              )
            : null;

    // The shot at enemy A.
    const shot: Shot = { from: LO.start, to: LO.enemyA, t0: LO.shotT0, flight: LO.shotFlight, hit: true };
    const arrive = shotArrival(projectile, shot);
    const enemyA = add(LO.enemyA, mul(nudgeAt(arrive.dir, now - arrive.t), 1 - reset));
    const flashA = now >= arrive.t && now < arrive.t + 0.25 ? 1 - (now - arrive.t) / 0.25 : 0;

    // The dash, then the walk home.
    const dash: Track = { pos: (s) => bez(LO.start, LO.dashCtrl, LO.dashEnd, easeInOut((s - LO.dashT0) / (LO.dashT1 - LO.dashT0))), t0: LO.dashT0, t1: LO.dashT1 };
    let body: Vec;
    let face: number;
    if (now < LO.dashT0) {
        body = LO.start;
        face = Math.atan2(LO.enemyA[1] - LO.start[1], LO.enemyA[0] - LO.start[0]);
    } else if (now < LO.dashT1) {
        const fr = trackFrame(dash, now);
        body = fr.p;
        face = Math.atan2(fr.dir[1], fr.dir[0]);
    } else {
        body = [lerp(LO.dashEnd[0], LO.start[0], reset), lerp(LO.dashEnd[1], LO.start[1], reset)];
        face = LO.face;
    }

    // The cut, in the caster's frame at the dash end (local up = the facing).
    const rot = LO.face / DEG + 90;
    const toLocal = (w: Vec): Vec => {
        const d = sub(w, LO.dashEnd);
        const a = -rot * DEG;
        return [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a)];
    };
    const firstSwing = MELEE_SWINGS[melee].find((sw) => sw.beat === 0)?.t0 ?? 0;
    const meleeNow = now - LO.meleeT0 + firstSwing;
    const meleeVisible = now >= LO.meleeT0 - 0.4;

    const casterNode = <Caster key="caster" p={[0, 0]} face={face} />;
    return (
        <g>
            <rect width={320} height={200} fill={ART_BACKGROUNDS[background]} />
            <path d={`M ${pts([LO.start])} Q ${pts([LO.dashCtrl])} ${pts([LO.dashEnd])}`} fill="none" stroke={WIND_GRAY} strokeWidth={0.5} strokeDasharray="1 5" opacity={0.18} />
            <Enemy p={enemyA} flash={flashA} />
            {!meleeVisible && <Enemy p={LO_ENEMY_B} flash={0} />}
            {meleeVisible && (
                <g transform={`translate(${f1(LO.dashEnd[0])} ${f1(LO.dashEnd[1])}) rotate(${f1(rot)})`}>
                    {drawMelee(melee, meleeNow, c, particles, [toLocal(LO_ENEMY_B)], `${uid}m`, [0], reset)}
                </g>
            )}
            {emit(particles, dash, now, c, { key: `${uid}d`, spread: 5 })}
            {castFlick(LO.start, Math.atan2(LO.enemyA[1] - LO.start[1], LO.enemyA[0] - LO.start[0]), shot.t0, now, c, `${uid}f`)}
            {drawShot(projectile, shot, now, c, particles, `${uid}s`)}
            <g transform={`translate(${f1(body[0])} ${f1(body[1])})`} opacity={f2(now > LO.dashT1 ? 1 - 0.4 * Math.sin(Math.PI * reset) : 1)}>
                {circleF && now < LO.dashT0 ? circleBody(layers, circleF, casterNode) : casterNode}
            </g>
        </g>
    );
}

// ---------------------------------------------------------------------------
// Art pieces for plan `art:` lines
// ---------------------------------------------------------------------------

function piece(id: string, label: string, caption: string, size: readonly [number, number], Render: FxArtPiece['Render'], intensity = false): FxArtPiece {
    Render.displayName = `Wind_${id}`;
    return { id, label, caption, size: [size[0], size[1]], displayWidth: size[0] >= 300 ? 320 : 180, intensity, Render };
}

/**
 * Art ids: `wind-proj-<id>`, `wind-melee-<id>`, `wind-circle-<id>`, `wind-fx-<id>`, `wind-combo-<id>`,
 * `wind-loadout` (the chosen look: crescent, gale arc, Eye of the storm, breeze lines) and
 * `wind-chosen-<projectile>-<melee>` (every kept projectile with every kept cut, in the chosen look).
 */
export const WINDDANCER_ART: FxArtPiece[] = [
    ...WIND_PROJECTILES.map((o) =>
        piece(`wind-proj-${o.id}`, o.name, o.caption, WIND_SCENE_SIZES.projectile, (p: FxArtProps) => <WindProjectileScene {...p} projectile={o.id} />),
    ),
    ...WIND_MELEES.map((o) => piece(`wind-melee-${o.id}`, o.name, o.caption, WIND_SCENE_SIZES.melee, (p: FxArtProps) => <WindMeleeScene {...p} melee={o.id} />)),
    ...WIND_CIRCLE_LAYERS.map((o) =>
        piece(`wind-circle-${o.id}`, o.name, `0: ${o.low}; 1: ${o.high}`, WIND_SCENE_SIZES.circle, (p: FxArtProps) => <WindCircle {...p} layers={[o.id]} />, true),
    ),
    ...WIND_CIRCLE_COMBOS.map((c) =>
        piece(`wind-combo-${c.id}`, `${c.name} (combo)`, c.caption, WIND_SCENE_SIZES.circle, (p: FxArtProps) => <WindCircle {...p} layers={c.layers} />, true),
    ),
    ...WIND_PARTICLES.map((o) => piece(`wind-fx-${o.id}`, o.name, o.caption, WIND_SCENE_SIZES.particles, (p: FxArtProps) => <WindParticleScene {...p} particles={[o.id]} />)),
    piece(
        'wind-loadout',
        'Loadout',
        'circle, blade, curved dash and cut together',
        WIND_SCENE_SIZES.loadout,
        (p: FxArtProps) => <WindLoadoutScene {...p} projectile="crescent" melee="arc" layers={WIND_CHOSEN.layers} particles={WIND_CHOSEN.particles} />,
        true,
    ),
    ...WIND_CHOSEN.projectiles.flatMap((proj) =>
        WIND_CHOSEN.melees.map((melee) => {
            const pName = WIND_PROJECTILES.find((o) => o.id === proj)?.name ?? proj;
            const mName = WIND_MELEES.find((o) => o.id === melee)?.name ?? melee;
            return piece(
                `wind-chosen-${proj}-${melee}`,
                `${pName} + ${mName}`,
                'Eye of the storm, breeze lines',
                WIND_SCENE_SIZES.loadout,
                (p: FxArtProps) => <WindLoadoutScene {...p} projectile={proj} melee={melee} layers={WIND_CHOSEN.layers} particles={WIND_CHOSEN.particles} />,
                true,
            );
        }),
    ),
];
