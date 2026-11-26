/**
 * `SpellCircleGravity`: the Gravity vortex spell circle (see `game/spellCircles/spellCircles.ts` and the
 * model in `game/spellCircles/gravityVortex.ts`). A black hole the size of the caster's body under a soft
 * breathing glow; particles spawn round the rim and spiral in, faster and smaller, until the hole swallows
 * them. Drawn top-down.
 *
 * As the charge builds the circle opens out from the hole. At the cast everything is pulled into the hole
 * and fades over the linger.
 *
 * Data (plus the shared spell-circle fields): `primaryColor`, `secondaryColor` (numbers), `intensity`
 * (0 light .. 1 heavy, see `vortexPresetAt`).
 */
import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { castBoundAlpha } from '../effects/castBound';
import { VORTEX_DESIGN_RADIUS, vortexFrame, vortexPresetAt, type VortexPreset, type VortexTone } from '../spellCircles/gravityVortex';
import type { IEffectDef, IEffectRenderContext } from './types';
import { spellCirclePhase } from './spellCircleEffects';

export const GRAVITY_SPELL_CIRCLE_EFFECT_TYPE = 'SpellCircleGravity';

const TAU = Math.PI * 2;
/** Charge share over which the circle opens out. */
const OPEN_SHARE = 0.3;

function num(data: Record<string, unknown> | undefined, key: string, fallback: number): number {
    const v = data?.[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mixNum(a: number, b: number, t: number): number {
    const ch = (shift: number) => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t) << shift;
    return ch(16) | ch(8) | ch(0);
}

/** The five colours the vortex paints with, from the style's primary and secondary. */
export interface VortexPalette {
    primary: number;
    secondary: number;
    /** Secondary lifted toward white: the hot particles and the hole's rim. */
    light: number;
    /** Primary pushed toward black. */
    shade: number;
    /** The hole: the shade drained almost to black. */
    void: number;
}

export function vortexPalette(primary: number, secondary: number): VortexPalette {
    const shade = mixNum(primary, 0x000000, 0.55);
    return { primary, secondary, light: mixNum(secondary, 0xffffff, 0.55), shade, void: mixNum(shade, 0x000000, 0.65) };
}

/** A soft disc: a few stacked circles fading outward (Pixi has no cheap radial gradient). */
function softDisc(g: Graphics, r: number, color: number, alpha: number, steps: number): void {
    for (let i = steps; i >= 1; i--) {
        g.circle(0, 0, (r * i) / steps);
        g.fill({ color, alpha: alpha / steps });
    }
}

export interface PaintVortexOptions {
    radius: number;
    casterRadius: number;
    /** Seconds; drives the particles and the breathing. */
    time: number;
    /** 0..1: how far the circle has opened (scales it out from the hole). */
    open?: number;
    /** 0..1: how far the cast has pulled it into the hole. */
    collapse?: number;
}

/**
 * Paints one vortex frame into `g` (cleared first). Shared by the battle effect and the Ideas previews so
 * both show the same thing.
 */
export function paintVortex(g: Graphics, p: VortexPreset, c: VortexPalette, opts: PaintVortexOptions): void {
    const open = clamp01(opts.open ?? 1);
    const collapse = clamp01(opts.collapse ?? 0);
    const scale = (0.35 + 0.65 * open) * (1 - 0.65 * collapse * collapse);
    const R = opts.radius * scale;
    const k = R / VORTEX_DESIGN_RADIUS;
    const f = vortexFrame(p, opts.time, R, opts.casterRadius);
    const fade = open * (1 - collapse);
    const tone = (t: VortexTone) => c[t];
    g.clear();
    if (fade <= 0.001) return;
    if (p.groundDark > 0) softDisc(g, R * 1.15, c.void, p.groundDark * 1.4 * fade, 6);
    softDisc(g, R * 1.1, c.primary, f.glow * 0.6 * fade, 6);
    softDisc(g, R * 0.6, c.secondary, f.glow * 0.5 * fade, 5);
    if (p.rimDash >= 0.5) {
        const dash = (p.rimDash * k) / R;
        for (let a = 0; a < TAU - dash; a += dash * 3) {
            g.moveTo(Math.cos(a) * R, Math.sin(a) * R);
            g.arc(0, 0, R, a, a + dash);
        }
    } else {
        g.circle(0, 0, R);
    }
    g.stroke({ color: c.primary, width: p.rimWidth * k, alpha: 0.75 * fade });
    if (p.einsteinRing > 0) {
        g.circle(0, 0, f.holeRadius * (1 + p.einsteinRing) * (1 + 0.04 * f.breath));
        g.stroke({ color: c.light, width: 0.5 * k, alpha: (0.35 + 0.3 * f.breath) * fade });
    }
    for (const q of f.particles) {
        const alpha = q.alpha * fade;
        if (alpha <= 0.01) continue;
        const color = tone(q.tone);
        const half = q.size * (q.stretch - 1);
        if (half < 0.2) {
            g.circle(q.x, q.y, q.size);
            g.fill({ color, alpha });
        } else {
            const dx = Math.cos(q.angle) * half;
            const dy = Math.sin(q.angle) * half;
            g.moveTo(q.x - dx, q.y - dy);
            g.lineTo(q.x + dx, q.y + dy);
            g.stroke({ color, width: q.size * 2, alpha, cap: 'round' });
        }
    }
    if (p.holeGlow > 0) softDisc(g, f.holeRadius * 1.7, c.secondary, p.holeGlow * fade, 4);
    g.circle(0, 0, f.holeRadius);
    g.fill({ color: c.void, alpha: p.holeAlpha * (1 - collapse) * open });
    g.circle(0, 0, f.holeRadius);
    g.stroke({ color: c.light, width: p.holeRimWidth * k * (1 + 2 * collapse), alpha: (0.55 + 0.45 * f.breath) * fade });
}

/** Presets per intensity (a style's circles share a handful of intensities). */
const presetCache = new Map<number, VortexPreset>();

function presetFor(intensity: number): VortexPreset {
    const key = Math.round(clamp01(intensity) * 1000) / 1000;
    let p = presetCache.get(key);
    if (!p) {
        p = vortexPresetAt(key);
        presetCache.set(key, p);
    }
    return p;
}

export const gravitySpellCircleEffectDef: IEffectDef = {
    createVisual(_effect: Effect, _context: IEffectRenderContext): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, _context: IEffectRenderContext): void {
        const data = effect.effectData;
        const { charge, linger } = spellCirclePhase(effect.progress, num(data, 'castAt', 1));
        visual.alpha = castBoundAlpha(effect);
        const open = 1 - Math.pow(1 - clamp01(charge / OPEN_SHARE), 3);
        paintVortex(visual as Graphics, presetFor(num(data, 'intensity', 0)), vortexPalette(num(data, 'primaryColor', 0x6d28d9), num(data, 'secondaryColor', 0xfde68a)), {
            radius: num(data, 'radius', 48),
            casterRadius: num(data, 'casterRadius', 20),
            time: effect.elapsed,
            open,
            collapse: linger,
        });
    },
};
