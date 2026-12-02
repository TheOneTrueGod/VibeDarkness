/**
 * Wind cut and blade scatter painters (see `game/effects/windCut.ts`). The smear is a tapered band along the
 * sweep: a soft halo, the body, two thin streaks of grain and a bright leading edge. Registered in
 * `effect_defs/index.ts`.
 */
import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import {
    WIND_CUT_ARC_OUTER_BIAS,
    WIND_CUT_LINE_OUTER_BIAS,
    windCutPoint,
    windCutPose,
    type WindCutSpec,
    type WindScatterData,
} from '../effects/windCut';
import type { IEffectDef, IEffectRenderContext } from './types';

type Pt = { x: number; y: number };

const SMEAR_SEGMENTS = 28;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Width along a cut, tail (0) to head (1): needle-thin tail, fullest near the head, a rounded front. */
export const windCutTaper = (v: number): number => Math.sin(Math.PI * v ** 2.2 * 0.86);

function flat(points: Pt[]): number[] {
    const out: number[] = [];
    for (const p of points) out.push(p.x, p.y);
    return out;
}

function polyline(g: Graphics, points: Pt[]): void {
    if (points.length < 2) return;
    g.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) g.lineTo(points[i].x, points[i].y);
}

/** Unit normal of the path at `u`: outward for a clockwise arc or spin, and the "outer" side for a line. */
function normalAt(spec: WindCutSpec, u: number): Pt {
    const a = windCutPoint(spec, Math.max(0, u - 0.01));
    const b = windCutPoint(spec, Math.min(1, u + 0.01));
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const reversed = spec.sweep.kind === 'arc' && spec.sweep.toDeg < spec.sweep.fromDeg;
    const sign = reversed ? -1 : 1;
    // Rotating the travel direction a quarter turn counter-clockwise points outward for a clockwise sweep.
    return { x: (dy / len) * sign, y: (-dx / len) * sign };
}

function drawSmear(g: Graphics, spec: WindCutSpec, uTail: number, uHead: number, alpha: number): void {
    if (uHead - uTail < 0.004 || alpha <= 0.01) return;
    const outBias = spec.sweep.kind === 'line' ? WIND_CUT_LINE_OUTER_BIAS : WIND_CUT_ARC_OUTER_BIAS;
    const outer: Pt[] = [];
    const inner: Pt[] = [];
    const halo: Pt[] = [];
    const haloIn: Pt[] = [];
    const streakA: Pt[] = [];
    const streakB: Pt[] = [];
    for (let i = 0; i <= SMEAR_SEGMENTS; i++) {
        const v = i / SMEAR_SEGMENTS;
        const u = lerp(uTail, uHead, v);
        const p = windCutPoint(spec, u);
        const n = normalAt(spec, u);
        const wv = spec.widthPx * windCutTaper(v);
        const at = (k: number): Pt => ({ x: p.x + n.x * k, y: p.y + n.y * k });
        outer.push(at(wv * outBias));
        inner.push(at(-wv * (1 - outBias)));
        halo.push(at(wv * outBias + wv * 0.35));
        haloIn.push(at(-wv * (1 - outBias) - wv * 0.25));
        if (v > 0.3) {
            streakA.push(at(wv * outBias - wv * 0.42));
            streakB.push(at(wv * outBias - wv * 0.72));
        }
    }
    const { primary, secondary, gray } = spec.colors;
    g.poly(flat([...halo, ...[...haloIn].reverse()]));
    g.fill({ color: primary, alpha: 0.14 * alpha });
    g.poly(flat([...outer, ...[...inner].reverse()]));
    g.fill({ color: primary, alpha: 0.6 * alpha });
    polyline(g, streakA);
    g.stroke({ color: gray, width: 0.6, alpha: 0.8 * alpha });
    polyline(g, streakB);
    g.stroke({ color: secondary, width: 0.5, alpha: 0.55 * alpha });
    polyline(g, outer);
    g.stroke({ color: secondary, width: 1.1, alpha, cap: 'round' });
}

export const windCutEffectDef: IEffectDef = {
    createVisual(_effect: Effect, _context: IEffectRenderContext): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
        const g = visual as Graphics;
        g.clear();
        const spec = effect.effectData.spec as WindCutSpec | undefined;
        if (!spec) return;
        const followId = effect.effectData.followUnitId as string | undefined;
        if (followId) {
            const pos = context.getUnitPosition?.(followId);
            if (pos) {
                visual.x = pos.x;
                visual.y = pos.y;
            }
        }
        const elapsed = Math.max(0, effect.elapsed - (effect.delay ?? 0));
        const pose = windCutPose(spec, elapsed);
        if (pose.scarAlpha > 0) {
            const scar: Pt[] = [];
            for (let i = 0; i <= 24; i++) scar.push(windCutPoint(spec, i / 24));
            polyline(g, scar);
            g.stroke({ color: spec.colors.secondary, width: 0.8, alpha: pose.scarAlpha * 0.7, cap: 'round' });
        }
        drawSmear(g, spec, pose.tailU, pose.headU, pose.alpha);
    },
};

export const windScatterEffectDef: IEffectDef = {
    createVisual(_effect: Effect, _context: IEffectRenderContext): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, _context: IEffectRenderContext): void {
        const g = visual as Graphics;
        g.clear();
        const data = effect.effectData as unknown as WindScatterData;
        const u = effect.progress;
        const spread = 1 - (1 - u) ** 3;
        const alpha = (1 - u) * 0.9;
        for (const piece of data.pieces) {
            const x = piece.dx * spread;
            const y = piece.dy * spread;
            if (piece.kind === 'curl') {
                const r = piece.size * (1 + 0.6 * u);
                const a0 = piece.a0 + u * 3;
                g.moveTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r);
                g.arc(x, y, r, a0, a0 + 3.6);
                g.stroke({ color: piece.color, width: 0.7, alpha });
            } else {
                g.circle(x, y, piece.size);
                g.fill({ color: piece.color, alpha });
            }
        }
    },
};
