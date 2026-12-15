/**
 * Fade cascades: a run of fading polygons laid down one after another, each fading as the next
 * appears, so the chain reads as a weapon moving through the air. All are spawned at once with
 * staggered `delay`s, so an ability can play the whole cascade on one frame however short its hit
 * window is. Visual only: hits stay with the ability's hitbox.
 *
 * - Arc: slices of a ring (`ArcSegmentFade`). Whirl's arc sweep (`CastBehaviours.ArcSweep`) lays
 *   the same segments one per tick as it strikes, through {@link createArcSegmentEffect}.
 * - Band: sections of a straight bar (`PolygonFade`), e.g. a swing's hitbox bar from
 *   {@link bandAcrossSwing}.
 */

import { Effect } from './Effect';
import { ARC_SEGMENT_EFFECT_TYPE } from '../effect_defs/arcSegmentEffects';
import { POLYGON_FADE_EFFECT_TYPE } from '../effect_defs/polygonFadeEffects';

/** Colour and alpha a segment fades through over its life. */
export interface FadeVisual {
    colorFrom: number;
    colorTo: number;
    /** Default 0.9. */
    alphaFrom?: number;
    /** Default 0. */
    alphaTo?: number;
}

/** Timing and look of a cascade. Geometry comes from the caller. */
export interface FadeCascadeStyle {
    /** Sections across the whole shape. */
    segments: number;
    /** Seconds from the first section to the last. */
    sweepSeconds: number;
    /** Seconds each section stays drawn while it fades. */
    segmentLifetime: number;
    visual: FadeVisual;
}

/** One slice of a ring, in world space. Angles in radians, positive clockwise on screen. */
export interface ArcSlice {
    x: number;
    y: number;
    innerRadius: number;
    outerRadius: number;
    startAngle: number;
    /** Signed: negative turns the other way. */
    sweepAngle: number;
}

/** A straight bar from (x0, y0) to (x1, y1), `thickness` across. Cascades run from end 0 to end 1. */
export interface FadeBand {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    thickness: number;
}

function fadeData(visual: FadeVisual): Record<string, unknown> {
    return {
        colorFrom: visual.colorFrom,
        colorTo: visual.colorTo,
        alphaFrom: visual.alphaFrom ?? 0.9,
        alphaTo: visual.alphaTo ?? 0,
    };
}

/** Seconds between sections, so the last starts `sweepSeconds` after the first. */
function staggerOf(style: FadeCascadeStyle, count: number): number {
    return count > 1 ? style.sweepSeconds / (count - 1) : 0;
}

function sectionCount(style: FadeCascadeStyle): number {
    return Math.max(1, Math.floor(style.segments));
}

/** One fading arc segment. `delay` holds it hidden until it starts. */
export function createArcSegmentEffect(
    slice: ArcSlice,
    visual: FadeVisual,
    lifetime: number,
    delay?: number,
): Effect {
    return new Effect({
        x: slice.x,
        y: slice.y,
        duration: lifetime,
        delay: delay && delay > 0 ? delay : undefined,
        effectType: ARC_SEGMENT_EFFECT_TYPE,
        // Game time, so a pause freezes the whole sweep rather than fading its tail.
        timeDomain: 'world',
        effectData: {
            innerRadius: slice.innerRadius,
            outerRadius: slice.outerRadius,
            startAngle: slice.startAngle,
            sweepAngle: slice.sweepAngle,
            ...fadeData(visual),
        },
    });
}

/** Spawns `style.segments` staggered segments that together cover `arc`, from its start edge onward. */
export function spawnArcCascade(
    engine: { addEffect(effect: Effect): void },
    arc: ArcSlice,
    style: FadeCascadeStyle,
): void {
    const count = sectionCount(style);
    const step = arc.sweepAngle / count;
    const stagger = staggerOf(style, count);
    for (let i = 0; i < count; i++) {
        engine.addEffect(createArcSegmentEffect(
            { ...arc, startAngle: arc.startAngle + step * i, sweepAngle: step },
            style.visual,
            style.segmentLifetime,
            stagger * i,
        ));
    }
}

/** Spawns `style.segments` staggered sections that together fill `band`, from end 0 to end 1. */
export function spawnBandCascade(
    engine: { addEffect(effect: Effect): void },
    band: FadeBand,
    style: FadeCascadeStyle,
): void {
    const count = sectionCount(style);
    const stagger = staggerOf(style, count);
    const dx = band.x1 - band.x0;
    const dy = band.y1 - band.y0;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    // Half the thickness, across the bar.
    const nx = (-dy / len) * (band.thickness / 2);
    const ny = (dx / len) * (band.thickness / 2);
    for (let i = 0; i < count; i++) {
        const ax = band.x0 + (dx * i) / count;
        const ay = band.y0 + (dy * i) / count;
        const bx = band.x0 + (dx * (i + 1)) / count;
        const by = band.y0 + (dy * (i + 1)) / count;
        const cx = (ax + bx) / 2;
        const cy = (ay + by) / 2;
        engine.addEffect(new Effect({
            x: cx,
            y: cy,
            duration: style.segmentLifetime,
            delay: i > 0 ? stagger * i : undefined,
            effectType: POLYGON_FADE_EFFECT_TYPE,
            timeDomain: 'world',
            effectData: {
                points: [
                    ax + nx - cx, ay + ny - cy,
                    bx + nx - cx, by + ny - cy,
                    bx - nx - cx, by - ny - cy,
                    ax - nx - cx, ay - ny - cy,
                ],
                ...fadeData(style.visual),
            },
        }));
    }
}

/**
 * A perpendicular swing's hitbox bar (`PerpendicularSwingHitboxSpec`): from the left end to the
 * right end (`getEndpoints`), the hitbox's `thickness` across, so a band cascade stays inside it.
 */
export function bandAcrossSwing(
    endpoints: { leftX: number; leftY: number; rightX: number; rightY: number },
    thickness: number,
): FadeBand {
    return {
        x0: endpoints.leftX,
        y0: endpoints.leftY,
        x1: endpoints.rightX,
        y1: endpoints.rightY,
        thickness,
    };
}
