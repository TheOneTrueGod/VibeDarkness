/**
 * Concept art for Singularity (0907), the Gravity Core micro black hole (plan
 * `docs/ideas/plans/0015_2026-12-07_singularity-look.md`): four looks for the same cast, drawn top-down at
 * battle scale (units are 20 px radius). Each scene plays the whole cast on a loop:
 *
 * 1. **Windup** (0.8 s): the gravity spell circle round the caster while the hole forms in front of them.
 * 2. **Flight** (3.5 s): the hole drifts forward at 55 px/s, its 40 px hole shrinking to 20 px (the chosen Lensed orb uses the game's 14 -> 7 px hitbox, its black core). Every
 *    0.25 s it tugs enemies within 40 px of its edge toward its centre, at most four times each, each tug
 *    weaker (7, 5, 4, 3 px). It hits each enemy it touches once (up to 5).
 * 3. **Collapse**: it winks out.
 *
 * The enemy motion is one small simulation shared by every look, so only the hole's drawing differs.
 * These are Ideas-page previews, not the in-game Pixi painter.
 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { mix, type FxColors } from '../fxColors';
import { ART_BACKGROUNDS, type FxArtPiece, type FxArtProps } from './types';
import { vortexFrame, vortexPresetAt } from '../../../../games/minion_battles/game/spellCircles/gravityVortex';
import { vortexToneHex } from './gravityArt';
import { LENSED_ORB_LOOK, lensedOrbFrame, type LensedOrbTone } from '../../../../games/minion_battles/game/projectiles/projectile_defs/lensedOrb';
import { SINGULARITY_START_RADIUS } from '../../../../games/minion_battles/card_defs/09_gravity_core/gravityConstants';

type Vec = readonly [number, number];

const W = 260;
const H = 340;
const UNIT_R = 20;
const CASTER: Vec = [130, 312];
/** Caster's edge plus the hitbox radius, straight ahead. */
const SPAWN: Vec = [130, 252];
const SPEED = 55;
const LIFE = 3.5;
const R0 = 40;
const R1 = 20;
/** Tug reach beyond the hitbox edge. */
const PULL = 40;
const WINDUP = 0.8;
const COLLAPSE = 0.45;
const REST = 0.8;
const LOOP = WINDUP + LIFE + COLLAPSE + REST;
const PULSE = 0.25;
const TUGS = [7, 5, 4, 3];
const TUG_TIME = 0.2;
const MAX_HITS = 5;
const CIRCLE_R = 48;
const CIRCLE_INTENSITY = 0.35;

/** Where each enemy stands when the loop starts: some in the hole's path, some only inside its pull. */
const ENEMY_START: readonly Vec[] = [
    [104, 198],
    [176, 170],
    [214, 126],
    [50, 110],
    [140, 82],
    [200, 236],
];

const TAU = Math.PI * 2;
const f1 = (n: number) => n.toFixed(1);
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const easeOut = (n: number) => 1 - (1 - n) * (1 - n);
const voidOf = (c: FxColors) => mix(c.shade, '#000000', 0.65);

function hash01(n: number): number {
    let t = (n * 0x9e3779b1) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------
// Shared simulation
// ---------------------------------------------------------------------------

interface Tug {
    at: number;
    dir: Vec;
    amount: number;
}

interface EnemyFrame {
    p: Vec;
    /** Seconds since it was hit (null = not hit yet). */
    hitAge: number | null;
    /** Seconds since its latest tug, and the tug's direction (null = never tugged). */
    tugAge: number | null;
    tugDir: Vec | null;
}

/** The scene at one moment; the hole's look draws from this. */
export interface HoleFrame {
    c: FxColors;
    uid: string;
    /** Seconds since mount (for continuous spin). */
    t: number;
    center: Vec;
    /** Current hitbox radius (grows in during the windup, falls to 0 in the collapse). */
    r: number;
    /** Share of the flight done, 0..1. */
    u: number;
    /** 0..1: how formed the hole is (windup), then 1 in flight. */
    form: number;
    /** 0..1 through the collapse. */
    collapse: number;
    /** Seconds since the latest pulse that tugged someone (null = none yet). */
    pulseAge: number | null;
    /** Enemies tugged on the latest pulse, with the age of that tug. */
    tugs: { p: Vec; age: number }[];
    hits: { p: Vec; age: number }[];
    active: boolean;
}

function holeAt(s: number): { center: Vec; r: number } {
    const k = clamp01(s / LIFE);
    return { center: [SPAWN[0], SPAWN[1] - SPEED * Math.min(s, LIFE)], r: R0 + (R1 - R0) * k };
}

function enemyPos(start: Vec, tugs: readonly Tug[], s: number): Vec {
    let x = start[0];
    let y = start[1];
    for (const tug of tugs) {
        const k = easeOut(clamp01((s - tug.at) / TUG_TIME));
        x += tug.dir[0] * tug.amount * k;
        y += tug.dir[1] * tug.amount * k;
    }
    return [x, y];
}

interface SimState {
    enemies: EnemyFrame[];
    latestPulse: number | null;
    latestTugged: number[];
}

/** Runs the flight from launch up to `s` seconds (cheap: a few hundred steps for six enemies). */
function simulate(s: number): SimState {
    const tugs: Tug[][] = ENEMY_START.map(() => []);
    const hitAt: (number | null)[] = ENEMY_START.map(() => null);
    let hits = 0;
    let latestPulse: number | null = null;
    let latestTugged: number[] = [];
    const end = Math.min(s, LIFE);
    const dt = 1 / 60;
    let nextPulse = 0;
    for (let step = 0; step * dt <= end + 1e-9; step++) {
        const now = step * dt;
        const { center, r } = holeAt(now);
        if (now + 1e-9 >= nextPulse) {
            const tugged: number[] = [];
            ENEMY_START.forEach((start, i) => {
                if (tugs[i].length >= TUGS.length) return;
                const p = enemyPos(start, tugs[i], now);
                const dx = center[0] - p[0];
                const dy = center[1] - p[1];
                const d = Math.hypot(dx, dy);
                if (d < 1 || d - UNIT_R > r + PULL) return;
                tugs[i].push({ at: now, dir: [dx / d, dy / d], amount: Math.min(TUGS[tugs[i].length], d) });
                tugged.push(i);
            });
            if (tugged.length > 0) {
                latestPulse = now;
                latestTugged = tugged;
            }
            nextPulse += PULSE;
        }
        ENEMY_START.forEach((start, i) => {
            if (hitAt[i] !== null || hits >= MAX_HITS) return;
            const p = enemyPos(start, tugs[i], now);
            if (Math.hypot(center[0] - p[0], center[1] - p[1]) < r + UNIT_R) {
                hitAt[i] = now;
                hits++;
            }
        });
    }
    const enemies = ENEMY_START.map((start, i): EnemyFrame => {
        const last = tugs[i][tugs[i].length - 1];
        return {
            p: enemyPos(start, tugs[i], s),
            hitAge: hitAt[i] === null ? null : s - (hitAt[i] as number),
            tugAge: last ? s - last.at : null,
            tugDir: last ? last.dir : null,
        };
    });
    return { enemies, latestPulse, latestTugged };
}

/** Seconds since mount, ticking every animation frame. */
function useAnimationSeconds(): number {
    const [t, setT] = useState(0);
    useEffect(() => {
        let raf = 0;
        const start = performance.now();
        const loop = (now: number) => {
            setT((now - start) / 1000);
            raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(raf);
    }, []);
    return t;
}

// ---------------------------------------------------------------------------
// Shared drawing: caster, windup circle, gathering motes, enemies
// ---------------------------------------------------------------------------

function Caster() {
    return (
        <g transform={`translate(${CASTER[0]} ${CASTER[1]})`}>
            <circle r={UNIT_R} fill="#7c3aed" stroke="#c4b5fd" strokeWidth={1.5} />
            <path d="M -6 -12 L 0 -19 L 6 -12" fill="none" stroke="#ede9fe" strokeWidth={2} strokeLinecap="round" />
        </g>
    );
}

/** The gravity spell circle (the real vortex model) round the caster through the windup. */
function WindupCircle({ c, t, loopT }: { c: FxColors; t: number; loopT: number }) {
    const alpha = loopT < WINDUP ? clamp01(loopT / 0.15) : clamp01(1 - (loopT - WINDUP) / 0.3);
    if (alpha <= 0) return null;
    const preset = vortexPresetAt(CIRCLE_INTENSITY);
    const f = vortexFrame(preset, t, CIRCLE_R, UNIT_R);
    return (
        <g transform={`translate(${CASTER[0]} ${CASTER[1]})`} opacity={alpha}>
            <circle r={CIRCLE_R} fill={c.primary} opacity={f.glow * 0.35} />
            <circle r={CIRCLE_R} fill="none" stroke={c.primary} strokeWidth={preset.rimWidth} opacity={0.7} />
            {f.particles.map((p, i) => (
                <ellipse
                    key={i}
                    rx={f1(p.size * p.stretch)}
                    ry={f1(p.size)}
                    transform={`translate(${f1(p.x)} ${f1(p.y)}) rotate(${f1((p.angle * 180) / Math.PI)})`}
                    fill={vortexToneHex(c, p.tone)}
                    opacity={p.alpha.toFixed(2)}
                />
            ))}
        </g>
    );
}

/** "Focus gravitational disturbances": motes drawn from round the caster into the forming hole. */
function GatheringMotes({ c, loopT }: { c: FxColors; loopT: number }) {
    if (loopT >= WINDUP) return null;
    const out: ReactNode[] = [];
    for (let i = 0; i < 14; i++) {
        const delay = hash01(i * 3 + 1) * 0.45;
        const k = clamp01((loopT - delay) / 0.35);
        if (k <= 0 || k >= 1) continue;
        const a = hash01(i * 3 + 2) * TAU;
        const d0 = 55 + hash01(i * 3 + 3) * 35;
        const d = d0 * (1 - k * k);
        const swirl = a + k * 1.6;
        out.push(
            <circle
                key={i}
                cx={f1(SPAWN[0] + Math.cos(swirl) * d)}
                cy={f1(SPAWN[1] + Math.sin(swirl) * d)}
                r={f1(1.6 * (1 - k * 0.6))}
                fill={i % 3 === 0 ? c.light : c.secondary}
                opacity={(Math.sin(k * Math.PI) * 0.9).toFixed(2)}
            />,
        );
    }
    return <g>{out}</g>;
}

function Enemy({ e, c }: { e: EnemyFrame; c: FxColors }) {
    const flash = e.hitAge !== null && e.hitAge < 0.3 ? 1 - e.hitAge / 0.3 : 0;
    const arrow = e.tugAge !== null && e.tugDir && e.tugAge < 0.35 ? 1 - e.tugAge / 0.35 : 0;
    const ang = e.tugDir ? (Math.atan2(e.tugDir[1], e.tugDir[0]) * 180) / Math.PI : 0;
    return (
        <g transform={`translate(${f1(e.p[0])} ${f1(e.p[1])})`}>
            <circle r={UNIT_R} fill="#4b5563" stroke="#9ca3af" strokeWidth={1.2} />
            {flash > 0 && <circle r={UNIT_R} fill={c.light} opacity={(flash * 0.75).toFixed(2)} />}
            {arrow > 0 && (
                <path
                    d="M 4 -5 L 11 0 L 4 5"
                    transform={`rotate(${f1(ang)}) translate(${UNIT_R - 4} 0)`}
                    fill="none"
                    stroke="#e5e7eb"
                    strokeWidth={1.4}
                    strokeLinecap="round"
                    opacity={(arrow * 0.6).toFixed(2)}
                />
            )}
        </g>
    );
}

// ---------------------------------------------------------------------------
// The four looks. Each draws the hole in its own space (centre at 0,0).
// ---------------------------------------------------------------------------

type HoleLook = (f: HoleFrame) => ReactNode;

/** Contracting ring for a tug pulse: from the pull edge in to `to`. */
function pulseRing(f: HoleFrame, to: number, stroke: string, width: number, key: string): ReactNode {
    if (f.pulseAge === null || f.pulseAge > PULSE || !f.active) return null;
    const k = f.pulseAge / PULSE;
    const from = f.r + PULL;
    return <circle key={key} r={f1(from + (to - from) * easeOut(k))} fill="none" stroke={stroke} strokeWidth={width} opacity={((1 - k) * 0.7).toFixed(2)} />;
}

/** 1. Pocket vortex: the spell circle's own vortex, shrunk to a projectile. */
const pocketVortex: HoleLook = (f) => {
    const { c } = f;
    const preset = vortexPresetAt(0.3);
    const holeR = f.r * 0.42;
    const swirlR = Math.max(1, f.r + PULL * 0.55);
    const vf = vortexFrame(preset, f.t, swirlR, holeR / preset.holeCasterShare);
    const halo = `sgv${f.uid}`;
    return (
        <g>
            <defs>
                <radialGradient id={halo}>
                    <stop offset="0%" stopColor={c.secondary} stopOpacity={0.9} />
                    <stop offset="45%" stopColor={c.primary} stopOpacity={0.55} />
                    <stop offset="100%" stopColor={c.primary} stopOpacity={0} />
                </radialGradient>
            </defs>
            <circle r={f1(swirlR)} fill={`url(#${halo})`} opacity={(vf.glow * 0.8).toFixed(2)} />
            <circle r={f1(f.r + PULL)} fill="none" stroke={c.primary} strokeWidth={0.8} strokeDasharray="3 6" opacity={0.3} />
            {pulseRing(f, holeR, c.secondary, 1.2, 'pulse')}
            {vf.particles.map((p, i) => (
                <ellipse
                    key={i}
                    rx={f1(p.size * p.stretch)}
                    ry={f1(p.size)}
                    transform={`translate(${f1(p.x)} ${f1(p.y)}) rotate(${f1((p.angle * 180) / Math.PI)})`}
                    fill={vortexToneHex(c, p.tone)}
                    opacity={p.alpha.toFixed(2)}
                />
            ))}
            <circle r={f1(holeR)} fill={voidOf(c)} />
            <circle r={f1(holeR)} fill="none" stroke={c.light} strokeWidth={1} opacity={0.6 + 0.4 * vf.breath} />
        </g>
    );
};

/** 2. Accretion disk: a hot spinning disk round a black core, bright on the side turning toward you. */
const accretionDisk: HoleLook = (f) => {
    const { c } = f;
    const core = f.r * 0.48;
    const flare = f.pulseAge !== null && f.pulseAge < PULSE && f.active ? 1 - f.pulseAge / PULSE : 0;
    const bands: { rad: number; tone: string; width: number; speed: number }[] = [
        { rad: 0.62, tone: c.light, width: 0.1, speed: 3.2 },
        { rad: 0.78, tone: c.secondary, width: 0.13, speed: 2.1 },
        { rad: 0.95, tone: c.primary, width: 0.15, speed: 1.4 },
    ];
    const segs: ReactNode[] = [];
    bands.forEach((b, bi) => {
        const rad = f.r * b.rad * (1 + flare * 0.08);
        const n = 10;
        for (let i = 0; i < n; i++) {
            const a0 = (i / n) * TAU + f.t * b.speed + bi;
            const a1 = a0 + (TAU / n) * 0.62;
            // Doppler: the side moving toward the bottom-left glows hot, the far side dims.
            const doppler = 0.5 + 0.5 * Math.cos((a0 + a1) / 2 - 2.4);
            const x0 = Math.cos(a0) * rad;
            const y0 = Math.sin(a0) * rad;
            const x1 = Math.cos(a1) * rad;
            const y1 = Math.sin(a1) * rad;
            segs.push(
                <path
                    key={`${bi}-${i}`}
                    d={`M ${f1(x0)} ${f1(y0)} A ${f1(rad)} ${f1(rad)} 0 0 1 ${f1(x1)} ${f1(y1)}`}
                    fill="none"
                    stroke={b.tone}
                    strokeWidth={f1(Math.max(0.6, f.r * b.width))}
                    strokeLinecap="round"
                    opacity={(0.25 + 0.7 * doppler + flare * 0.2).toFixed(2)}
                />,
            );
        }
    });
    const glow = `sga${f.uid}`;
    const streaks = f.tugs.map((tug, i) => {
        const k = clamp01(tug.age / PULSE);
        if (k >= 1) return null;
        const dx = -tug.p[0];
        const dy = -tug.p[1];
        const d = Math.hypot(dx, dy) || 1;
        const sx = tug.p[0] + (dx / d) * UNIT_R;
        const sy = tug.p[1] + (dy / d) * UNIT_R;
        const head = 0.25 + 0.6 * k;
        const ex = sx + (dx / d) * (d - UNIT_R - core) * head;
        const ey = sy + (dy / d) * (d - UNIT_R - core) * head;
        return <line key={`s${i}`} x1={f1(sx + (ex - sx) * k * 0.6)} y1={f1(sy + (ey - sy) * k * 0.6)} x2={f1(ex)} y2={f1(ey)} stroke={c.secondary} strokeWidth={1.4} strokeLinecap="round" opacity={((1 - k) * 0.8).toFixed(2)} />;
    });
    const sparks = f.hits.flatMap((h, hi) => {
        if (h.age > 0.6) return [];
        const k = h.age / 0.6;
        return [0, 1, 2, 3].map((j) => {
            const a = Math.atan2(h.p[1], h.p[0]) + (j - 1.5) * 0.5 + k * 2.2;
            const d = Math.hypot(h.p[0], h.p[1]) * (1 - k) * 0.8 + core;
            return <circle key={`h${hi}-${j}`} cx={f1(Math.cos(a) * d)} cy={f1(Math.sin(a) * d)} r={1.6} fill={c.light} opacity={(1 - k).toFixed(2)} />;
        });
    });
    return (
        <g>
            <defs>
                <radialGradient id={glow}>
                    <stop offset="40%" stopColor={c.primary} stopOpacity={0.5} />
                    <stop offset="100%" stopColor={c.primary} stopOpacity={0} />
                </radialGradient>
            </defs>
            <circle r={f1(f.r * 1.35)} fill={`url(#${glow})`} opacity={0.55 + flare * 0.3} />
            {segs}
            <circle r={f1(core)} fill={voidOf(c)} />
            <circle r={f1(core * 1.06)} fill="none" stroke={c.light} strokeWidth={1.2} opacity={0.85} />
            {streaks}
            {sparks}
        </g>
    );
};

/** Ground specks the lens bends (scene space), so the hole warps whatever it drifts over. */
const LENS_SPECKS: readonly Vec[] = Array.from({ length: 220 }, (_, i) => [hash01(i * 5 + 11) * W, hash01(i * 5 + 12) * H] as Vec);

/** 3. Lens: almost invisible. A pinhole that bends the ground round it, with rings sinking in. */
const lens: HoleLook = (f) => {
    const { c } = f;
    const hole = f.r * 0.3;
    const einstein = f.r * 0.62;
    const reach = f.r + PULL + 10;
    const specks: ReactNode[] = [];
    LENS_SPECKS.forEach((s, i) => {
        const bx = s[0] - f.center[0];
        const by = s[1] - f.center[1];
        const b = Math.hypot(bx, by);
        if (b > reach * 1.4 || b < 0.5) return;
        // Lens equation, primary image: theta = (b + sqrt(b^2 + 4E^2)) / 2.
        const th = (b + Math.sqrt(b * b + 4 * einstein * einstein)) / 2;
        const stretch = Math.min(4, th / b);
        const fade = clamp01((reach * 1.4 - th) / (reach * 0.5));
        if (fade <= 0) return;
        const ang = Math.atan2(by, bx);
        specks.push(
            <ellipse
                key={i}
                rx={f1(0.9 * stretch)}
                ry={0.8}
                transform={`translate(${f1(Math.cos(ang) * th)} ${f1(Math.sin(ang) * th)}) rotate(${f1((ang * 180) / Math.PI + 90)})`}
                fill={i % 4 === 0 ? c.secondary : c.light}
                opacity={(fade * (0.35 + 0.5 * clamp01((stretch - 1) / 2))).toFixed(2)}
            />,
        );
    });
    const rings = [0, 1, 2].map((j) => {
        const k = ((f.t / 1.4 + j / 3) % 1 + 1) % 1;
        const rad = reach - (reach - hole) * k * k;
        return <circle key={`r${j}`} r={f1(rad)} fill="none" stroke={c.primary} strokeWidth={1} opacity={(Math.sin(k * Math.PI) * 0.4).toFixed(2)} />;
    });
    const ripples = f.hits.map((h, i) => {
        if (h.age > 0.5) return null;
        const k = h.age / 0.5;
        return <circle key={`h${i}`} cx={f1(h.p[0])} cy={f1(h.p[1])} r={f1(UNIT_R * (0.6 + k))} fill="none" stroke={voidOf(c)} strokeWidth={f1(3 * (1 - k))} opacity={(1 - k).toFixed(2)} />;
    });
    return (
        <g>
            <circle r={f1(f.r)} fill={voidOf(c)} opacity={0.18} />
            {rings}
            {pulseRing(f, hole, c.light, 1.6, 'pulse')}
            {specks}
            <circle r={f1(einstein)} fill="none" stroke={c.light} strokeWidth={0.7} opacity={0.4} />
            <circle r={f1(hole)} fill="#000000" />
            {ripples}
        </g>
    );
};

/**
 * Chosen: Lensed orb. Drawn from the same model as the in-game painter (`lensedOrb.ts`), so the art and the
 * game match: the Pocket vortex's centre orb with the Lens's bent ground specks, kept inside the pull radius.
 */
const lensedOrb: HoleLook = (f) => {
    const { c } = f;
    // The shared sim flies a 40 -> 20 px hole for every look; this one uses the game's hitbox instead (the void
    // core, SINGULARITY_START_RADIUS shrinking to half), with the pull PULL past it, as in game.
    const hit = (f.r / R0) * SINGULARITY_START_RADIUS;
    const frame = lensedOrbFrame(LENSED_ORB_LOOK, {
        worldX: f.center[0],
        worldY: f.center[1],
        radius: hit,
        pullRadius: hit + PULL,
        time: f.t,
        pulseAge: f.active ? f.pulseAge : null,
        // As in game: the orb vanishes at once and its specks stay put, fading out.
        speckFade: f.collapse > 0 ? (1 - f.collapse) * (1 - f.collapse) : 1,
    });
    const gone = f.collapse > 0;
    const tone = (t: LensedOrbTone) => (t === 'void' ? voidOf(c) : c[t]);
    const halo = `sglo${f.uid}`;
    const ripples = f.hits.map((h, i) => {
        if (h.age > LENSED_ORB_LOOK.hitRippleSeconds) return null;
        const k = h.age / LENSED_ORB_LOOK.hitRippleSeconds;
        return <circle key={`h${i}`} cx={f1(h.p[0])} cy={f1(h.p[1])} r={f1(UNIT_R * (0.6 + k))} fill="none" stroke={voidOf(c)} strokeWidth={f1(3 * (1 - k))} opacity={(1 - k).toFixed(2)} />;
    });
    return (
        <g>
            <defs>
                <radialGradient id={halo}>
                    <stop offset="0%" stopColor={c.secondary} stopOpacity={0.9} />
                    <stop offset="45%" stopColor={c.primary} stopOpacity={0.55} />
                    <stop offset="100%" stopColor={c.primary} stopOpacity={0} />
                </radialGradient>
            </defs>
            {!gone && <circle r={f1(frame.haloRadius)} fill={`url(#${halo})`} opacity={frame.haloAlpha.toFixed(2)} />}
            {!gone && frame.pulse && <circle r={f1(frame.pulse.radius)} fill="none" stroke={tone(frame.pulse.tone)} strokeWidth={1.2} opacity={frame.pulse.alpha.toFixed(2)} />}
            {frame.specks.map((s, i) => {
                const dx = Math.cos(s.angle) * s.halfLength;
                const dy = Math.sin(s.angle) * s.halfLength;
                return (
                    <line
                        key={i}
                        x1={f1(s.x - dx)}
                        y1={f1(s.y - dy)}
                        x2={f1(s.x + dx)}
                        y2={f1(s.y + dy)}
                        stroke={tone(s.tone)}
                        strokeWidth={f1(s.halfWidth * 2)}
                        strokeLinecap="round"
                        opacity={s.alpha.toFixed(2)}
                    />
                );
            })}
            {!gone && <circle r={f1(frame.holeRadius)} fill={voidOf(c)} />}
            {!gone && <circle r={f1(frame.holeRadius)} fill="none" stroke={c.light} strokeWidth={1} opacity={frame.rimAlpha.toFixed(2)} />}
            {ripples}
        </g>
    );
};

/** 4. Orrery: the tree's hallmark orbiting orbs and debris round a dark core; it sheds chips as it shrinks. */
const orrery: HoleLook = (f) => {
    const { c } = f;
    const core = f.r * 0.38;
    const flare = f.pulseAge !== null && f.pulseAge < PULSE && f.active ? 1 - f.pulseAge / PULSE : 0;
    const halo = `sgo${f.uid}`;
    const chips: ReactNode[] = [];
    const CHIPS = 12;
    for (let i = 0; i < CHIPS; i++) {
        const rad = f.r * (0.55 + 0.45 * hash01(i * 7 + 1));
        const speed = 2.4 * Math.pow(f.r / rad, 1.5) * (hash01(i * 7 + 2) > 0.5 ? 1 : 0.85);
        const a = hash01(i * 7 + 3) * TAU + f.t * speed;
        const size = 1.6 + hash01(i * 7 + 4) * 1.8;
        // Outer chips shed as the hole shrinks: they fly off along their orbit and fade.
        const shedAt = i < 5 ? 0.18 + i * 0.16 : 2;
        let x = Math.cos(a) * rad;
        let y = Math.sin(a) * rad;
        let alpha = 0.9;
        if (f.u > shedAt) {
            const age = (f.u - shedAt) * LIFE;
            if (age > 0.7) continue;
            const a0 = hash01(i * 7 + 3) * TAU + (f.t - age) * speed;
            const d = f.r * 0.95 + age * 40;
            x = Math.cos(a0 + 0.6) * d;
            y = Math.sin(a0 + 0.6) * d;
            alpha = 0.9 * (1 - age / 0.7);
        }
        const pts = Array.from({ length: 5 }, (_, k) => {
            const pa = (k / 5) * TAU;
            const pd = size * (0.6 + 0.5 * hash01(i * 13 + k));
            return `${f1(Math.cos(pa) * pd)},${f1(Math.sin(pa) * pd)}`;
        }).join(' ');
        chips.push(<polygon key={`c${i}`} points={pts} transform={`translate(${f1(x)} ${f1(y)}) rotate(${f1(f.t * 200 + i * 40)})`} fill={i % 2 ? c.primary : c.shade} stroke={c.primary} strokeWidth={0.4} opacity={alpha.toFixed(2)} />);
    }
    const orbs = [0, 1, 2].map((j) => {
        const rad = f.r * 0.78;
        const a = f.t * 1.8 + (j * TAU) / 3;
        return (
            <g key={`o${j}`} transform={`translate(${f1(Math.cos(a) * rad)} ${f1(Math.sin(a) * rad)})`}>
                <circle r={f1(4 + flare * 3)} fill={c.secondary} opacity={0.25 + flare * 0.35} />
                <circle r={2.4} fill={c.light} />
            </g>
        );
    });
    const tethers = f.tugs.map((tug, i) => {
        const k = clamp01(tug.age / PULSE);
        if (k >= 1) return null;
        const mx = tug.p[0] * 0.5 + tug.p[1] * 0.15;
        const my = tug.p[1] * 0.5 - tug.p[0] * 0.15;
        return <path key={`t${i}`} d={`M ${f1(tug.p[0])} ${f1(tug.p[1])} Q ${f1(mx)} ${f1(my)} 0 0`} fill="none" stroke={c.secondary} strokeWidth={1} strokeDasharray="2 3" opacity={((1 - k) * 0.6).toFixed(2)} />;
    });
    const captured = f.hits.map((h, i) => {
        if (h.age > 0.6) return null;
        const k = h.age / 0.6;
        const a = Math.atan2(h.p[1], h.p[0]) + k * 3;
        const d = Math.hypot(h.p[0], h.p[1]) * (1 - k) + core * k;
        return <circle key={`h${i}`} cx={f1(Math.cos(a) * d)} cy={f1(Math.sin(a) * d)} r={2.4} fill="#9ca3af" opacity={(1 - k * 0.7).toFixed(2)} />;
    });
    return (
        <g>
            <defs>
                <radialGradient id={halo}>
                    <stop offset="30%" stopColor={c.primary} stopOpacity={0.55} />
                    <stop offset="100%" stopColor={c.primary} stopOpacity={0} />
                </radialGradient>
            </defs>
            <circle r={f1(f.r * 1.2)} fill={`url(#${halo})`} />
            <circle r={f1(f.r * 0.78)} fill="none" stroke={c.secondary} strokeWidth={0.6} opacity={0.35} />
            {tethers}
            {chips}
            <circle r={f1(core)} fill={voidOf(c)} />
            <circle r={f1(core)} fill="none" stroke={c.primary} strokeWidth={1.2} />
            {orbs}
            {captured}
        </g>
    );
};

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

function SingularityScene({ colors: c, background, look, lingers = false }: FxArtProps & { look: HoleLook; lingers?: boolean }) {
    const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
    const t = useAnimationSeconds();
    const loopT = t % LOOP;
    const flightT = loopT - WINDUP;
    const sim = simulate(Math.max(0, Math.min(flightT, LIFE + COLLAPSE + REST)));
    let hole: ReactNode = null;
    if (loopT < WINDUP + LIFE + COLLAPSE) {
        const form = clamp01(loopT / WINDUP);
        const collapse = clamp01((flightT - LIFE) / COLLAPSE);
        const at = holeAt(Math.max(0, flightT));
        const r = flightT < 0 ? R0 * easeOut(form) : lingers ? at.r : at.r * (1 - collapse * collapse);
        const s = Math.max(0, Math.min(flightT, LIFE));
        const rel = (p: Vec): Vec => [p[0] - at.center[0], p[1] - at.center[1]];
        const pulseAge = sim.latestPulse === null || flightT < 0 ? null : s - sim.latestPulse;
        const frame: HoleFrame = {
            c,
            uid,
            t,
            center: at.center,
            r: Math.max(0.5, r),
            u: clamp01(s / LIFE),
            form,
            collapse,
            pulseAge,
            tugs: pulseAge === null ? [] : sim.latestTugged.map((i) => ({ p: rel(sim.enemies[i].p), age: pulseAge })),
            hits: flightT < 0 ? [] : sim.enemies.filter((e) => e.hitAge !== null).map((e) => ({ p: rel(e.p), age: e.hitAge as number })),
            active: flightT >= 0 && flightT <= LIFE,
        };
        const alpha = flightT < 0 ? form : lingers ? 1 : 1 - collapse;
        hole = (
            <g transform={`translate(${f1(at.center[0])} ${f1(at.center[1])})`} opacity={alpha.toFixed(2)}>
                {look(frame)}
            </g>
        );
    }
    return (
        <g>
            <rect width={W} height={H} fill={ART_BACKGROUNDS[background]} />
            <WindupCircle c={c} t={t} loopT={loopT} />
            <Caster />
            {sim.enemies.map((e, i) => (
                <Enemy key={i} e={flightT < 0 ? { p: ENEMY_START[i], hitAge: null, tugAge: null, tugDir: null } : e} c={c} />
            ))}
            <GatheringMotes c={c} loopT={loopT} />
            {hole}
        </g>
    );
}

/** `lingers`: the look handles the vanish itself (orb gone at once, specks fade), as the built painter does. */
const LOOKS: readonly { id: string; name: string; caption: string; look: HoleLook; lingers?: boolean }[] = [
    { id: 'orb', name: 'Lensed orb (chosen)', caption: 'vortex orb, lens specks inside the pull radius', look: lensedOrb, lingers: true },
    { id: 'vortex', name: 'Pocket vortex', caption: 'the spell circle, shrunk and thrown', look: pocketVortex },
    { id: 'disk', name: 'Accretion disk', caption: 'hot spinning disk, black core', look: accretionDisk },
    { id: 'lens', name: 'Lens', caption: 'near-invisible pinhole bending the ground', look: lens },
    { id: 'orrery', name: 'Orrery', caption: 'orbiting orbs and debris, sheds as it shrinks', look: orrery },
];

export const SINGULARITY_ART: FxArtPiece[] = LOOKS.map(({ id, name, caption, look, lingers }) => {
    const Render = (props: FxArtProps) => <SingularityScene {...props} look={look} lingers={lingers} />;
    Render.displayName = `Singularity_${id}`;
    return { id: `singularity-${id}`, label: name, caption, size: [W, H], displayWidth: 150, Render };
});

/** The looks in plan order, for the Storybook entry. */
export const SINGULARITY_LOOK_OPTIONS: readonly { id: string; name: string }[] = LOOKS.map(({ id, name }) => ({ id, name }));
