/**
 * Board piece painters (chess pieces and any other grid-moving piece; spawners in `game/boardPieces/boardPieceVfx.ts`).
 * Render-only: every pattern is a pure function of the effect's data, its elapsed time and a seed (no Math.random),
 * so every client draws the same thing.
 *
 * - `BoardSquareGlow`: one square lit on the board (the piece's base waking, a path square, the destination, a
 *   struck square with a red crosshair, the flash of a lift). Draws nothing until its `delay` has passed.
 * - `BoardMoveLine`: a marching dotted line from the piece to where it is going (an arc for a leap).
 * - `BoardLeapArc`: a leaping piece's ground shadow, comet trail along its arc and a spinning ring round it, read
 *   from the piece's live position.
 * - `BoardImpact`: landing shockwave (a square ring) and a burst of black and white marble chips; `heavy` adds
 *   cracks and a bright flash for a strike.
 * - `BoardSpark`: a short hot streak thrown back from a grinding slide.
 * - `BoardDust`: a puff of dust where a heavy step lands.
 * - `BoardNotation`: the move's notation ("Nf6", "Bxc4") rising above the piece in a serif face; a capture is
 *   bigger and red.
 */

import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { IEffectDef, IEffectRenderContext } from './types';

export const BOARD_SQUARE_GLOW_EFFECT_TYPE = 'BoardSquareGlow';
export const BOARD_MOVE_LINE_EFFECT_TYPE = 'BoardMoveLine';
export const BOARD_LEAP_ARC_EFFECT_TYPE = 'BoardLeapArc';
export const BOARD_IMPACT_EFFECT_TYPE = 'BoardImpact';
export const BOARD_SPARK_EFFECT_TYPE = 'BoardSpark';
export const BOARD_DUST_EFFECT_TYPE = 'BoardDust';
export const BOARD_NOTATION_EFFECT_TYPE = 'BoardNotation';

/** Small deterministic hash -> [0, 1). */
function hash01(n: number): number {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
}

/** Wall/world seconds since the effect's delay ran out (negative while still waiting). */
function liveSeconds(effect: Effect): number {
    return effect.elapsed - (effect.delay ?? 0);
}

// ---------------------------------------------------------------------------
// BoardSquareGlow
// ---------------------------------------------------------------------------

/** Settle seconds for a target square's brackets to close onto it. */
const BOARD_TARGET_LOCK_SEC = 0.35;
/** Settle seconds for a strike crosshair to tighten to its locked gap. */
const BOARD_CROSSHAIR_LOCK_SEC = 0.6;

export type BoardSquareGlowStyle = 'wake' | 'path' | 'destination' | 'strike' | 'lift';

export interface BoardSquareGlowData {
    style: BoardSquareGlowStyle;
    /** Square side (px). */
    size: number;
    color: number;
    /** Highlight colour (bright edge, crosshair). */
    accent: number;
}

/** Corner brackets round a square of half-side `h`, each arm `arm` px long. */
function drawCornerBrackets(g: Graphics, h: number, arm: number): void {
    for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
    ] as const) {
        g.moveTo(sx * h, sy * h + -sy * arm);
        g.lineTo(sx * h, sy * h);
        g.lineTo(sx * h + -sx * arm, sy * h);
    }
}

export const boardSquareGlowEffectDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual(): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        // Intros (fade-in, flare, brackets closing, crosshair locking) run on the settle clock, so a telegraph
        // finishes locking on while the game is paused or another piece's Time Stop holds world time.
        const settle = effect.settleSeconds;
        if (settle < 0) return;
        const live = Math.max(0, liveSeconds(effect));
        const d = effect.effectData as unknown as BoardSquareGlowData;
        const size = d.size ?? 40;
        const h = size / 2;
        const p = effect.progress;
        // Fade in fast, out over the last 12%.
        const fadeIn = Math.min(1, settle / 0.12);
        const fadeOut = p > 0.88 ? Math.max(0, (1 - p) / 0.12) : 1;
        const a = fadeIn * fadeOut;
        switch (d.style) {
            case 'wake': {
                // The piece's base flares, then glows with a slow breath.
                const flare = Math.max(0, 1 - settle / 0.25);
                const breath = 0.5 + 0.5 * Math.sin(live * 9);
                g.rect(-h, -h, size, size);
                g.fill({ color: d.color, alpha: a * (0.22 + 0.25 * flare + 0.08 * breath) });
                g.rect(-h + 1.5, -h + 1.5, size - 3, size - 3);
                g.stroke({ color: d.accent, width: 2 + 3 * flare, alpha: a * (0.65 + 0.3 * breath) });
                // A ring of light thrown off the base as it wakes.
                if (flare > 0) {
                    const r = h * (1 + (1 - flare) * 0.9);
                    g.rect(-r, -r, r * 2, r * 2);
                    g.stroke({ color: d.accent, width: 2, alpha: flare * 0.8 });
                }
                break;
            }
            case 'path': {
                const shimmer = 0.5 + 0.5 * Math.sin(live * 7 + size);
                g.rect(-h + 3, -h + 3, size - 6, size - 6);
                g.fill({ color: d.color, alpha: a * (0.14 + 0.08 * shimmer) });
                g.stroke({ color: d.accent, width: 1.5, alpha: a * 0.55 });
                // A small diamond in the middle, pointing the way.
                const s = size * 0.12;
                g.poly([0, -s, s, 0, 0, s, -s, 0]);
                g.fill({ color: d.accent, alpha: a * (0.45 + 0.3 * shimmer) });
                break;
            }
            case 'destination': {
                // Brackets close in on the square; the border pulses faster as the move nears.
                const close = 1 - Math.min(1, settle / BOARD_TARGET_LOCK_SEC);
                const pulse = 0.5 + 0.5 * Math.sin(live * (6 + 10 * p));
                g.rect(-h, -h, size, size);
                g.fill({ color: d.color, alpha: a * (0.18 + 0.12 * pulse) });
                g.rect(-h + 1, -h + 1, size - 2, size - 2);
                g.stroke({ color: d.color, width: 2, alpha: a * (0.5 + 0.4 * pulse) });
                drawCornerBrackets(g, h + 3 + close * h * 0.8, size * 0.28);
                g.stroke({ color: d.accent, width: 2.5, alpha: a });
                break;
            }
            case 'strike': {
                // Red square, brackets closing, and a crosshair whose gap tightens until it locks on.
                const close = 1 - Math.min(1, settle / BOARD_TARGET_LOCK_SEC);
                const pulse = 0.5 + 0.5 * Math.sin(live * (8 + 16 * p));
                g.rect(-h, -h, size, size);
                g.fill({ color: d.color, alpha: a * (0.2 + 0.18 * pulse) });
                g.rect(-h + 1, -h + 1, size - 2, size - 2);
                g.stroke({ color: d.color, width: 2.5, alpha: a * (0.6 + 0.4 * pulse) });
                drawCornerBrackets(g, h + 3 + close * h * 0.8, size * 0.3);
                g.stroke({ color: d.accent, width: 2.5, alpha: a });
                const gap = size * (0.08 + 0.18 * Math.max(0, 1 - settle / BOARD_CROSSHAIR_LOCK_SEC));
                const reach = h * 0.85;
                g.moveTo(-reach, 0).lineTo(-gap, 0);
                g.moveTo(gap, 0).lineTo(reach, 0);
                g.moveTo(0, -reach).lineTo(0, -gap);
                g.moveTo(0, gap).lineTo(0, reach);
                g.stroke({ color: d.accent, width: 2, alpha: a * (0.7 + 0.3 * pulse) });
                g.circle(0, 0, gap + 2);
                g.stroke({ color: d.accent, width: 1.5, alpha: a * 0.8 });
                break;
            }
            case 'lift': {
                // A quick bright flash of the square as the piece leaves it.
                const t = p;
                const r = h * (1 + t * 0.6);
                g.rect(-r, -r, r * 2, r * 2);
                g.stroke({ color: d.accent, width: 3 * (1 - t) + 0.5, alpha: (1 - t) * 0.9 });
                g.rect(-h, -h, size, size);
                g.fill({ color: d.color, alpha: (1 - t) * 0.35 });
                break;
            }
        }
    },
};

// ---------------------------------------------------------------------------
// BoardMoveLine
// ---------------------------------------------------------------------------

export interface BoardMoveLineData {
    /** End of the line, relative to the effect's position. */
    dx: number;
    dy: number;
    /** Height of the arc's middle above the straight line (px); 0 = straight. */
    arcPx: number;
    color: number;
}

const MOVE_LINE_DOT_SPACING = 9;

export const boardMoveLineEffectDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual(): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const settle = effect.settleSeconds;
        if (settle < 0) return;
        const live = Math.max(0, liveSeconds(effect));
        const d = effect.effectData as unknown as BoardMoveLineData;
        const p = effect.progress;
        // The line draws out on the settle clock, so it reaches its target even while paused.
        const grow = Math.min(1, settle / Math.max(0.05, effect.duration * 0.4));
        const fadeOut = p > 0.85 ? Math.max(0, (1 - p) / 0.15) : 1;
        const len = Math.hypot(d.dx, d.dy);
        if (len < 1) return;
        const count = Math.max(2, Math.floor(len / MOVE_LINE_DOT_SPACING));
        // Dots march toward the destination.
        const march = (live * 2.2) % 1;
        for (let i = 0; i < count; i++) {
            const t = (i + march) / count;
            if (t > grow) break;
            const x = d.dx * t;
            const y = d.dy * t - 4 * d.arcPx * t * (1 - t);
            g.circle(x, y, 1.6 + 0.8 * t);
            g.fill({ color: d.color, alpha: fadeOut * (0.35 + 0.5 * t) });
        }
    },
};

// ---------------------------------------------------------------------------
// BoardLeapArc
// ---------------------------------------------------------------------------

export interface BoardLeapArcData {
    unitId: string;
    /** Take-off and landing, relative to the effect's position (the take-off). */
    toDx: number;
    toDy: number;
    /** Peak height of the arc (px), the same the caster's render offset uses. */
    heightPx: number;
    /** Body radius, for the shadow and the spin ring. */
    radius: number;
    color: number;
    accent: number;
}

export const boardLeapArcEffectDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual(): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
        const g = visual as Graphics;
        g.clear();
        const d = effect.effectData as unknown as BoardLeapArcData;
        const len2 = d.toDx * d.toDx + d.toDy * d.toDy;
        const live = context.getUnitPosition?.(d.unitId);
        // Share of the leap covered, from the piece's live position (so it matches its flight exactly).
        let s = effect.progress;
        if (live && len2 > 0) {
            const rx = live.x - effect.x;
            const ry = live.y - effect.y;
            s = Math.max(0, Math.min(1, (rx * d.toDx + ry * d.toDy) / len2));
        }
        const hAt = (t: number) => 4 * d.heightPx * t * (1 - t);
        const gx = d.toDx * s;
        const gy = d.toDy * s;
        const h = hAt(s);
        const lift = d.heightPx > 0 ? h / d.heightPx : 0;
        const fade = effect.progress > 0.9 ? Math.max(0, (1 - effect.progress) / 0.1) : 1;

        // Ground shadow: smaller and fainter the higher it flies.
        g.ellipse(gx, gy + d.radius * 0.6, d.radius * (1.1 - 0.45 * lift), d.radius * (0.45 - 0.18 * lift));
        g.fill({ color: 0x000000, alpha: fade * (0.45 - 0.2 * lift) });

        // Comet trail along the arc behind the piece.
        const tail = Math.max(0, s - 0.35);
        const steps = 10;
        for (let i = 0; i < steps; i++) {
            const t0 = tail + ((s - tail) * i) / steps;
            const t1 = tail + ((s - tail) * (i + 1)) / steps;
            const w = 1 + (i / steps) * d.radius * 0.5;
            g.moveTo(d.toDx * t0, d.toDy * t0 - hAt(t0));
            g.lineTo(d.toDx * t1, d.toDy * t1 - hAt(t1));
            g.stroke({ color: d.color, width: w, alpha: fade * (0.15 + 0.55 * (i / steps)) });
        }

        // Two arcs spinning round the airborne piece.
        if (s > 0 && s < 1) {
            const cx = gx;
            const cy = gy - h;
            const r = d.radius * 1.35;
            const spin = effect.elapsed * 16;
            for (let k = 0; k < 2; k++) {
                const a0 = spin + k * Math.PI;
                g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
                g.arc(cx, cy, r, a0, a0 + Math.PI * 0.6);
                g.stroke({ color: d.accent, width: 2.5, alpha: fade * 0.85 * Math.min(1, lift * 2.5) });
            }
        }
    },
};

// ---------------------------------------------------------------------------
// BoardImpact
// ---------------------------------------------------------------------------

export interface BoardImpactData {
    /** Square side (px). */
    size: number;
    /** A strike: cracks, a hot flash, more chips. */
    heavy: boolean;
    seed: number;
    color: number;
    flash: number;
    lightChip: number;
    darkChip: number;
}

export const boardImpactEffectDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual(): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const d = effect.effectData as unknown as BoardImpactData;
        const p = effect.progress;
        const h = (d.size ?? 40) / 2;
        const seed = d.seed ?? 1;

        // Cracks across the square (strike only).
        if (d.heavy) {
            const grow = Math.min(1, p / 0.15);
            const alpha = p < 0.55 ? 0.85 : Math.max(0, 0.85 * (1 - (p - 0.55) / 0.45));
            for (let i = 0; i < 6; i++) {
                const base = (i / 6) * Math.PI * 2 + hash01(seed + i) * 0.7;
                let x = 0;
                let y = 0;
                g.moveTo(0, 0);
                for (let s = 1; s <= 3; s++) {
                    const a = base + (hash01(seed + i * 5.3 + s) - 0.5) * 0.8;
                    const step = (h * (0.7 + hash01(seed + i * 2.1) * 0.5) * grow) / 3;
                    x += Math.cos(a) * step;
                    y += Math.sin(a) * step;
                    g.lineTo(x, y);
                }
                g.stroke({ color: 0x000000, width: 3, alpha: alpha * 0.6 });
            }
            const flashT = Math.min(1, p / 0.14);
            if (flashT < 1) {
                g.rect(-h, -h, h * 2, h * 2);
                g.fill({ color: d.flash, alpha: 0.7 * (1 - flashT) });
            }
        }

        // Square shockwave rolling out from the square's edge.
        const ringT = Math.min(1, p / 0.55);
        if (ringT < 1) {
            const r = h * (0.85 + ringT * (d.heavy ? 1.1 : 0.7));
            g.rect(-r, -r, r * 2, r * 2);
            g.stroke({ color: d.color, width: (d.heavy ? 5 : 3) * (1 - ringT) + 0.5, alpha: 0.9 * (1 - ringT) });
        }

        // Marble chips, black and white, thrown out and falling back.
        const chips = d.heavy ? 16 : 9;
        for (let i = 0; i < chips; i++) {
            const a = (i / chips) * Math.PI * 2 + hash01(seed * 3 + i) * 0.6;
            const speed = (0.6 + hash01(seed + i * 11.7) * 0.7) * (d.heavy ? 1.4 : 1);
            const dist = h * speed * (1 - (1 - p) * (1 - p));
            const lift = Math.sin(Math.min(1, p * 1.4) * Math.PI) * 9 * speed;
            const x = Math.cos(a) * dist;
            const y = Math.sin(a) * dist - lift;
            const s = 1.5 + hash01(seed + i * 4.4) * 2.2;
            const rot = p * 9 * (hash01(seed + i) - 0.5);
            const c = Math.cos(rot) * s;
            const sn = Math.sin(rot) * s;
            g.poly([x + c, y + sn, x - sn, y + c, x - c, y - sn, x + sn, y - c]);
            g.fill({ color: i % 2 === 0 ? d.lightChip : d.darkChip, alpha: Math.max(0, 1 - p * p) });
        }
    },
};

// ---------------------------------------------------------------------------
// BoardSpark
// ---------------------------------------------------------------------------

export interface BoardSparkData {
    /** Initial velocity (px/s). */
    vx: number;
    vy: number;
    color: number;
}

const SPARK_DRAG = 6;

export const boardSparkEffectDef: IEffectDef = {
    createVisual(): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const d = effect.effectData as unknown as BoardSparkData;
        const t = Math.max(0, liveSeconds(effect));
        const travel = (1 - Math.exp(-SPARK_DRAG * t)) / SPARK_DRAG;
        const x = d.vx * travel;
        const y = d.vy * travel;
        const speedLeft = Math.exp(-SPARK_DRAG * t);
        const tail = 0.03 * speedLeft;
        const p = effect.progress;
        g.moveTo(x - d.vx * tail, y - d.vy * tail);
        g.lineTo(x, y);
        g.stroke({ color: d.color, width: 1.6, alpha: Math.max(0, 1 - p) });
        g.circle(x, y, 1.1);
        g.fill({ color: 0xffffff, alpha: Math.max(0, 1 - p * 1.4) });
    },
};

// ---------------------------------------------------------------------------
// BoardDust
// ---------------------------------------------------------------------------

export interface BoardDustData {
    radius: number;
    seed: number;
    color: number;
}

export const boardDustEffectDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual(): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const d = effect.effectData as unknown as BoardDustData;
        const p = effect.progress;
        const ease = 1 - (1 - p) * (1 - p);
        const puffs = 7;
        for (let i = 0; i < puffs; i++) {
            const a = (i / puffs) * Math.PI * 2 + hash01(d.seed + i) * 0.8;
            const dist = d.radius * (0.4 + 0.8 * ease) * (0.8 + hash01(d.seed + i * 3.7) * 0.4);
            const r = d.radius * (0.25 + 0.3 * ease);
            g.circle(Math.cos(a) * dist, Math.sin(a) * dist * 0.6 - 3 * ease, r);
            g.fill({ color: d.color, alpha: 0.4 * (1 - p) });
        }
    },
};

// ---------------------------------------------------------------------------
// BoardNotation
// ---------------------------------------------------------------------------

export interface BoardNotationData {
    text: string;
    capture: boolean;
    color: number;
    glow: number;
}

const NOTATION_RISE_PX = 30;

export const boardNotationEffectDef: IEffectDef = {
    createVisual(effect: Effect): Container {
        const d = effect.effectData as unknown as BoardNotationData;
        const container = new Container();
        const fontSize = d.capture ? 24 : 16;
        const text = new Text({
            text: d.text ?? '',
            style: new TextStyle({
                fontFamily: 'Georgia, "Palatino Linotype", "Book Antiqua", "Times New Roman", serif',
                fontSize,
                fontStyle: 'italic',
                fontWeight: '700',
                fill: d.color,
                stroke: { color: 0x050508, width: d.capture ? 4 : 3 },
                dropShadow: { alpha: 0.7, angle: Math.PI / 2, blur: 6, color: d.glow, distance: 0 },
            }),
        });
        text.anchor.set(0.5, 1);
        text.label = 'notation';
        container.addChild(text);
        return container;
    },
    updateVisual(visual: Container, effect: Effect): void {
        const text = visual.children[0];
        if (!text) return;
        const p = effect.progress;
        const rise = 1 - (1 - p) ** 3;
        text.y = -NOTATION_RISE_PX * rise;
        const pop = Math.max(0, 1 - p / 0.12);
        text.scale.set(1 + pop * 0.5);
        text.alpha = p < 0.65 ? 1 : Math.max(0, 1 - (p - 0.65) / 0.35);
    },
};
