/**
 * `GravityLocusField`: the Gravity Locus field on the ground ("Event Horizon"), in the Gravity spell circle's
 * palette (deep violet and starlight, `GRAVITY_SPELL_CIRCLE_COLORS`). One effect lives for the whole field:
 * `GravityLocusFieldBuff` emits it once and refreshes its data every frame (`refreshGravityLocusFieldEffect`),
 * so nothing stacks up. Push pulses add a short wave effect of the same type (`pulse: true`).
 *
 * Pull: the spell circle's vortex at its lightest fills the circle, motes spiralling into a small black hole at
 * the locus. Push: starlight motes part off the aim line to the square's sides. Both sit on darkened ground
 * under a soft breathing glow and a thin rim. Tuning is {@link GRAVITY_LOCUS_FIELD_LOOK}. Storybook: Effects >
 * Gravity Locus field.
 */
import { Container, Graphics } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { IEffectDef, IEffectRenderContext } from './types';
import { paintVortex, vortexPalette, type VortexPalette } from './gravitySpellCircle';
import { vortexPresetAt } from '../spellCircles/gravityVortex';

export const GRAVITY_LOCUS_FIELD_EFFECT_TYPE = 'GravityLocusField';

/** The Gravity spell circle's pair (kept equal to `GRAVITY_SPELL_CIRCLE_COLORS` by a test). */
export const GRAVITY_LOCUS_FIELD_COLORS = { primary: 0x6d28d9, secondary: 0xfde68a } as const;

/** How strongly the field draws each layer. */
export const GRAVITY_LOCUS_FIELD_LOOK = {
    /** Opacity of the whole field. */
    alpha: 0.85,
    /** Ground darkened under the field (the vortex's void colour), opacity. */
    groundDark: 0.14,
    /** Soft violet glow filling the field, peak opacity (it breathes down by a third). */
    glow: 0.08,
    /** The field's edge. */
    rim: { width: 2, alpha: 0.6 },
    /** Pull: the spell circle's vortex (`vortexPresetAt(intensity)`) filling the circle; `holePx` sizes the hole. */
    vortex: { intensity: 0, alpha: 1, holePx: 7 },
    /** Push: starlight motes drifting from the aim line out to the sides. */
    motes: { count: 16, lifeSec: 1.6, size: 1.4, alpha: 0.8 },
    /** The wave a Push pulse sends out to the sides. */
    pulse: { alpha: 0.35, width: 1.8 },
} as const;

export type GravityLocusFieldShapeData =
    | { kind: 'circle'; radius: number }
    /** Centred on the effect; length along the unit vector (`dirX`, `dirY`). */
    | { kind: 'rect'; dirX: number; dirY: number; halfLength: number; halfWidth: number };

export interface GravityLocusFieldEffectData {
    shape: GravityLocusFieldShapeData;
    /** `in`: Pull (toward the locus). `part`: Push (away from the aim line). */
    flow: 'in' | 'part';
    /** Wall seconds the field has been drawn: its animation clock (keeps running at a pause plane). */
    time: number;
    /** 0..1 through the field's life, for the fade in and out. */
    life: number;
    /** The field's full length in seconds (sizes the fade-out). */
    seconds: number;
    /** A Push pulse wave (short, driven by the effect's own progress) instead of the field. */
    pulse?: boolean;
}

/** How long a field effect outlives its last refresh; it fades over this once the buff stops refreshing it. */
export const GRAVITY_LOCUS_FIELD_KEEPALIVE_SEC = 0.15;
const FADE_IN_SEC = 0.25;
const FADE_OUT_SEC = 0.35;
const BREATH_SEC = 2.4;
const TAU = Math.PI * 2;

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Deterministic 0..1 hash (motes follow fixed paths, so every client draws the same field). */
function hash01(n: number): number {
    let t = (n * 0x9e3779b1) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Field opacity from its life: fades in at the start, out over the end. */
export function gravityLocusFieldFade(time: number, life: number, seconds: number): number {
    const fadeIn = clamp01(time / FADE_IN_SEC);
    const fadeOut = seconds > 0 ? clamp01(((1 - life) * seconds) / FADE_OUT_SEC) : 1;
    return fadeIn * fadeOut;
}

/**
 * Keep a held field effect alive and up to date: it lives {@link GRAVITY_LOCUS_FIELD_KEEPALIVE_SEC} past this
 * call, so it fades out on its own once its buff is gone.
 */
export function refreshGravityLocusFieldEffect(effect: Effect, data: GravityLocusFieldEffectData): void {
    effect.duration = effect.elapsed + GRAVITY_LOCUS_FIELD_KEEPALIVE_SEC;
    effect.effectData = data as unknown as Record<string, unknown>;
}

// --- painting -------------------------------------------------------------------------------------------

type Point = [number, number];
type RectShape = Extract<GravityLocusFieldShapeData, { kind: 'rect' }>;

function mixColor(a: number, b: number, t: number): number {
    const ch = (shift: number) => Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t) << shift;
    return ch(16) | ch(8) | ch(0);
}

const PALETTE = vortexPalette(GRAVITY_LOCUS_FIELD_COLORS.primary, GRAVITY_LOCUS_FIELD_COLORS.secondary);
/** The edge: the spell circle's deep violet lifted a third of the way to starlight, so it reads on dark ground. */
const RIM_COLOR = mixColor(GRAVITY_LOCUS_FIELD_COLORS.primary, GRAVITY_LOCUS_FIELD_COLORS.secondary, 0.3);
const VORTEX_PRESET = vortexPresetAt(GRAVITY_LOCUS_FIELD_LOOK.vortex.intensity);

function rectAt(shape: RectShape, along: number, across: number): Point {
    return [shape.dirX * along - shape.dirY * across, shape.dirY * along + shape.dirX * across];
}

function rectCorners(shape: RectShape, inset = 1): Point[] {
    const l = shape.halfLength * inset;
    const w = shape.halfWidth * inset;
    return [rectAt(shape, -l, -w), rectAt(shape, l, -w), rectAt(shape, l, w), rectAt(shape, -l, w)];
}

/** Soft fill: a few stacked shapes fading outward (Pixi has no cheap radial gradient). */
function softFill(g: Graphics, shape: GravityLocusFieldShapeData, color: number, alpha: number, steps: number): void {
    if (alpha <= 0.002) return;
    for (let i = steps; i >= 1; i--) {
        const s = i / steps;
        if (shape.kind === 'circle') g.circle(0, 0, shape.radius * s);
        else g.poly(rectCorners(shape, s).flat());
        g.fill({ color, alpha: alpha / steps });
    }
}

function paintRim(g: Graphics, shape: GravityLocusFieldShapeData): void {
    const { rim } = GRAVITY_LOCUS_FIELD_LOOK;
    if (shape.kind === 'circle') g.circle(0, 0, shape.radius);
    else g.poly(rectCorners(shape).flat());
    g.stroke({ color: RIM_COLOR, width: rim.width, alpha: rim.alpha });
}

/** A mote's colour: starlight as it leaves the aim line, cooling to violet at the sides. */
function moteColor(c: VortexPalette, heat: number): number {
    return heat > 0.7 ? c.light : heat > 0.35 ? c.secondary : c.primary;
}

/** Push: motes drift from the aim line out to both long sides. */
function paintPartingMotes(g: Graphics, shape: RectShape, time: number): void {
    const { motes } = GRAVITY_LOCUS_FIELD_LOOK;
    for (let i = 0; i < motes.count; i++) {
        const life = motes.lifeSec * (0.8 + 0.4 * hash01(i * 5 + 1));
        const cyclePos = time / life + hash01(i * 5 + 2);
        const age = cyclePos % 1;
        const cycle = Math.floor(cyclePos);
        const alpha = motes.alpha * Math.sin(Math.PI * age);
        if (alpha <= 0.01) continue;
        const along = (hash01(i * 131 + cycle * 17 + 3) * 2 - 1) * shape.halfLength * 0.9;
        const side = hash01(i * 71 + cycle * 29 + 4) < 0.5 ? -1 : 1;
        const [x, y] = rectAt(shape, along, side * shape.halfWidth * (0.05 + 0.9 * Math.pow(age, 0.8)));
        g.circle(x, y, motes.size * (0.8 + 0.4 * (1 - age)));
        g.fill({ color: moteColor(PALETTE, 1 - age), alpha });
    }
}

/** Push pulse: chevrons rolling out from the aim line to both sides. */
function paintPulse(g: Graphics, shape: GravityLocusFieldShapeData, progress: number): void {
    if (shape.kind !== 'rect') return;
    const { pulse } = GRAVITY_LOCUS_FIELD_LOOK;
    const alpha = pulse.alpha * (1 - progress);
    if (alpha <= 0.01) return;
    const reach = shape.halfWidth * (0.15 + 0.85 * progress);
    for (const side of [-1, 1]) {
        const pts = [
            rectAt(shape, -shape.halfLength * 0.85, side * reach * 0.6),
            rectAt(shape, 0, side * reach),
            rectAt(shape, shape.halfLength * 0.85, side * reach * 0.6),
        ];
        for (const [color, width, a] of [[PALETTE.primary, pulse.width, alpha], [PALETTE.light, pulse.width * 0.35, alpha * 0.8]] as const) {
            g.moveTo(pts[0]![0], pts[0]![1]);
            g.lineTo(pts[1]![0], pts[1]![1]);
            g.lineTo(pts[2]![0], pts[2]![1]);
            g.stroke({ color, width, alpha: a });
        }
    }
}

/** Paint one field frame into a visual built by {@link gravityLocusFieldEffectDef}.createVisual. */
export function paintGravityLocusField(visual: Container, data: GravityLocusFieldEffectData, progress: number): void {
    const [vortexG, g] = visual.children as [Graphics, Graphics];
    vortexG.clear();
    g.clear();
    const shape = data.shape;
    if (!shape) return;
    if (data.pulse) {
        visual.alpha = 1;
        paintPulse(g, shape, progress);
        return;
    }
    const look = GRAVITY_LOCUS_FIELD_LOOK;
    const time = data.time ?? 0;
    const breath = 0.5 - 0.5 * Math.cos((time / BREATH_SEC) * TAU);
    softFill(g, shape, PALETTE.void, look.groundDark, 5);
    softFill(g, shape, PALETTE.primary, look.glow * (0.67 + 0.33 * breath), 5);
    if (shape.kind === 'circle') {
        paintVortex(vortexG, VORTEX_PRESET, PALETTE, {
            radius: shape.radius,
            casterRadius: look.vortex.holePx / VORTEX_PRESET.holeCasterShare,
            time,
        });
        vortexG.alpha = look.vortex.alpha;
    } else {
        paintPartingMotes(g, shape, time);
    }
    paintRim(g, shape);
}

export const gravityLocusFieldEffectDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual(_effect: Effect, _context: IEffectRenderContext): Container {
        const c = new Container();
        c.addChild(new Graphics(), new Graphics());
        return c;
    },
    updateVisual(visual: Container, effect: Effect, _context: IEffectRenderContext): void {
        const data = effect.effectData as unknown as GravityLocusFieldEffectData;
        paintGravityLocusField(visual, data, effect.progress);
        if (data.pulse) return;
        const keepalive = clamp01((effect.duration - effect.elapsed) / (GRAVITY_LOCUS_FIELD_KEEPALIVE_SEC * 0.5));
        visual.alpha = GRAVITY_LOCUS_FIELD_LOOK.alpha
            * gravityLocusFieldFade(data.time ?? 0, data.life ?? 0, data.seconds ?? 0)
            * keepalive;
    },
};
