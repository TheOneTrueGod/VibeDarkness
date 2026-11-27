/**
 * Concept art for the Light spell circle (plan `docs/ideas/plans/0013_2026-11-26_light-spell-circle.md`):
 * ten **layers** that can be stacked into one circle. Six are plain glowing light (the baseline); four add
 * a tinge of darkness pressing in behind the light, which pushes it back. Every layer reads a continuous
 * **intensity** (0 = the faintest everyday cast, 1 = the strongest Light will ever draw) and is painted
 * from the palette, so the studio can recolour it and slide the intensity.
 *
 * Drawn **top-down** as the battle camera sees it, with the caster's body at its real size in the centre,
 * and played on a loop: the charge (held longer than in battle), the cast beat, the linger, a short gap.
 * The `charge` / `linger` phase matches the one in-game painters get from `spellCirclePhase`. The chosen
 * layers (halo, lantern's edge, kindling: the Last light stack) have moved into the game's model
 * (`game/spellCircles/layeredCircle.ts`) and are drawn from it here; the other seven are concept art only.
 *
 * Each layer returns shapes in up to three buckets, stacked across layers in this order: `ground` (the
 * darkness, normal blending), `glow` (screen-blended light under the caster's body) and `over`
 * (screen-blended light above it).
 */
import { useEffect, useId, useState, type ReactNode } from 'react';
import { mix, type FxColors } from '../fxColors';
import { ART_BACKGROUNDS, type FxArtPiece, type FxArtProps } from './types';
import { VORTEX_PLAYER_SHARE } from '../../../../games/minion_battles/game/spellCircles/gravityVortex';
import { circleFrame, circlePalette, getCircleLayer } from '../../../../games/minion_battles/game/spellCircles/layeredCircle';
import { WORLD_DARKNESS_TONES } from '../../../../games/minion_battles/themes/abilityThemes';
import { CircleShapesSvg } from './circleShapesSvg';

export type LightLayerId = 'halo' | 'ring' | 'gather' | 'sparks' | 'rays' | 'wisps' | 'eclipse' | 'lantern' | 'kindle' | 'twilight';

const VW = 180;
/** Circle radius in the tile. Rays and blooms reach about 1.4x out, so this leaves them room. */
const R = 62;
/** The caster's body, at its real share of the circle. */
const CR = R * VORTEX_PLAYER_SHARE;
const TAU = Math.PI * 2;

/** The loop: seconds of charge (held long so the motion reads), of linger after the cast, and of gap. */
const CHARGE_S = 2.4;
const LINGER_S = 0.7;
const GAP_S = 0.35;
const CYCLE_S = CHARGE_S + LINGER_S + GAP_S;

/** The world's darkness, not the palette's (`WORLD_DARKNESS_TONES`), so the shadow reads the same whatever the light. */
const UMBRA = WORLD_DARKNESS_TONES.umbra;
const DUSK = WORLD_DARKNESS_TONES.dusk;

// ---------------------------------------------------------------------------
// Shared clock and helpers
// ---------------------------------------------------------------------------

const clockListeners = new Set<(t: number) => void>();
let clockRaf = 0;
let clockStart = 0;

/** Seconds since the first tile mounted. One animation-frame loop drives every tile on the page. */
function useLightClock(): number {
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

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3;
const fract = (v: number) => v - Math.floor(v);
/** Deterministic 0..1 noise per particle and channel, so every render draws the same particles. */
const hash = (i: number, k: number) => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);
const f1 = (n: number) => n.toFixed(1);
const f2 = (n: number) => n.toFixed(2);
const polar = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];

/** One frame of one cast, as every layer sees it. */
interface Frame {
    /** Seconds, continuous (breathing, turning). */
    t: number;
    /** Seconds frozen at the cast moment once it lands (particles that burst from where they were). */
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
    c: FxColors;
    /** Unique per tile, for gradient ids. */
    uid: string;
}

function frameAt(seconds: number, intensity: number, c: FxColors, uid: string): Frame | null {
    const u = fract(seconds / CYCLE_S) * CYCLE_S;
    if (u >= CHARGE_S + LINGER_S) return null;
    const I = clamp01(intensity);
    const L = (a: number, b: number) => a + (b - a) * I;
    const charging = u < CHARGE_S;
    const charge = charging ? u / CHARGE_S : 1;
    const linger = charging ? 0 : (u - CHARGE_S) / LINGER_S;
    const castT = seconds - (u - CHARGE_S);
    return { t: seconds, tc: charging ? seconds : castT, charge, linger, open: easeOut(charge / 0.3), I, L, c, uid };
}

/** Light's breath (0..1): slow and shallow at low intensity, quicker and deeper when strong. */
const breath = (f: Frame) => 0.5 + 0.5 * Math.sin((f.t * TAU) / f.L(2.6, 1.7));

interface LayerOut {
    ground?: ReactNode;
    glow?: ReactNode;
    over?: ReactNode;
}

/** A soft radial glow gradient, secondary hot at the centre, primary at the edge. */
function softGradient(id: string, c: FxColors, inner = c.light, outer = c.primary) {
    return (
        <radialGradient id={id}>
            <stop offset="0%" stopColor={inner} stopOpacity={1} />
            <stop offset="35%" stopColor={c.secondary} stopOpacity={0.75} />
            <stop offset="70%" stopColor={outer} stopOpacity={0.3} />
            <stop offset="100%" stopColor={outer} stopOpacity={0} />
        </radialGradient>
    );
}

/** A wedge from radius `r0` to `r1` along +x, `half` radians either side, for rays. */
function wedge(r0: number, r1: number, half: number): string {
    const [ax, ay] = polar(r0, -half);
    const [bx, by] = polar(r1, -half);
    const [cx, cy] = polar(r1, half);
    const [dx, dy] = polar(r0, half);
    return `${f1(ax)},${f1(ay)} ${f1(bx)},${f1(by)} ${f1(cx)},${f1(cy)} ${f1(dx)},${f1(dy)}`;
}

/** A soft mote: a glow and a bright core. */
function mote(key: string | number, x: number, y: number, size: number, alpha: number, softId: string, coreColor: string) {
    if (alpha <= 0.01) return null;
    return (
        <g key={key} transform={`translate(${f1(x)} ${f1(y)})`}>
            <circle r={f1(size * 3.4)} fill={`url(#${softId})`} opacity={f2(alpha * 0.75)} />
            <circle r={f1(size)} fill={coreColor} opacity={f2(alpha)} />
        </g>
    );
}

// ---------------------------------------------------------------------------
// Baseline: plain light
// ---------------------------------------------------------------------------

/** 2. Ring of light: a bright ring draws in from the top both ways; strong casts add notches and an inner ring. */
function ring(f: Frame): LayerOut {
    const { L, c, linger, t } = f;
    const circ = TAU * R;
    const drawn = easeOut(f.charge / 0.5);
    const flash = easeOut(linger);
    const fade = 1 - flash;
    const rr = R * (1 + 0.22 * flash);
    const start = -90 - 180 * drawn;
    const dash = `${f1(circ * drawn)} ${f1(circ)}`;
    const notches = clamp01((f.I - 0.15) / 0.45);
    const nNotch = 16;
    const glints = Math.round(L(1, 3));
    const glintArc = circ * 0.05;
    return {
        over: (
            <g key="ring" opacity={f2(fade)}>
                <g transform={`rotate(${f1(start)})`}>
                    <circle r={f1(rr)} fill="none" stroke={c.primary} strokeWidth={f1(L(6, 14))} opacity={f2(L(0.12, 0.3))} strokeDasharray={dash} />
                    <circle
                        r={f1(rr)}
                        fill="none"
                        stroke={linger > 0 ? '#ffffff' : c.light}
                        strokeWidth={f1(L(0.8, 2.2) * (1 + 1.5 * flash))}
                        opacity={f2(L(0.65, 1))}
                        strokeDasharray={dash}
                    />
                </g>
                {drawn >= 0.999 &&
                    Array.from({ length: glints }, (_, i) => (
                        <circle
                            key={`g${i}`}
                            r={f1(rr)}
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth={f1(L(1.4, 3))}
                            strokeLinecap="round"
                            strokeDasharray={`${f1(glintArc)} ${f1(circ)}`}
                            transform={`rotate(${f1(((t * L(110, 220)) % 360) + (i * 360) / glints)})`}
                            opacity={f2(L(0.35, 0.9))}
                        />
                    ))}
                {notches > 0 && (
                    <>
                        <g transform={`rotate(${f1(t * L(6, 14))})`} opacity={f2(notches * f.open)}>
                            {Array.from({ length: nNotch }, (_, i) => {
                                const a = (i / nNotch) * TAU;
                                const long = i % 4 === 0;
                                const [x0, y0] = polar(R * (long ? 0.86 : 0.9), a);
                                const [x1, y1] = polar(R * 0.96, a);
                                return <line key={i} x1={f1(x0)} y1={f1(y0)} x2={f1(x1)} y2={f1(y1)} stroke={c.light} strokeWidth={long ? 1.4 : 0.8} strokeLinecap="round" />;
                            })}
                        </g>
                        <circle
                            r={f1(R * 0.8)}
                            fill="none"
                            stroke={c.primary}
                            strokeWidth={0.9}
                            strokeDasharray="2 6"
                            transform={`rotate(${f1(-t * 20)})`}
                            opacity={f2(notches * 0.75 * f.open)}
                        />
                    </>
                )}
            </g>
        ),
    };
}

/** 3. Gathering motes: motes drift in from beyond the rim and sink into the caster; at the cast they burst out. */
function gather(f: Frame): LayerOut {
    const { L, c, linger } = f;
    const id = `${f.uid}gather`;
    const n = Math.round(L(10, 40));
    const burst = easeOut(linger);
    const r0 = R * 1.3;
    const r1 = CR * 1.05;
    const motes = Array.from({ length: n }, (_, i) => {
        if (hash(i, 6) > clamp01(f.charge * 1.8) && linger === 0) return null;
        const period = L(2.6, 1.7) * (0.8 + 0.4 * hash(i, 1));
        const s = fract(f.tc / period + hash(i, 2));
        const r = r0 + (r1 - r0) * s ** 1.5 + R * 0.9 * burst;
        const a = hash(i, 3) * TAU + (hash(i, 4) - 0.5) * 0.9 * s;
        const size = L(1.3, 2.2) * (0.7 + 0.6 * hash(i, 5)) * (1 - 0.45 * s);
        const alpha = Math.sin(Math.PI * Math.min(s, 0.97)) ** 0.6 * f.open * (1 - burst);
        const [x, y] = polar(r, a);
        return mote(i, x, y, size, alpha, id, c.light);
    });
    return {
        over: (
            <g key="gather">
                <defs>{softGradient(id, c)}</defs>
                {motes}
            </g>
        ),
    };
}

/** 4. Rising sparks: sparks lift off the rim and float up the screen, twinkling, cooling from white to gold. */
function sparks(f: Frame): LayerOut {
    const { L, c, linger, t } = f;
    const id = `${f.uid}sparks`;
    const n = Math.round(L(12, 40));
    const leap = easeOut(linger);
    const out = Array.from({ length: n }, (_, i) => {
        if (hash(i, 7) > clamp01(f.charge * 1.6) && linger === 0) return null;
        const period = L(1.9, 1.3) * (0.7 + 0.6 * hash(i, 1));
        const s = fract(f.tc / period + hash(i, 2));
        const a = hash(i, 3) * TAU;
        const [bx, by] = polar(R * (0.82 + 0.22 * hash(i, 4)), a);
        const x = bx + Math.sin(s * TAU * 1.2 + i) * 2.2;
        const y = by - s * L(14, 28) - 24 * leap;
        const twinkle = 0.6 + 0.4 * Math.sin(t * 13 + i * 2.7);
        const alpha = (1 - s) * Math.min(1, s * 6) * twinkle * f.open * (1 - leap);
        const size = L(1.1, 1.9) * (1 - 0.5 * s);
        return mote(i, x, y, size, alpha, id, mix(c.light, c.primary, s * 0.8));
    });
    return {
        over: (
            <g key="sparks">
                <defs>{softGradient(id, c)}</defs>
                {out}
            </g>
        ),
    };
}

/** 5. Sunrays: soft rays turn slowly round the caster; at the cast they shoot long and fade. */
function rays(f: Frame): LayerOut {
    const { L, c, linger, t } = f;
    const id = `${f.uid}rays`;
    const n = Math.round(L(5, 12));
    const shoot = easeOut(linger);
    const turn = t * L(8, 16);
    const half = (L(5, 8) * Math.PI) / 180;
    const alpha = L(0.3, 0.75) * f.open * (1 - shoot);
    const list = Array.from({ length: n }, (_, i) => {
        const deg = (i / n) * 360 + turn + 6 * Math.sin(t * 0.7 + i);
        const len = R * L(0.85, 1.35) * (0.82 + 0.18 * Math.sin(t * 1.3 + i * 1.7)) * f.open * (1 + 0.6 * shoot);
        return <polygon key={i} points={wedge(CR * 0.9, len, half)} transform={`rotate(${f1(deg)})`} fill={`url(#${id})`} />;
    });
    const thin = Array.from({ length: n }, (_, i) => {
        const deg = ((i + 0.5) / n) * 360 - turn * 0.6;
        const len = R * L(0.7, 1.1) * f.open * (1 + 0.6 * shoot);
        return <polygon key={`t${i}`} points={wedge(CR * 0.9, len, half * 0.35)} transform={`rotate(${f1(deg)})`} fill={`url(#${id})`} />;
    });
    return {
        glow: (
            <g key="rays">
                <defs>
                    <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor={c.light} stopOpacity={0.95} />
                        <stop offset="45%" stopColor={c.primary} stopOpacity={0.55} />
                        <stop offset="100%" stopColor={c.primary} stopOpacity={0} />
                    </linearGradient>
                </defs>
                <g opacity={f2(alpha)}>{list}</g>
                <g opacity={f2(alpha * 0.6)}>{thin}</g>
            </g>
        ),
    };
}

/** 6. Orbiting wisps: a few bright wisps circle the rim with comet tails; at the cast they spiral out. */
function wisps(f: Frame): LayerOut {
    const { L, c, linger, t } = f;
    const id = `${f.uid}wisps`;
    const n = Math.round(L(2, 6));
    const fly = easeOut(linger);
    const speed = L(0.3, 0.65) * TAU;
    const tail = 9;
    const star = L(1.5, 8);
    const out = Array.from({ length: n }, (_, i) => {
        const joinAt = (i / n) * 0.5;
        const appear = linger > 0 ? 1 : clamp01((f.charge - joinAt) / 0.15);
        if (appear <= 0) return null;
        const head = (i / n) * TAU + t * speed;
        const rAt = (a: number) => R * (0.9 + 0.05 * Math.sin(a * 3 + i)) * (1 + 0.7 * fly);
        const dots = Array.from({ length: tail }, (_, k) => {
            const a = head - k * 0.09;
            const [x, y] = polar(rAt(a), a);
            const share = 1 - k / tail;
            return <circle key={k} cx={f1(x)} cy={f1(y)} r={f1(L(0.8, 1.6) * share + 0.2)} fill={k === 0 ? '#ffffff' : c.light} opacity={f2(share * 0.8)} />;
        });
        const [hx, hy] = polar(rAt(head), head);
        return (
            <g key={i} opacity={f2(appear * (1 - fly))}>
                <circle cx={f1(hx)} cy={f1(hy)} r={f1(L(5, 9))} fill={`url(#${id})`} opacity={0.7} />
                {dots}
                <g transform={`translate(${f1(hx)} ${f1(hy)}) rotate(${f1(t * 40)})`} opacity={f2(0.4 + 0.5 * f.I)}>
                    <line x1={f1(-star)} y1={0} x2={f1(star)} y2={0} stroke="#ffffff" strokeWidth={0.6} />
                    <line x1={0} y1={f1(-star)} x2={0} y2={f1(star)} stroke="#ffffff" strokeWidth={0.6} />
                </g>
            </g>
        );
    });
    return {
        over: (
            <g key="wisps">
                <defs>{softGradient(id, c)}</defs>
                {out}
            </g>
        ),
    };
}

// ---------------------------------------------------------------------------
// Advanced: light with the dark behind it
// ---------------------------------------------------------------------------

/** 7. Eclipse corona: a band of darkness hugs the outside of a bright ring; flares of light lick out into it. */
function eclipse(f: Frame): LayerOut {
    const { L, c, linger, t } = f;
    const darkId = `${f.uid}eclD`;
    const softId = `${f.uid}eclS`;
    const b = breath(f);
    const win = easeOut(linger);
    const Rd = R * 1.42;
    const ringR = R * (0.95 + 0.03 * b) * (1 + 0.5 * win);
    const m = Math.round(L(6, 16));
    const flareId = `${f.uid}eclF`;
    const reachMax = R * 0.5;
    // Prominences: tapered tongues of light that lick out of the ring into the dark band and fall back.
    const flares = Array.from({ length: m }, (_, i) => {
        const a = (i / m) * TAU + hash(i, 1) * 0.4 + t * 0.05;
        const flick = (0.5 + 0.5 * Math.sin(t * L(2, 3.2) + i * 2.3)) ** 2;
        const reach = R * L(0.18, 0.45) * (0.35 + 0.65 * flick) * f.open;
        const bend = (hash(i, 2) < 0.5 ? -1 : 1) * (0.25 + 0.3 * hash(i, 4));
        const tongue = (width: number) => {
            const steps = 7;
            const left: string[] = [];
            const right: string[] = [];
            for (let j = 0; j <= steps; j++) {
                const share = j / steps;
                const r = ringR - 1 + reach * share;
                const lean = a + bend * share * share;
                const half = (width * (1 - share) ** 0.6 + 0.4) / r;
                const [lx, ly] = polar(r, lean - half);
                const [rx, ry] = polar(r, lean + half);
                left.push(`${f1(lx)},${f1(ly)}`);
                right.unshift(`${f1(rx)},${f1(ry)}`);
            }
            return [...left, ...right].join(' ');
        };
        return { soft: <polygon key={i} points={tongue(L(6, 10))} fill={`url(#${flareId})`} />, core: <polygon key={i} points={tongue(L(1.2, 2))} fill={c.light} opacity={0.7} /> };
    });
    return {
        ground: (
            <g key="eclipse-dark" transform={`scale(${f2((1 + 0.05 * b) * (1 + 0.55 * win))})`} opacity={f2(f.open * (1 - win))}>
                <defs>
                    <radialGradient id={darkId}>
                        <stop offset={f2((R * 0.88) / Rd)} stopColor={UMBRA} stopOpacity={0} />
                        <stop offset={f2((R * 1.0) / Rd)} stopColor={UMBRA} stopOpacity={L(0.6, 0.92)} />
                        <stop offset={f2((R * 1.2) / Rd)} stopColor={DUSK} stopOpacity={L(0.3, 0.55)} />
                        <stop offset="100%" stopColor={DUSK} stopOpacity={0} />
                    </radialGradient>
                </defs>
                <circle r={f1(Rd)} fill={`url(#${darkId})`} />
            </g>
        ),
        glow: (
            <g key="eclipse-glow" opacity={f2(f.open * (1 - win * 0.6))}>
                <defs>{softGradient(softId, c)}</defs>
                <circle r={f1(R * 0.98)} fill={`url(#${softId})`} opacity={f2(L(0.15, 0.32))} />
            </g>
        ),
        over: (
            <g key="eclipse-light" opacity={f2(f.open * (1 - win))}>
                <defs>
                    <radialGradient id={flareId} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={f1(ringR + reachMax)}>
                        <stop offset={f2((ringR - 2) / (ringR + reachMax))} stopColor={c.light} stopOpacity={1} />
                        <stop offset={f2((ringR + reachMax * 0.4) / (ringR + reachMax))} stopColor={c.primary} stopOpacity={0.75} />
                        <stop offset="100%" stopColor={c.primary} stopOpacity={0} />
                    </radialGradient>
                </defs>
                <filter id={`${flareId}blur`} x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="1.6" />
                </filter>
                {/* One blur for the whole group (never per flare) keeps the prominences soft. */}
                <g filter={`url(#${flareId}blur)`}>{flares.map((fl) => fl.soft)}</g>
                {flares.map((fl) => fl.core)}
                <circle r={f1(ringR)} fill="none" stroke={c.primary} strokeWidth={f1(L(4, 8))} opacity={0.3} />
                <circle r={f1(ringR)} fill="none" stroke={c.light} strokeWidth={f1(L(1.1, 2.4) * (1 + 2 * win))} opacity={0.95} />
            </g>
        ),
    };
}

/** 10. Twilight wheel: light rays turn one way over shadow rays turning the other; the stronger the cast, the more light wins. */
function twilight(f: Frame): LayerOut {
    const { L, c, linger, t } = f;
    const lightId = `${f.uid}twL`;
    const darkId = `${f.uid}twD`;
    const softId = `${f.uid}twS`;
    const win = easeOut(linger);
    const nDark = Math.round(L(5, 7));
    const nLight = Math.round(L(4, 8));
    const darkHalf = (L(15, 9) * Math.PI) / 180 * (1 - win);
    const lightHalf = (L(6, 12) * Math.PI) / 180 * (1 + 1.2 * win);
    const shadows = Array.from({ length: nDark }, (_, i) => {
        const deg = (i / nDark) * 360 - t * L(6, 10);
        return <polygon key={i} points={wedge(CR * 0.95, R * 1.38 * f.open, darkHalf)} transform={`rotate(${f1(deg)})`} fill={`url(#${darkId})`} />;
    });
    const lights = Array.from({ length: nLight }, (_, i) => {
        const deg = (i / nLight) * 360 + t * L(10, 18) + 4 * Math.sin(t + i);
        const len = R * L(0.95, 1.35) * f.open * (1 + 0.4 * win);
        return <polygon key={i} points={wedge(CR * 0.9, len, lightHalf)} transform={`rotate(${f1(deg)})`} fill={`url(#${lightId})`} />;
    });
    return {
        ground: (
            <g key="twilight-dark" opacity={f2(L(0.65, 0.9) * f.open * (1 - win))}>
                <defs>
                    <linearGradient id={darkId} x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor={UMBRA} stopOpacity={0.95} />
                        <stop offset="55%" stopColor={DUSK} stopOpacity={0.7} />
                        <stop offset="100%" stopColor={DUSK} stopOpacity={0} />
                    </linearGradient>
                </defs>
                {shadows}
            </g>
        ),
        glow: (
            <g key="twilight-light" opacity={f2(f.open * (1 - win))}>
                <defs>
                    <linearGradient id={lightId} x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor={c.light} stopOpacity={1} />
                        <stop offset="50%" stopColor={c.primary} stopOpacity={0.6} />
                        <stop offset="100%" stopColor={c.primary} stopOpacity={0} />
                    </linearGradient>
                    {softGradient(softId, c)}
                </defs>
                <circle r={f1(R * 0.7)} fill={`url(#${softId})`} opacity={f2(L(0.3, 0.6))} />
                <g opacity={f2(L(0.55, 0.9))}>{lights}</g>
            </g>
        ),
    };
}

// ---------------------------------------------------------------------------
// Built layers: drawn from the game's model, so these tiles match the battle painter
// ---------------------------------------------------------------------------

const hexNum = (hex: string) => parseInt(hex.slice(1), 16);

/**
 * A layer that has shipped (halo, lantern's edge, kindling: the Last light stack): its shapes come from
 * `game/spellCircles/layeredCircle.ts`, the same model the battle painter draws.
 */
function builtLayer(id: string): (f: Frame) => LayerOut {
    return (f) => {
        const def = getCircleLayer(id);
        if (!def) return {};
        const frame = circleFrame({ time: f.t, castTime: f.tc, charge: f.charge, linger: f.linger, intensity: f.I, radius: R, casterRadius: CR });
        const out = def.draw(frame, circlePalette(hexNum(f.c.primary), hexNum(f.c.secondary)));
        const uid = `${f.uid}${id}`;
        return {
            ground: <CircleShapesSvg key={`${id}-ground`} shapes={out.ground} uid={`${uid}a`} />,
            glow: <CircleShapesSvg key={`${id}-glow`} shapes={out.glow} uid={`${uid}b`} />,
            over: <CircleShapesSvg key={`${id}-over`} shapes={out.over} uid={`${uid}c`} />,
        };
    };
}
const halo = builtLayer('halo');
const lantern = builtLayer('lantern');
const kindle = builtLayer('kindle');

// ---------------------------------------------------------------------------
// Layers, combos and the tile
// ---------------------------------------------------------------------------

interface LayerDef {
    id: LightLayerId;
    name: string;
    /** Darkness pressing in behind the light (the advanced options). */
    dark: boolean;
    /** What intensity 0 looks like, then intensity 1. */
    low: string;
    high: string;
    draw: (f: Frame) => LayerOut;
}

/** The ten layers, in plan order: six plain light, then four with the dark behind it. */
export const LIGHT_LAYERS: readonly LayerDef[] = [
    { id: 'halo', name: 'Halo', dark: false, low: 'a faint warm glow', high: 'a wide, white-hot bloom', draw: halo },
    { id: 'ring', name: 'Ring of light', dark: false, low: 'a thin ring, one glint', high: 'thick ring, notches, inner ring', draw: ring },
    { id: 'gather', name: 'Gathering motes', dark: false, low: 'a few slow motes sink in', high: 'a dense stream pours in', draw: gather },
    { id: 'sparks', name: 'Rising sparks', dark: false, low: 'sparse sparks lift off', high: 'a fountain of sparks', draw: sparks },
    { id: 'rays', name: 'Sunrays', dark: false, low: 'five short soft rays', high: 'a dozen long rays', draw: rays },
    { id: 'wisps', name: 'Orbiting wisps', dark: false, low: 'two wisps circle', high: 'six wisps, star glints', draw: wisps },
    { id: 'eclipse', name: 'Eclipse corona', dark: true, low: 'a thin dark band, small flares', high: 'deep dark band, long flares', draw: eclipse },
    { id: 'lantern', name: "Lantern's edge", dark: true, low: 'shadow creeps close', high: 'many tendrils, held far back', draw: lantern },
    { id: 'kindle', name: 'Kindling the dark', dark: true, low: 'a few dark motes catch light', high: 'a swarm ignites at the rim', draw: kindle },
    { id: 'twilight', name: 'Twilight wheel', dark: true, low: 'wide shadow, thin light', high: 'light rays crowd the shadow out', draw: twilight },
];

const LAYER_BY_ID: ReadonlyMap<string, LayerDef> = new Map(LIGHT_LAYERS.map((l) => [l.id, l]));

/** Suggested stacks, each its own art piece (`light-combo-<id>`). */
export const LIGHT_COMBOS: readonly { id: string; name: string; caption: string; layers: readonly LightLayerId[] }[] = [
    { id: 'dawn', name: 'Dawn', caption: 'halo + ring + gathering motes', layers: ['halo', 'ring', 'gather'] },
    { id: 'radiance', name: 'Radiance', caption: 'halo + sunrays + rising sparks', layers: ['halo', 'rays', 'sparks'] },
    { id: 'last-light', name: 'Last light', caption: "halo + lantern's edge + kindling", layers: ['halo', 'lantern', 'kindle'] },
    { id: 'corona', name: 'Corona', caption: 'eclipse + gathering motes + wisps', layers: ['eclipse', 'gather', 'wisps'] },
];

/** Parses a `mix` list (`halo,ring,gather`) into known layer ids, in plan order. */
export function parseLightMix(raw: string): LightLayerId[] {
    const wanted = new Set(raw.split(',').map((s) => s.trim()));
    return LIGHT_LAYERS.filter((l) => wanted.has(l.id)).map((l) => l.id);
}

/** Seconds in one loop of the preview (charge, linger, gap), for a scrub control. */
export const LIGHT_LOOP_SECONDS = CYCLE_S;
/** Seconds into the loop at which the cast lands. */
export const LIGHT_CAST_SECONDS = CHARGE_S;

/**
 * One Light spell circle made of `layers`, drawn into a `0 0 180 180` viewBox at `intensity`.
 * Ground layers stack first, then glow, the caster's body, then the light over it. `at` freezes the
 * loop at that many seconds in (the motion that depends on time stops too).
 */
export function LightCircle({ layers, colors: c, background, intensity, at }: FxArtProps & { layers: readonly LightLayerId[]; at?: number }) {
    const uid = `lc${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
    const clock = useLightClock();
    const f = frameAt(at ?? clock, intensity, c, uid);
    const outs = f ? layers.map((id) => LAYER_BY_ID.get(id)?.draw(f) ?? {}) : [];
    return (
        <g>
            <rect width={VW} height={VW} fill={ART_BACKGROUNDS[background]} />
            <g transform={`translate(${VW / 2} ${VW / 2})`}>
                {outs.map((o) => o.ground)}
                <g style={{ mixBlendMode: 'screen' }}>{outs.map((o) => o.glow)}</g>
                {/* The caster, at its real size. */}
                <circle r={f1(CR)} fill="#334155" stroke="#94a3b8" strokeWidth={1} />
                <circle r={f1(CR * 0.35)} cy={f1(-CR * 0.45)} fill="#64748b" />
                <g style={{ mixBlendMode: 'screen' }}>{outs.map((o) => o.over)}</g>
            </g>
        </g>
    );
}

function layerPiece(layer: LayerDef): FxArtPiece {
    const Render = (props: FxArtProps) => <LightCircle {...props} layers={[layer.id]} />;
    Render.displayName = `Light_${layer.id}`;
    return {
        id: `light-${layer.id}`,
        label: layer.name,
        caption: `0: ${layer.low}; 1: ${layer.high}`,
        size: [VW, VW],
        displayWidth: 160,
        intensity: true,
        Render,
    };
}

function comboPiece(combo: (typeof LIGHT_COMBOS)[number]): FxArtPiece {
    const Render = (props: FxArtProps) => <LightCircle {...props} layers={combo.layers} />;
    Render.displayName = `Light_combo_${combo.id}`;
    return {
        id: `light-combo-${combo.id}`,
        label: `${combo.name} (combo)`,
        caption: combo.caption,
        size: [VW, VW],
        displayWidth: 160,
        intensity: true,
        Render,
    };
}

export const LIGHT_ART: FxArtPiece[] = [...LIGHT_LAYERS.map(layerPiece), ...LIGHT_COMBOS.map(comboPiece)];

/** The palettes the plan offers (the shipped gold first). Keep in step with the plan's FX_PALETTE cards. */
export const LIGHT_PALETTES: readonly { name: string; primary: string; secondary: string }[] = [
    { name: 'Gold', primary: '#eab308', secondary: '#fff7d6' },
    { name: 'Sunlit', primary: '#facc15', secondary: '#ffffff' },
    { name: 'Candle', primary: '#d97706', secondary: '#fef3c7' },
];
