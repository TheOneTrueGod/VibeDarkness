/**
 * Specks - small palette dots that fade in, drift a little and fade out. Render-only. The loose particle
 * that matches a spell circle's own: colours are a primary/secondary pair the painter expands through
 * `vortexPalette` (primary, secondary and a light tone), the same as the Gravity vortex and `ParticleWave`.
 * Painted by `Speck` in `effect_defs/speckEffects.ts`.
 *
 * Users: a particle aura's `specks` (shed at random points over a unit's circle, Gravity Shield), and
 * forced-move trails (`forcedMoveTrails.ts`, left behind a Force Push flight or a Collapse pull).
 */
import { Effect } from './Effect';

export const SPECK_EFFECT_TYPE = 'Speck';

/** Palette slot a speck is painted with. */
export type SpeckTone = 'primary' | 'secondary' | 'light';

/** Look and life of a speck. Plain data, so it can sit on a serialized buff's particle aura. */
export interface SpeckStyle {
    primaryColor: number;
    secondaryColor: number;
    /** Radius range in px (default 0.8-1.7). */
    sizePx?: readonly [number, number];
    /** Life range in seconds (default 0.4-0.8). */
    seconds?: readonly [number, number];
    /** Most it drifts over its life, in a random direction, in px (default 4). */
    driftPx?: number;
    /** Share in the secondary colour (default 0.4). */
    secondaryShare?: number;
    /** Share in the light colour (default 0.2). The rest are primary. */
    lightShare?: number;
}

export interface SpeckEffectData {
    primaryColor: number;
    secondaryColor: number;
    tone: SpeckTone;
    size: number;
}

export const SPECK_DEFAULTS = {
    sizePx: [0.8, 1.7] as const,
    seconds: [0.4, 0.8] as const,
    driftPx: 4,
    secondaryShare: 0.4,
    lightShare: 0.2,
} as const;

/** Tone for a roll in [0, 1). */
export function speckTone(style: SpeckStyle, roll: number): SpeckTone {
    const light = style.lightShare ?? SPECK_DEFAULTS.lightShare;
    const secondary = style.secondaryShare ?? SPECK_DEFAULTS.secondaryShare;
    if (roll < light) return 'light';
    return roll < light + secondary ? 'secondary' : 'primary';
}

/** Alpha at life share `p`: a quick fade in, then out. */
export function speckAlpha(p: number): number {
    if (p <= 0 || p >= 1) return 0;
    return Math.min(1, p / 0.12) * Math.pow(1 - p, 1.2);
}

/**
 * One speck at (`x`, `y`). `rand` returns [0, 1); callers pass their own seeded generator (no Math.random
 * in game code). Wall time with `pauseBehaviour: 'continue'`, like the particle-aura orbs emitted beside it.
 */
export function createSpeck(x: number, y: number, style: SpeckStyle, rand: () => number): Effect {
    const [minSize, maxSize] = style.sizePx ?? SPECK_DEFAULTS.sizePx;
    const [minLife, maxLife] = style.seconds ?? SPECK_DEFAULTS.seconds;
    const drift = (style.driftPx ?? SPECK_DEFAULTS.driftPx) * rand();
    const angle = rand() * Math.PI * 2;
    const data: SpeckEffectData = {
        primaryColor: style.primaryColor,
        secondaryColor: style.secondaryColor,
        tone: speckTone(style, rand()),
        size: minSize + (maxSize - minSize) * rand(),
    };
    const fx = new Effect({
        startX: x,
        startY: y,
        x: x + Math.cos(angle) * drift,
        y: y + Math.sin(angle) * drift,
        duration: minLife + (maxLife - minLife) * rand(),
        effectType: SPECK_EFFECT_TYPE,
        pauseBehaviour: 'continue',
        effectData: { ...data },
    });
    // Travelling effects are built at their end point; draw the first frame at the start.
    fx.x = x;
    fx.y = y;
    return fx;
}
