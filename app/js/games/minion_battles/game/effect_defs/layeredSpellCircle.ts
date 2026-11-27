/**
 * `SpellCircleLayered`: a spell circle built from a stack of layers (see the model in
 * `game/spellCircles/layeredCircle.ts`). Drawn top-down **under units**, so the caster's body sits on its
 * glow and the darkness lies on the ground.
 *
 * Data (plus the shared spell-circle fields): `layers` (layer ids, default the Last light stack),
 * `primaryColor`, `secondaryColor` (numbers), `intensity` (0 faintest .. 1 strongest).
 */
import { Container, Graphics } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { castBoundAlpha } from '../effects/castBound';
import {
    CIRCLE_LAYER_STACKS,
    circleFrame,
    circlePalette,
    circleShapes,
    sampleStops,
    type CircleShape,
    type CirclePalette,
    type RampStop,
    type SoftStop,
} from '../spellCircles/layeredCircle';
import type { IEffectDef, IEffectRenderContext } from './types';
import { spellCirclePhase } from './spellCircleEffects';

export const LAYERED_SPELL_CIRCLE_EFFECT_TYPE = 'SpellCircleLayered';

function num(data: Record<string, unknown> | undefined, key: string, fallback: number): number {
    const v = data?.[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** The layer ids in `data.layers`, or the Last light stack. */
export function layeredCircleLayers(data: Record<string, unknown> | undefined): readonly string[] {
    const v = data?.layers;
    return Array.isArray(v) && v.every((id) => typeof id === 'string') ? (v as string[]) : CIRCLE_LAYER_STACKS.lastLight;
}

const atOf = (s: SoftStop) => s.at;
const rOf = (s: RampStop) => s.r;

/**
 * A soft disc as concentric bands (Pixi has no cheap radial gradient): a centre disc, then rings that
 * each take the gradient's colour at their middle. Small discs get fewer bands.
 */
function paintSoft(g: Graphics, x: number, y: number, r: number, stops: readonly SoftStop[], alpha: number): void {
    const bands = r > 30 ? 20 : r > 8 ? 6 : 3;
    const dr = r / bands;
    for (let i = 0; i < bands; i++) {
        const s = sampleStops(stops, atOf, (i + 0.5) / bands);
        const a = s.alpha * alpha;
        if (a <= 0.004) continue;
        if (i === 0) {
            g.circle(x, y, dr);
            g.fill({ color: s.color, alpha: a });
        } else {
            g.circle(x, y, (i + 0.5) * dr);
            g.stroke({ color: s.color, width: dr, alpha: a });
        }
    }
}

function paintStrip(g: Graphics, left: readonly number[], right: readonly number[], color: number, alpha: number, ramp?: readonly RampStop[]): void {
    const n = Math.min(left.length, right.length) / 2;
    if (n < 2) return;
    if (!ramp) {
        const pts: number[] = [...left];
        for (let j = n - 1; j >= 0; j--) pts.push(right[j * 2]!, right[j * 2 + 1]!);
        g.poly(pts);
        g.fill({ color, alpha });
        return;
    }
    // One quad per segment, filled with the ramp's colour at the segment's distance from the centre.
    for (let j = 0; j < n - 1; j++) {
        const lx0 = left[j * 2]!, ly0 = left[j * 2 + 1]!, lx1 = left[j * 2 + 2]!, ly1 = left[j * 2 + 3]!;
        const rx0 = right[j * 2]!, ry0 = right[j * 2 + 1]!, rx1 = right[j * 2 + 2]!, ry1 = right[j * 2 + 3]!;
        const mid = Math.hypot((lx0 + lx1 + rx0 + rx1) / 4, (ly0 + ly1 + ry0 + ry1) / 4);
        const s = sampleStops(ramp, rOf, mid);
        g.poly([lx0, ly0, lx1, ly1, rx1, ry1, rx0, ry0]);
        g.fill({ color: s.color, alpha: s.alpha * alpha });
    }
}

/** Paints shapes into `g` (not cleared). Shared by the battle effect and the Ideas stages. */
export function paintCircleShapes(g: Graphics, shapes: readonly CircleShape[]): void {
    for (const s of shapes) {
        switch (s.kind) {
            case 'soft':
                paintSoft(g, s.x, s.y, s.r, s.stops, s.alpha);
                break;
            case 'ring':
                g.circle(s.x, s.y, s.r);
                g.stroke({ color: s.color, width: s.width, alpha: s.alpha });
                break;
            case 'disc':
                g.circle(s.x, s.y, s.r);
                g.fill({ color: s.color, alpha: s.alpha });
                if (s.strokeColor !== undefined && s.strokeWidth) {
                    g.circle(s.x, s.y, s.r);
                    g.stroke({ color: s.strokeColor, width: s.strokeWidth, alpha: s.alpha });
                }
                break;
            case 'line':
                g.moveTo(s.x1, s.y1);
                g.lineTo(s.x2, s.y2);
                g.stroke({ color: s.color, width: s.width, alpha: s.alpha, cap: 'round' });
                break;
            case 'strip':
                paintStrip(g, s.left, s.right, s.color, s.alpha, s.ramp);
                break;
        }
    }
}

/** The three buckets as children of the circle's visual: ground (normal), glow and over (added light). */
function buckets(visual: Container): [Graphics, Graphics, Graphics] {
    return visual.children as unknown as [Graphics, Graphics, Graphics];
}

/** Palettes per colour pair (a style's circles share one). */
const paletteCache = new Map<string, CirclePalette>();

function paletteFor(primary: number, secondary: number): CirclePalette {
    const key = `${primary}:${secondary}`;
    let p = paletteCache.get(key);
    if (!p) {
        p = circlePalette(primary, secondary);
        paletteCache.set(key, p);
    }
    return p;
}

export const layeredSpellCircleEffectDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual(_effect: Effect, _context: IEffectRenderContext): Container {
        const visual = new Container();
        const ground = new Graphics();
        const glow = new Graphics();
        glow.blendMode = 'add';
        const over = new Graphics();
        over.blendMode = 'add';
        visual.addChild(ground, glow, over);
        return visual;
    },
    updateVisual(visual: Container, effect: Effect, _context: IEffectRenderContext): void {
        const data = effect.effectData;
        const castAt = num(data, 'castAt', 1);
        const { charge, linger } = spellCirclePhase(effect.progress, castAt);
        visual.alpha = castBoundAlpha(effect);
        const frame = circleFrame({
            time: effect.elapsed,
            castTime: castAt * effect.duration,
            charge,
            linger,
            intensity: num(data, 'intensity', 0),
            radius: num(data, 'radius', 48),
            casterRadius: num(data, 'casterRadius', 20),
        });
        const shapes = circleShapes(layeredCircleLayers(data), frame, paletteFor(num(data, 'primaryColor', 0xeab308), num(data, 'secondaryColor', 0xfff7d6)));
        const [ground, glow, over] = buckets(visual);
        ground.clear();
        glow.clear();
        over.clear();
        paintCircleShapes(ground, shapes.ground);
        paintCircleShapes(glow, shapes.glow);
        paintCircleShapes(over, shapes.over);
    },
};
