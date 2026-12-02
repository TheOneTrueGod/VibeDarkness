/**
 * Breeze lines - thin streaks laid along a heading that slide back opposite the motion while they fade. The
 * Winddancer's movement look (plan 0014: "Breeze lines"), built as a reusable particle: shed behind a
 * dashing unit (`BuffParticleAuraDef.breeze`), left behind a projectile (`ProjectileParticleTrailDef` with
 * `kind: 'breeze'`) or along the edge of a wind cut (`windCut.ts`).
 *
 * A line is described by a {@link BreezeLineStyle}. Colours alternate between the entries of `colors`
 * (the Winddancer green and the wind gray). Spawned lines are render-only {@link Effect}s of type
 * {@link BREEZE_LINE_EFFECT_TYPE}; the painter is `effect_defs/breezeLineEffects.ts`.
 *
 * Purely visual: never serialized, never touches engine RNG. Callers pass their own hash-seeded RNG
 * (`moteRng(hashMoteSeed(id))`, see `motes.ts`).
 */
import { Effect } from './Effect';
import { getThemeById } from '../../themes/abilityTheme';
import { WIND_GRAY } from '../../themes/abilityThemes';
import { cssHexToNumber } from '../../themes/colorUtils';

export const BREEZE_LINE_EFFECT_TYPE = 'BreezeLine';

export interface BreezeLineStyle {
    /** Line colours (0xRRGGBB); each line picks one at random, so a pair alternates. */
    colors: readonly number[];
    /** Min and max line length in px at spawn (the painter stretches it as the line fades). */
    lengthPx: [number, number];
    /** Stroke width in px (each line varies a little around it). */
    widthPx: number;
    /** Wall seconds each line lives. */
    lifeSec: number;
    /** Pixels a line slides back, opposite the heading, over its life. Negative slides it forward. */
    slidePx: number;
    /** Peak opacity (0..1). */
    alpha: number;
    /** Max sideways offset either side of the spawn point, in px. */
    spreadPx: number;
}

/** Data stored on a {@link BREEZE_LINE_EFFECT_TYPE} effect. `dirX/dirY` is the heading (unit vector). */
export interface BreezeLineEffectData {
    color: number;
    dirX: number;
    dirY: number;
    length: number;
    width: number;
    alpha: number;
}

function windColours(): number[] {
    return [getThemeById('winddancer').primaryNum, cssHexToNumber(WIND_GRAY)];
}

/** Named presets. Colours come from the Winddancer theme and `WIND_GRAY`, never hard-coded. */
export const BREEZE_LINE_PRESETS = {
    /** A Winddancer's own dash, blade and cut trails. */
    winddancer: (): BreezeLineStyle => ({
        colors: windColours(),
        lengthPx: [7, 18],
        widthPx: 0.9,
        lifeSec: 0.5,
        slidePx: 12,
        alpha: 0.85,
        spreadPx: 5,
    }),
    /**
     * Wind pushing things along: shorter-lived lines that rush forward along the heading instead of
     * falling behind, as on Swift Dash's wings.
     */
    windPush: (): BreezeLineStyle => ({
        colors: windColours(),
        lengthPx: [8, 16],
        widthPx: 0.9,
        lifeSec: 0.3,
        slidePx: -40,
        alpha: 0.8,
        spreadPx: 0,
    }),
    /** The same look, meant to be emitted at a low rate on any unit with Swift movement. */
    swift: (): BreezeLineStyle => ({
        colors: windColours(),
        lengthPx: [7, 18],
        widthPx: 0.9,
        lifeSec: 0.5,
        slidePx: 12,
        alpha: 0.85,
        spreadPx: 5,
    }),
} as const;

/**
 * One breeze line at (x, y) heading along `heading` (radians). Spawned at the head: it slides back opposite
 * the heading as it fades. `pauseBehaviour: 'continue'`, so lines keep drifting while the battle is paused.
 */
export function createBreezeLine(x: number, y: number, heading: number, style: BreezeLineStyle, rand: () => number): Effect {
    const dirX = Math.cos(heading);
    const dirY = Math.sin(heading);
    const side = (rand() * 2 - 1) * style.spreadPx;
    const sx = x - dirY * side;
    const sy = y + dirX * side;
    const [minLen, maxLen] = style.lengthPx;
    const color = style.colors[Math.min(style.colors.length - 1, Math.floor(rand() * style.colors.length))] ?? 0xffffff;
    const data: BreezeLineEffectData = {
        color,
        dirX,
        dirY,
        length: minLen + (maxLen - minLen) * rand(),
        width: style.widthPx * (0.7 + 0.8 * rand()),
        alpha: style.alpha,
    };
    const slide = style.slidePx * (0.7 + 0.6 * rand());
    const fx = new Effect({
        startX: sx,
        startY: sy,
        x: sx - dirX * slide,
        y: sy - dirY * slide,
        duration: style.lifeSec * (0.8 + 0.4 * rand()),
        effectType: BREEZE_LINE_EFFECT_TYPE,
        pauseBehaviour: 'continue',
        effectData: { ...data },
    });
    // Traveling effects are constructed at their end point; place it at the start for its first draw.
    fx.x = sx;
    fx.y = sy;
    return fx;
}
