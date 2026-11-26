/**
 * Concept art for the Gravity spell circle (plan `docs/ideas/plans/0012_2026-11-25_gravity-spell-circle.md`):
 * five particle-effect options, each drawn as a **light** cast (sparse, pale, floaty) and a **heavy** cast
 * (dense, dark, slow, crushing). Everything is painted from the palette card so the studio can recolour it.
 * These are Ideas-page previews, not the in-game Pixi painters.
 *
 * The first option, **Vortex**, is drawn top-down from the shared model in `gravityVortex.ts` (the same
 * frames the in-game stage paints). The five older options below it are CSS-animated mock-ups.
 *
 * Layout of the older options: the circle lies on the ground, so its particles are drawn in "disc space" (a circle squashed by
 * `K` into perspective); anything that falls or stands up (rune shards, the event horizon's lensed arc) is
 * drawn in screen space round the same centre.
 */
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { mix, type FxColors } from '../fxColors';
import { ART_BACKGROUNDS, type FxArtPiece, type FxArtProps } from './types';
import { VORTEX_HEAVY, VORTEX_LIGHT, vortexFrame, type VortexPreset, type VortexTone } from '../../../../games/minion_battles/game/spellCircles/gravityVortex';

type Weight = 'light' | 'heavy';
type OptionId = 'orrery' | 'lens' | 'spiral' | 'rune' | 'horizon';

const W = 200;
const H = 140;
const CX = 100;
const CY = 82;
/** Circle radius in disc space. */
const R = 70;
/** Perspective squash of the ground plane. */
const K = 0.42;

/** Rotates / scales about the element's local origin (the circle centre). */
const O = 'gvx-o';
/** Rotates / scales about its own centre. */
const C = 'gvx-c';
/** Squashes about its own bottom edge (landing shards). */
const B = 'gvx-b';

/** Gravity eases: heavy things accelerate hard and stop dead. */
const HEAVY_EASE = 'cubic-bezier(0.55, 0, 0.9, 0.45)';
const LIGHT_EASE = 'cubic-bezier(0.4, 0, 0.6, 1)';

export const GRAVITY_ART_CSS = [
    `.${O} { transform-box: view-box; transform-origin: 0px 0px; }`,
    `.${C} { transform-box: fill-box; transform-origin: center; }`,
    `.${B} { transform-box: fill-box; transform-origin: center bottom; }`,
    '@keyframes gvx-spin { to { transform: rotate(360deg); } }',
    '@keyframes gvx-spin-r { to { transform: rotate(-360deg); } }',
    // Pulled in from --r to the centre, shrinking as it goes.
    '@keyframes gvx-in { 0% { opacity: 0; transform: translateX(var(--r)) scale(1); } 12% { opacity: 1; } 85% { opacity: 1; transform: translateX(calc(var(--r) * 0.12)) scale(0.6); } 100% { opacity: 0; transform: translateX(0px) scale(0.2); } }',
    // A streak of light smeared inward: stretches as it falls.
    '@keyframes gvx-streak { 0% { opacity: 0; transform: translateX(var(--r)) scaleX(0.3); } 20% { opacity: 1; } 100% { opacity: 0; transform: translateX(calc(var(--r) * 0.12)) scaleX(1.8); } }',
    '@keyframes gvx-ripple { 0% { opacity: 0; transform: scale(1.15); } 18% { opacity: 0.9; } 100% { opacity: 0; transform: scale(0.08); } }',
    '@keyframes gvx-breathe { 0%, 100% { opacity: 0.15; } 50% { opacity: 1; } }',
    '@keyframes gvx-breathe-i { 0%, 100% { opacity: 1; } 50% { opacity: 0.15; } }',
    '@keyframes gvx-twinkle { 0% { opacity: 0.3; transform: scale(0.7); } 12% { opacity: 1; transform: scale(1.4); } 40% { opacity: 0.5; transform: scale(0.9); } 100% { opacity: 0.3; transform: scale(0.7); } }',
    '@keyframes gvx-collapse { 0% { opacity: 0.9; transform: scale(1); } 80% { opacity: 1; transform: scale(0.2); } 86% { opacity: 1; transform: scale(1.6); } 100% { opacity: 0.9; transform: scale(1); } }',
    '@keyframes gvx-shock { 0%, 80% { opacity: 0; transform: scale(0.15); } 84% { opacity: 0.85; } 100% { opacity: 0; transform: scale(1.3); } }',
    '@keyframes gvx-thump { 0%, 100% { transform: scale(1); } 7% { transform: scale(0.95, 0.93); } 22% { transform: scale(1); } }',
    '@keyframes gvx-tumble { to { transform: rotate(360deg); } }',
    // Heavy shard: drops hard (eased per segment), slams flat at 60%.
    `@keyframes gvx-slam { 0% { opacity: 0; transform: translateY(calc(var(--h) * -1)) scale(1, 1); animation-timing-function: ${HEAVY_EASE}; } 10% { opacity: 1; } 60% { opacity: 1; transform: translateY(0px) scale(1, 1); animation-timing-function: ease-out; } 64% { transform: translateY(0px) scale(1.4, 0.3); } 82% { opacity: 0.6; transform: translateY(0px) scale(1.3, 0.25); } 100% { opacity: 0; transform: translateY(0px) scale(1.3, 0.25); } }`,
    // Light shard: drifts down like a leaf and settles at 60%.
    '@keyframes gvx-drift { 0% { opacity: 0; transform: translate(var(--sw), calc(var(--h) * -1)) rotate(-12deg) scale(1, 1); } 12% { opacity: 0.9; } 30% { transform: translate(calc(var(--sw) * -1), calc(var(--h) * -0.62)) rotate(10deg) scale(1, 1); } 48% { transform: translate(calc(var(--sw) * 0.5), calc(var(--h) * -0.25)) rotate(-6deg) scale(1, 1); } 60% { opacity: 0.9; transform: translate(0px, 0px) rotate(0deg) scale(1, 1); } 68% { transform: translate(0px, 0px) rotate(0deg) scale(1.1, 0.75); } 100% { opacity: 0; transform: translate(0px, 0px) rotate(0deg) scale(1.1, 0.7); } }',
    '@keyframes gvx-imprint { 0%, 58% { opacity: 0; transform: scale(0.6); } 62% { opacity: 1; transform: scale(1.2); } 100% { opacity: 0; transform: scale(1); } }',
    '@keyframes gvx-puff { 0%, 59% { opacity: 0; transform: translate(0px, 0px) scale(0.6); } 63% { opacity: 0.85; } 100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(1.4); } }',
    '@keyframes gvx-grit { 0% { opacity: 0; transform: translateY(0px); } 15% { opacity: 0.7; } 100% { opacity: 0; transform: translateY(var(--h)); } }',
].join('\n');

/** Small deterministic RNG so the art looks the same on every render. */
function rng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const between = (r: () => number, lo: number, hi: number) => lo + (hi - lo) * r();
const f1 = (n: number) => n.toFixed(1);

const anim = (name: string, dur: number, delay = 0, timing = 'linear', vars: Record<string, string> = {}): CSSProperties =>
    ({ animation: `${name} ${dur.toFixed(2)}s ${timing} ${delay.toFixed(2)}s infinite`, ...vars }) as CSSProperties;

/** The colour of nothing: the primary drained almost to black. */
const voidOf = (c: FxColors) => mix(c.shade, '#000000', 0.65);

interface Ids {
    softP: string;
    softL: string;
    press: string;
    glow: string;
    clip: string;
}

interface Drawn {
    /** Ground-plane layers, drawn in disc space (centre at 0,0, squashed by K). */
    disc: ReactNode;
    /** Upright layers, in screen space round the centre. */
    screen?: ReactNode;
    /** Heavy casts thump on this beat (seconds) with this delay. */
    beat: number;
    beatDelay?: number;
}

/** Rune glyphs, about 6 units across. */
const GLYPHS = [
    'M-2 -3 L2 3 M2 -3 L-2 3 M0 -3.4 L0 3.4',
    'M-2.5 3 L0 -3 L2.5 3 M-1.4 0.6 L1.4 0.6',
    'M-2 -3 L-2 3 L2 0 Z',
    'M0 -3.2 L0 3.2 M-2.4 -1.2 L0 0.4 L2.4 -1.2',
];

// ---------------------------------------------------------------------------
// Option 1: Orrery - debris on orbit, dragged inward
// ---------------------------------------------------------------------------

function orrery(c: FxColors, w: Weight, ids: Ids): Drawn {
    const heavy = w === 'heavy';
    const r = rng(heavy ? 101 : 102);
    const slow = heavy ? 1.7 : 1;
    const n = heavy ? 28 : 10;
    const debris = Array.from({ length: n }, (_, i) => {
        const spin = between(r, 5, 8) * slow;
        const fall = between(r, 2.2, 3.4) * slow;
        const start = R * between(r, 0.85, 1.25);
        const size = heavy ? between(r, 1.8, 3.4) : between(r, 0.8, 1.4);
        const a0 = r() * 360;
        const rockPts = Array.from({ length: 6 }, (_, k) => {
            const a = (k / 6) * Math.PI * 2;
            const d = size * between(r, 0.6, 1.15);
            return `${f1(Math.cos(a) * d)},${f1(Math.sin(a) * d)}`;
        }).join(' ');
        return (
            <g key={i} transform={`rotate(${f1(a0)})`}>
                <g className={O} style={anim('gvx-spin', spin, -r() * spin)}>
                    <g className={O} style={anim('gvx-in', fall, -r() * fall, heavy ? HEAVY_EASE : 'ease-in', { '--r': `${f1(start)}px` })}>
                        {heavy ? (
                            <g className={C} style={anim('gvx-tumble', between(r, 1.5, 3), 0)}>
                                <polygon points={rockPts} fill={mix(c.primary, c.shade, 0.45)} stroke={c.secondary} strokeWidth={0.7} />
                            </g>
                        ) : (
                            <g>
                                <circle r={size * 3} fill={`url(#${ids.softL})`} opacity={0.45} />
                                <circle r={size} fill={c.light} />
                            </g>
                        )}
                    </g>
                </g>
            </g>
        );
    });
    const orbSpin = heavy ? 10 : 5;
    const disc = (
        <g>
            <circle r={R} fill="none" stroke={c.primary} strokeWidth={heavy ? 3.2 : 1.2} opacity={heavy ? 0.95 : 0.7} />
            <g className={O} style={anim('gvx-spin-r', heavy ? 22 : 14)}>
                <circle r={R * 0.74} fill="none" stroke={c.secondary} strokeWidth={heavy ? 1.8 : 0.9} strokeDasharray={heavy ? '10 5 3 5' : '3 9'} opacity={0.8} />
            </g>
            {debris}
            {/* The tree's hallmark: three orbs on a fixed orbit. */}
            <g className={O} style={anim('gvx-spin', orbSpin)}>
                {[0, 120, 240].map((a) => (
                    <g key={a} transform={`rotate(${a}) translate(${R * 0.88} 0)`}>
                        {heavy ? (
                            <>
                                <circle r={6} fill={`url(#${ids.softP})`} opacity={0.7} />
                                <circle r={3.4} fill={c.shade} stroke={c.light} strokeWidth={0.9} />
                            </>
                        ) : (
                            <>
                                <circle r={5} fill={`url(#${ids.softL})`} opacity={0.6} />
                                <circle r={1.8} fill={c.light} />
                            </>
                        )}
                    </g>
                ))}
            </g>
            {heavy ? (
                <>
                    <circle r={9} fill={voidOf(c)} stroke={c.primary} strokeWidth={1.4} />
                    <circle r={3} fill={c.secondary} opacity={0.8} />
                </>
            ) : (
                <>
                    <circle r={10} fill={`url(#${ids.softL})`} opacity={0.6} />
                    <circle r={1.6} fill={c.light} />
                </>
            )}
        </g>
    );
    return { disc, beat: 3 };
}

// ---------------------------------------------------------------------------
// Option 2: Lensing - the ground grid pinched toward the centre
// ---------------------------------------------------------------------------

function pinchedGrid(strength: number): string {
    const sigma = R * 0.55;
    const pinch = (x: number, y: number): [number, number] => {
        const f = 1 - strength * Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
        return [x * f, y * f];
    };
    const span = 84;
    const step = 12;
    const parts: string[] = [];
    for (let g = -span; g <= span; g += step) {
        for (const vertical of [false, true]) {
            const pts = Array.from({ length: 29 }, (_, i) => {
                const t = -span + (i / 28) * span * 2;
                return vertical ? pinch(g, t) : pinch(t, g);
            });
            parts.push(`M${pts.map(([x, y]) => `${f1(x)} ${f1(y)}`).join(' L')}`);
        }
    }
    return parts.join(' ');
}

const GRID_PATHS: Record<Weight, [string, string]> = {
    light: [pinchedGrid(0.22), pinchedGrid(0.45)],
    heavy: [pinchedGrid(0.45), pinchedGrid(0.8)],
};

function lens(c: FxColors, w: Weight, ids: Ids): Drawn {
    const heavy = w === 'heavy';
    const r = rng(heavy ? 201 : 202);
    const beat = heavy ? 4 : 2.6;
    const [weak, strong] = GRID_PATHS[w];
    const gridStroke = heavy ? c.primary : c.light;
    const ringCount = heavy ? 4 : 2;
    const streaks = Array.from({ length: heavy ? 16 : 8 }, (_, i) => {
        const dur = between(r, 1.6, 2.4) * (heavy ? 1.6 : 1);
        return (
            <g key={i} transform={`rotate(${f1(r() * 360)})`}>
                <g className={O} style={anim('gvx-streak', dur, -r() * dur, heavy ? HEAVY_EASE : 'ease-in', { '--r': `${f1(R * between(r, 0.8, 1.15))}px` })}>
                    <line x1={0} y1={0} x2={heavy ? 10 : 6} y2={0} stroke={heavy ? c.secondary : c.light} strokeWidth={heavy ? 1.6 : 0.9} strokeLinecap="round" />
                </g>
            </g>
        );
    });
    const disc = (
        <g>
            <g clipPath={`url(#${ids.clip})`}>
                <path d={weak} fill="none" stroke={gridStroke} strokeWidth={heavy ? 0.9 : 0.5} opacity={0.45} vectorEffect="non-scaling-stroke" style={anim('gvx-breathe-i', beat, 0, 'ease-in-out')} />
                <path d={strong} fill="none" stroke={gridStroke} strokeWidth={heavy ? 0.9 : 0.5} opacity={0.6} vectorEffect="non-scaling-stroke" style={anim('gvx-breathe', beat, 0, 'ease-in-out')} />
            </g>
            <circle r={R * 1.15} fill="none" stroke={c.primary} strokeWidth={heavy ? 2.4 : 0.8} opacity={0.6} />
            {Array.from({ length: ringCount }, (_, i) => (
                <g key={i} className={O} style={anim('gvx-ripple', beat, -(i / ringCount) * beat, heavy ? HEAVY_EASE : 'ease-in')}>
                    <circle r={R} fill="none" stroke={heavy ? c.shade : c.light} strokeWidth={heavy ? 4 : 0.9} />
                    {heavy && <circle r={R} fill="none" stroke={c.primary} strokeWidth={1.2} />}
                </g>
            ))}
            {streaks}
            {heavy ? (
                <circle r={11} fill={voidOf(c)} stroke={c.light} strokeWidth={1.8} style={anim('gvx-breathe', beat, 0, 'ease-in-out')} />
            ) : (
                <>
                    <circle r={9} fill={`url(#${ids.softL})`} opacity={0.4} />
                    <circle r={5.5} fill="none" stroke={c.light} strokeWidth={0.9} />
                </>
            )}
        </g>
    );
    return { disc, beat };
}

// ---------------------------------------------------------------------------
// Option 3: Collapsing star - star dust on spiral arms flowing to a core
// ---------------------------------------------------------------------------

function spiral(c: FxColors, w: Weight, ids: Ids): Drawn {
    const heavy = w === 'heavy';
    const r = rng(heavy ? 301 : 302);
    const arms = heavy ? 4 : 2;
    const perArm = heavy ? 20 : 11;
    const T = heavy ? 3.6 : 2.2;
    const turns = 2.6 * Math.PI;
    const dots: ReactNode[] = [];
    const armPaths: string[] = [];
    for (let a = 0; a < arms; a++) {
        const offset = (a / arms) * Math.PI * 2;
        armPaths.push(
            `M${Array.from({ length: 40 }, (_, k) => {
                const th = (k / 39) * turns;
                const rd = R * 1.02 * Math.exp(-0.32 * th);
                return `${f1(Math.cos(th + offset) * rd)} ${f1(Math.sin(th + offset) * rd)}`;
            }).join(' L')}`,
        );
        for (let j = 0; j < perArm; j++) {
            const t = j / perArm;
            const theta = t * turns + between(r, -0.08, 0.08);
            const rad = R * 1.02 * Math.exp(-0.32 * theta);
            const x = Math.cos(theta + offset) * rad;
            const y = Math.sin(theta + offset) * rad;
            const size = (heavy ? 2.4 : 1.4) * (1 - t * 0.5);
            const color = heavy ? (r() < 0.5 ? c.primary : c.secondary) : c.light;
            // Outer dots flash first, so the flash runs down each arm into the core.
            const delay = t * T * 0.8 - T;
            dots.push(
                <g key={`${a}-${j}`} transform={`translate(${f1(x)} ${f1(y)})`}>
                    {heavy && j % 3 === 0 && <circle r={size * 4} fill={`url(#${ids.softP})`} opacity={0.3} />}
                    <circle className={C} r={size} fill={color} style={anim('gvx-twinkle', T, delay, 'ease-out')} />
                </g>,
            );
        }
    }
    const disc = (
        <g>
            <circle r={R * 1.05} fill="none" stroke={c.primary} strokeWidth={heavy ? 2.4 : 0.9} opacity={0.75} strokeDasharray={heavy ? undefined : '1 4'} />
            <g className={O} style={anim('gvx-spin', heavy ? 20 : 12)}>
                <path d={armPaths.join(' ')} fill="none" stroke={heavy ? c.primary : c.secondary} strokeWidth={heavy ? 3 : 1} opacity={heavy ? 0.35 : 0.25} strokeLinecap="round" />
                {dots}
            </g>
            {heavy && (
                <g className={O} style={anim('gvx-shock', T, 0, 'ease-out')}>
                    <circle r={R * 0.9} fill="none" stroke={c.shade} strokeWidth={5} />
                    <circle r={R * 0.9} fill="none" stroke={c.secondary} strokeWidth={1} />
                </g>
            )}
            <g className={O} style={anim('gvx-collapse', T, 0, 'ease-in')}>
                {heavy ? (
                    <>
                        <circle r={12} fill={`url(#${ids.softP})`} opacity={0.8} />
                        <circle r={7} fill={voidOf(c)} stroke={c.light} strokeWidth={1.2} />
                    </>
                ) : (
                    <>
                        <circle r={8} fill={`url(#${ids.softL})`} opacity={0.75} />
                        <circle r={2.4} fill={c.light} />
                    </>
                )}
            </g>
        </g>
    );
    // Thump when the core flashes (84% of the loop).
    return { disc, beat: T, beatDelay: T * 0.76 };
}

// ---------------------------------------------------------------------------
// Option 4: Rune press - rune shards fall and are pressed into the ground
// ---------------------------------------------------------------------------

function rune(c: FxColors, w: Weight, ids: Ids): Drawn {
    const heavy = w === 'heavy';
    const r = rng(heavy ? 401 : 402);
    const n = heavy ? 8 : 4;
    const T = heavy ? 3.4 : 3.6;
    const L = heavy ? 15 : 8;
    const sw = heavy ? 4 : 2.2;
    const slots = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + 0.35;
        // Stagger so the presses land round the ring in a rolling order.
        const delay = -((i * 3) % n) / n * T - between(r, 0, 0.15);
        return { a, delay, glyph: GLYPHS[i % GLYPHS.length], h: between(r, 44, 56) };
    });
    const disc = (
        <g>
            <circle r={R} fill="none" stroke={c.primary} strokeWidth={heavy ? 3.4 : 1} opacity={0.85} />
            <circle r={R * 0.82} fill="none" stroke={heavy ? c.shade : c.secondary} strokeWidth={heavy ? 2.4 : 0.6} opacity={heavy ? 0.9 : 0.5} />
            {/* Rune ticks between the two rings. */}
            {Array.from({ length: 24 }, (_, i) => (
                <line key={i} x1={R * 0.85} x2={R * 0.97} transform={`rotate(${i * 15})`} stroke={c.secondary} strokeWidth={heavy ? 1.1 : 0.5} opacity={0.6} />
            ))}
            {heavy &&
                Array.from({ length: 7 }, (_, i) => {
                    const a = i * 51 + 10;
                    return (
                        <path key={`crack${i}`} d={`M${R * 0.55} 0 L${R * 0.68} 3 L${R * 0.76} -2 L${R * 0.9} 1`} transform={`rotate(${a})`} fill="none" stroke={voidOf(c)} strokeWidth={1.4} />
                    );
                })}
            {slots.map((s, i) => (
                <g key={i} transform={`translate(${f1(Math.cos(s.a) * R * 0.91)} ${f1(Math.sin(s.a) * R * 0.91)}) rotate(${f1((s.a * 180) / Math.PI + 90)})`}>
                    <g className={C} style={anim('gvx-imprint', T, s.delay, 'ease-out')}>
                        <circle r={heavy ? 9 : 6} fill={`url(#${heavy ? ids.softP : ids.softL})`} opacity={0.7} />
                        <path d={s.glyph} fill="none" stroke={heavy ? c.light : c.secondary} strokeWidth={heavy ? 1.4 : 0.8} strokeLinecap="round" transform={`scale(${heavy ? 1.6 : 1.1})`} />
                    </g>
                </g>
            ))}
            <circle r={heavy ? 6 : 3} fill={heavy ? voidOf(c) : c.light} stroke={c.primary} strokeWidth={heavy ? 1.4 : 0} opacity={heavy ? 1 : 0.7} />
        </g>
    );
    const screen = (
        <g>
            {heavy &&
                Array.from({ length: 14 }, (_, i) => {
                    const dur = between(r, 1.6, 2.6);
                    return (
                        <g key={`grit${i}`} transform={`translate(${f1(between(r, -R, R))} ${f1(between(r, -60, -30))})`}>
                            <line y2={3} stroke={c.secondary} strokeWidth={0.6} opacity={0.6} style={anim('gvx-grit', dur, -r() * dur, 'ease-in', { '--h': '40px' })} />
                        </g>
                    );
                })}
            {slots.map((s, i) => {
                const gx = Math.cos(s.a) * R * 0.91;
                const gy = Math.sin(s.a) * R * 0.91 * K;
                return (
                    <g key={i} transform={`translate(${f1(gx)} ${f1(gy)})`}>
                        {heavy &&
                            [-1, 0, 1].map((d) => (
                                <circle
                                    key={d}
                                    r={1.6}
                                    fill={d === 0 ? c.primary : c.shade}
                                    style={anim('gvx-puff', T, s.delay, 'ease-out', { '--dx': `${d * 9}px`, '--dy': `${d === 0 ? -5 : -2}px` })}
                                />
                            ))}
                        <g className={B} style={anim(heavy ? 'gvx-slam' : 'gvx-drift', T, s.delay, heavy ? 'linear' : LIGHT_EASE, { '--h': `${f1(s.h)}px`, '--sw': '5px' })}>
                            <polygon points={`0,0 ${-sw},${-L * 0.45} 0,${-L} ${sw},${-L * 0.5}`} fill={heavy ? c.shade : c.light} stroke={heavy ? c.primary : c.secondary} strokeWidth={heavy ? 0.9 : 0.5} opacity={heavy ? 1 : 0.85} />
                            <path d={s.glyph} fill="none" stroke={heavy ? c.light : c.primary} strokeWidth={heavy ? 0.9 : 0.6} transform={`translate(0 ${f1(-L * 0.5)}) scale(${heavy ? 0.8 : 0.45})`} />
                        </g>
                    </g>
                );
            })}
        </g>
    );
    return { disc, screen, beat: T / 2 };
}

// ---------------------------------------------------------------------------
// Option 5: Event horizon - a hole in the ground with an accretion disk
// ---------------------------------------------------------------------------

function horizon(c: FxColors, w: Weight, ids: Ids): Drawn {
    const heavy = w === 'heavy';
    const r = rng(heavy ? 501 : 502);
    const Rh = heavy ? R * 0.32 : R * 0.15;
    const base = heavy ? 10 : 6;
    const n = heavy ? 46 : 18;
    const particles = Array.from({ length: n }, (_, i) => {
        const rad = between(r, Rh * 1.35, R * 1.05);
        // Kepler: the inner disk turns much faster than the rim.
        const period = base * Math.pow(rad / R, 1.5);
        const t = (rad - Rh) / (R - Rh);
        const color = t < 0.3 ? c.light : t < 0.65 ? c.secondary : heavy ? c.shade : c.primary;
        const size = heavy ? between(r, 1, 2.2) : between(r, 0.6, 1.2);
        return (
            <g key={i} transform={`rotate(${f1(r() * 360)})`}>
                <g className={O} style={anim('gvx-spin', period, -r() * period)}>
                    <ellipse cx={rad} rx={size * 0.8} ry={size * (heavy ? 2.6 : 1.6)} fill={color} opacity={heavy && t > 0.65 ? 1 : 0.9} stroke={heavy && t > 0.65 ? c.primary : undefined} strokeWidth={0.4} />
                </g>
            </g>
        );
    });
    const infall = Array.from({ length: heavy ? 10 : 4 }, (_, i) => {
        const dur = between(r, 2.4, 3.4) * (heavy ? 1.5 : 1);
        return (
            <g key={`in${i}`} transform={`rotate(${f1(r() * 360)})`}>
                <g className={O} style={anim('gvx-spin', dur * 1.4, -r() * dur)}>
                    <g className={O} style={anim('gvx-in', dur, -r() * dur, heavy ? HEAVY_EASE : 'ease-in', { '--r': `${f1(R * between(r, 0.9, 1.2))}px` })}>
                        <circle r={heavy ? 1.6 : 0.9} fill={c.light} />
                    </g>
                </g>
            </g>
        );
    });
    const disc = (
        <g>
            {heavy && <circle r={R * 1.2} fill="none" stroke={voidOf(c)} strokeWidth={10} opacity={0.6} />}
            <circle r={R * 1.05} fill="none" stroke={c.primary} strokeWidth={heavy ? 1.6 : 0.7} opacity={0.55} strokeDasharray="2 6" />
            <circle r={Rh * 1.7} fill="none" stroke={c.secondary} strokeWidth={heavy ? 7 : 3} opacity={0.35} filter={`url(#${ids.glow})`} />
            {particles}
            {infall}
            <circle r={Rh} fill={voidOf(c)} />
            <circle r={Rh} fill="none" stroke={c.light} strokeWidth={heavy ? 1.6 : 0.8} style={anim('gvx-breathe', heavy ? 3 : 2, 0, 'ease-in-out')} />
        </g>
    );
    // The far side of the disk, lensed up over the hole.
    const arc = Rh * 1.3;
    const screen = (
        <g>
            <circle cy={-Rh * 0.35} r={Rh * 0.92} fill={voidOf(c)} />
            <path d={`M${f1(-arc)} ${f1(-Rh * 0.2)} A${f1(arc)} ${f1(arc * 1.05)} 0 0 1 ${f1(arc)} ${f1(-Rh * 0.2)}`} fill="none" stroke={c.light} strokeWidth={heavy ? 1.8 : 0.8} opacity={heavy ? 0.85 : 0.6} />
            {heavy && (
                <path d={`M${f1(-arc * 1.15)} ${f1(-Rh * 0.15)} A${f1(arc * 1.15)} ${f1(arc * 1.2)} 0 0 1 ${f1(arc * 1.15)} ${f1(-Rh * 0.15)}`} fill="none" stroke={c.secondary} strokeWidth={3} opacity={0.35} filter={`url(#${ids.glow})`} />
            )}
        </g>
    );
    return { disc, screen, beat: 4 };
}

const OPTIONS: Record<OptionId, { name: string; draw: (c: FxColors, w: Weight, ids: Ids) => Drawn }> = {
    orrery: { name: 'Orrery', draw: orrery },
    lens: { name: 'Lensing', draw: lens },
    spiral: { name: 'Collapsing star', draw: spiral },
    rune: { name: 'Rune press', draw: rune },
    horizon: { name: 'Event horizon', draw: horizon },
};

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

function GravityCircle({ option, weight, colors: c, background }: FxArtProps & { option: OptionId; weight: Weight }) {
    const raw = useId().replace(/[^a-zA-Z0-9]/g, '');
    const ids: Ids = { softP: `gvp${raw}`, softL: `gvl${raw}`, press: `gvd${raw}`, glow: `gvg${raw}`, clip: `gvc${raw}` };
    const heavy = weight === 'heavy';
    const drawn = OPTIONS[option].draw(c, weight, ids);
    return (
        <g>
            <defs>
                {([
                    [ids.softP, c.primary],
                    [ids.softL, c.light],
                ] as const).map(([id, color]) => (
                    <radialGradient key={id} id={id}>
                        <stop offset="0%" stopColor={color} stopOpacity={1} />
                        <stop offset="45%" stopColor={color} stopOpacity={0.55} />
                        <stop offset="100%" stopColor={color} stopOpacity={0} />
                    </radialGradient>
                ))}
                <radialGradient id={ids.press}>
                    <stop offset="0%" stopColor={voidOf(c)} stopOpacity={0.95} />
                    <stop offset="55%" stopColor={c.shade} stopOpacity={0.55} />
                    <stop offset="100%" stopColor={c.shade} stopOpacity={0} />
                </radialGradient>
                <filter id={ids.glow} x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="2.5" />
                </filter>
                <clipPath id={ids.clip}>
                    <circle r={R * 1.15} />
                </clipPath>
            </defs>
            <rect width={W} height={H} fill={ART_BACKGROUNDS[background]} />
            <g transform={`translate(${CX} ${CY})`}>
                <g className={O} style={heavy ? anim('gvx-thump', drawn.beat, drawn.beatDelay ?? 0, 'ease-out') : undefined}>
                    <g transform={`scale(1 ${K})`}>
                        {/* Heavy casts press the ground dark; light ones barely tint it. */}
                        {heavy ? (
                            <circle r={R * 1.25} fill={`url(#${ids.press})`} />
                        ) : (
                            <circle r={R * 1.1} fill={`url(#${ids.softL})`} opacity={0.1} />
                        )}
                        {drawn.disc}
                    </g>
                    {drawn.screen}
                </g>
            </g>
        </g>
    );
}

const CAPTIONS: Record<OptionId, Record<Weight, string>> = {
    orrery: { light: 'a few motes spiral in', heavy: 'rock chips dragged down, tumbling' },
    lens: { light: 'the ground bends gently', heavy: 'space pinched hard, rings crush in' },
    spiral: { light: 'two arms of star dust', heavy: 'four arms, the core implodes' },
    rune: { light: 'runes drift down and settle', heavy: 'runes slam in, the ring cracks' },
    horizon: { light: 'a pinprick hole, thin disk', heavy: 'a wide hole, dense hot disk' },
};

function piece(option: OptionId, weight: Weight): FxArtPiece {
    const Render = (props: FxArtProps) => <GravityCircle {...props} option={option} weight={weight} />;
    Render.displayName = `Gravity_${option}_${weight}`;
    return {
        id: `grav-${option}-${weight}`,
        label: `${OPTIONS[option].name} · ${weight}`,
        caption: CAPTIONS[option][weight],
        size: [W, H],
        displayWidth: 176,
        Render,
    };
}

// ---------------------------------------------------------------------------
// Vortex (top-down): event horizon + lensing, particles spiral in from the rim
// ---------------------------------------------------------------------------

const VW = 180;
const VR = 70;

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

export function vortexToneHex(c: FxColors, tone: VortexTone): string {
    return tone === 'void' ? voidOf(c) : c[tone];
}

/** One vortex cast, top-down, drawn from {@link vortexFrame} every frame. */
function VortexCircle({ preset, colors: c, background }: FxArtProps & { preset: VortexPreset }) {
    const raw = useId().replace(/[^a-zA-Z0-9]/g, '');
    const halo = `gvvh${raw}`;
    const glow = `gvvg${raw}`;
    const press = `gvvp${raw}`;
    const t = useAnimationSeconds();
    const f = vortexFrame(preset, t, VR);
    const rimPulse = 0.55 + 0.45 * f.breath;
    return (
        <g>
            <defs>
                <radialGradient id={halo}>
                    <stop offset="0%" stopColor={c.secondary} stopOpacity={1} />
                    <stop offset="55%" stopColor={c.primary} stopOpacity={0.6} />
                    <stop offset="100%" stopColor={c.primary} stopOpacity={0} />
                </radialGradient>
                <radialGradient id={glow}>
                    <stop offset="0%" stopColor={c.secondary} stopOpacity={1} />
                    <stop offset="100%" stopColor={c.secondary} stopOpacity={0} />
                </radialGradient>
                <radialGradient id={press}>
                    <stop offset="0%" stopColor={voidOf(c)} stopOpacity={1} />
                    <stop offset="70%" stopColor={c.shade} stopOpacity={0.6} />
                    <stop offset="100%" stopColor={c.shade} stopOpacity={0} />
                </radialGradient>
            </defs>
            <rect width={VW} height={VW} fill={ART_BACKGROUNDS[background]} />
            <g transform={`translate(${VW / 2} ${VW / 2})`}>
                {preset.groundDark > 0 && <circle r={VR * 1.15} fill={`url(#${press})`} opacity={preset.groundDark} />}
                <circle r={VR * 1.1} fill={`url(#${halo})`} opacity={f.glow.toFixed(3)} />
                <circle
                    r={VR}
                    fill="none"
                    stroke={c.primary}
                    strokeWidth={preset.rimWidth}
                    strokeDasharray={preset.rimDash > 0 ? `${preset.rimDash} ${preset.rimDash * 2}` : undefined}
                    opacity={0.75}
                />
                {preset.einsteinRing > 0 && (
                    <circle r={f.holeRadius * (1 + preset.einsteinRing) * (1 + 0.04 * f.breath)} fill="none" stroke={c.light} strokeWidth={0.5} opacity={0.35 + 0.3 * f.breath} />
                )}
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
                {preset.holeGlow > 0 && <circle r={f.holeRadius * 1.7} fill={`url(#${glow})`} opacity={preset.holeGlow} />}
                <circle r={f.holeRadius} fill={voidOf(c)} opacity={preset.holeAlpha} />
                <circle r={f.holeRadius} fill="none" stroke={c.light} strokeWidth={preset.holeRimWidth} opacity={rimPulse} />
            </g>
        </g>
    );
}

const VORTEX_PRESETS: Record<Weight, VortexPreset> = { light: VORTEX_LIGHT, heavy: VORTEX_HEAVY };

const VORTEX_CAPTIONS: Record<Weight, string> = {
    light: 'pinprick hole, motes spiral in, soft glow',
    heavy: 'big particles, darker ground, small quiet core',
};

function vortexPiece(weight: Weight): FxArtPiece {
    const preset = VORTEX_PRESETS[weight];
    const Render = (props: FxArtProps) => <VortexCircle {...props} preset={preset} />;
    Render.displayName = `Gravity_vortex_${weight}`;
    return {
        id: `grav-vortex-${weight}`,
        label: `Vortex · ${weight}`,
        caption: VORTEX_CAPTIONS[weight],
        size: [VW, VW],
        displayWidth: 176,
        Render,
    };
}

export const GRAVITY_ART: FxArtPiece[] = [
    vortexPiece('light'),
    vortexPiece('heavy'),
    ...(Object.keys(OPTIONS) as OptionId[]).flatMap((id) => [piece(id, 'light'), piece(id, 'heavy')]),
];

/** Every option, in plan order (Vortex first), for the Storybook entry. */
export const GRAVITY_CIRCLE_OPTIONS: readonly { id: OptionId | 'vortex'; name: string }[] = [
    { id: 'vortex', name: 'Vortex' },
    ...(Object.keys(OPTIONS) as OptionId[]).map((id) => ({ id, name: OPTIONS[id].name })),
];

/** The palettes the plan offers (the shipped violet first). Keep in step with the plan's FX_PALETTE cards. */
export const GRAVITY_PALETTES: readonly { name: string; primary: string; secondary: string }[] = [
    { name: 'Violet', primary: '#a855f7', secondary: '#ddd6fe' },
    { name: 'Abyss', primary: '#4c1d95', secondary: '#c4b5fd' },
    { name: 'Starfall', primary: '#6d28d9', secondary: '#fde68a' },
    { name: 'Nebula', primary: '#86198f', secondary: '#f5d0fe' },
];
