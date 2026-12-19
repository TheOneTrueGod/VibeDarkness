/**
 * Homing icons - a few small icons leave a source one after another, arc over to a unit, then grow and fade out on
 * it: "this unit got something out of that". Render-only, with no pause and no engine state (contrast the alpha
 * wolf's `StoryHomingParticleEmitter`, which belongs to a story pause).
 *
 * The whole run is spawned at once as effects with a `delay` each. Painted by `HomingIcon` in
 * `effect_defs/homingIconEffects.ts`, which reads the target's live position each frame, so icons follow a moving
 * unit. Wall time and `pauseBehaviour: 'continue'`, so a run started on the last tick before a pause plane plays out
 * during it. Placement is a pure function of the style and `seed` (never engine RNG). Use it from a unit def with
 * the `homingIcons` visual effect (`visualEffectDef.ts`), or call `createHomingIcons` directly.
 */
import type { EffectImageKey } from '../effectImages';
import { Effect } from './Effect';

export const HOMING_ICON_EFFECT_TYPE = 'HomingIcon';

/** Look and timing of one run. Plain data. */
export interface HomingIconStyle {
    imageKey: EffectImageKey;
    count: number;
    /** Seconds between one icon leaving and the next. */
    intervalSeconds: number;
    flightSeconds: number;
    /** Drawn size (px) in flight. */
    sizePx: number;
    /** Opacity in flight. */
    alpha: number;
    /** Icons start within this far (px) of the source. */
    scatterPx: number;
    /** How high (px) the arc bows above the straight line, as a range. */
    arcPx: readonly [number, number];
    /** Most the arc bows to either side (px). */
    swayPx: number;
    /** On arrival: seconds it takes to fade out while growing to `arriveScale` times its size. */
    arriveSeconds: number;
    arriveScale: number;
}

export const HOMING_ICON_PRESETS = {
    /** Meat off a hunted beast, going to whoever will eat it. */
    food: (): HomingIconStyle => ({
        imageKey: 'food',
        count: 4,
        intervalSeconds: 0.2,
        flightSeconds: 0.9,
        sizePx: 18,
        alpha: 0.9,
        scatterPx: 8,
        arcPx: [30, 60],
        swayPx: 36,
        arriveSeconds: 0.4,
        arriveScale: 2,
    }),
} as const satisfies Record<string, () => HomingIconStyle>;

export type HomingIconPresetName = keyof typeof HOMING_ICON_PRESETS;

/** Per-icon data on the effect. */
export interface HomingIconData {
    imageKey: EffectImageKey;
    originX: number;
    originY: number;
    /** Bezier control point, as an offset from the midpoint of origin and target. */
    bowX: number;
    bowY: number;
    targetUnitId: string;
    /** Where the target was last seen; used once it is gone. */
    targetX: number;
    targetY: number;
    flightSeconds: number;
    sizePx: number;
    alpha: number;
    arriveSeconds: number;
    arriveScale: number;
}

export interface HomingIconPose {
    x: number;
    y: number;
    alpha: number;
    /** Multiplier on `sizePx`. */
    scale: number;
}

/** Seconds an icon takes to appear as it leaves. */
const APPEAR_SECONDS = 0.1;

/** Where an icon is `elapsed` seconds after it left, with its target at `target`. */
export function homingIconPose(data: HomingIconData, elapsed: number, target: { x: number; y: number }): HomingIconPose {
    if (elapsed < 0) return { x: data.originX, y: data.originY, alpha: 0, scale: 1 };
    if (elapsed >= data.flightSeconds) {
        const p = Math.min(1, (elapsed - data.flightSeconds) / data.arriveSeconds);
        return { x: target.x, y: target.y, alpha: data.alpha * (1 - p), scale: 1 + (data.arriveScale - 1) * p };
    }
    const t = elapsed / data.flightSeconds;
    // Ease in and out a little, so it lifts off and lands rather than sliding at one speed.
    const e = t * t * (3 - 2 * t);
    const controlX = (data.originX + target.x) / 2 + data.bowX;
    const controlY = (data.originY + target.y) / 2 + data.bowY;
    const m = 1 - e;
    return {
        x: m * m * data.originX + 2 * m * e * controlX + e * e * target.x,
        y: m * m * data.originY + 2 * m * e * controlY + e * e * target.y,
        alpha: data.alpha * Math.min(1, elapsed / APPEAR_SECONDS),
        scale: 1,
    };
}

/** Deterministic value in [0, 1) for icon `index`, `slot` of one run. */
function hash01(seed: number, index: number, slot: number): number {
    let t = (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(slot + 1, 0x85ebca77)) | 0;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** One run of icons from (`x`, `y`) to `target`. Add each to the engine. */
export function createHomingIcons(params: {
    x: number;
    y: number;
    target: { id: string; x: number; y: number };
    style: HomingIconStyle;
    seed: number;
}): Effect[] {
    const { x, y, target, style, seed } = params;
    return Array.from({ length: style.count }, (_, i) => {
        const angle = hash01(seed, i, 0) * Math.PI * 2;
        const distance = Math.sqrt(hash01(seed, i, 1)) * style.scatterPx;
        const data: HomingIconData = {
            imageKey: style.imageKey,
            originX: x + Math.cos(angle) * distance,
            originY: y + Math.sin(angle) * distance,
            bowX: (hash01(seed, i, 2) * 2 - 1) * style.swayPx,
            bowY: -(style.arcPx[0] + (style.arcPx[1] - style.arcPx[0]) * hash01(seed, i, 3)),
            targetUnitId: target.id,
            targetX: target.x,
            targetY: target.y,
            flightSeconds: style.flightSeconds,
            sizePx: style.sizePx,
            alpha: style.alpha,
            arriveSeconds: style.arriveSeconds,
            arriveScale: style.arriveScale,
        };
        return new Effect({
            x: data.originX,
            y: data.originY,
            delay: i * style.intervalSeconds,
            duration: style.flightSeconds + style.arriveSeconds,
            effectType: HOMING_ICON_EFFECT_TYPE,
            pauseBehaviour: 'continue',
            effectData: { ...data },
        });
    });
}
