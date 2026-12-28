/**
 * The colours a panel lit from below is painted with, derived from an ability theme. The battle dock's frame uses
 * them in the colours of the hero's core (`ui/components/battleDock/coreFrame.ts`).
 */
import { luminance, themeGlowPair, type ResolvedAbilityTheme } from './abilityTheme';
import { cssHexToNumber, darkenCssHex, mixCssHex, numberToCssHex } from './colorUtils';

export interface FrameGlow {
    /** The light pooled at the foot of the panel, and where it fades into the navy. */
    pool: string;
    fade: string;
    /** The border at the foot, then further up. */
    edge: string;
    rim: string;
    /** The hot line along the bottom edge, and the glow round it. */
    line: string;
    lineGlow: string;
    /** 0 to 1: how much of the light is shown round the panel and on its edge. */
    strength: number;
}

/** Lantern Light as first drawn, in amber. The Light core keeps it exactly. */
export const AMBER_GLOW: FrameGlow = { pool: '#8a5a1e', fade: '#3a2a35', edge: '#fcd34d', rim: '#f59e0b', line: '#fff7d6', lineGlow: '#fde68a', strength: 1 };
export const PANEL_NAVY = '#121a33';
/** How bright the pool is, so every theme lights its panel as strongly as the amber does. */
const POOL_LUMINANCE = 0.37;

const lum = (hex: string) => luminance(cssHexToNumber(hex));

/** `hex` darkened, or mixed toward `lighter`, until it is as bright as the pool should be. */
function poolColor(hex: string, lighter: string): string {
    const from = lum(hex);
    if (from >= POOL_LUMINANCE) return darkenCssHex(hex, POOL_LUMINANCE / from);
    return mixCssHex(hex, lighter, (POOL_LUMINANCE - from) / Math.max(0.01, lum(lighter) - from));
}

/** The theme's darker colour is the pool and its lighter one the edge, whichever is primary. One-colour themes get a paler edge. */
export function frameGlowOf(theme: ResolvedAbilityTheme): FrameGlow {
    const pair = themeGlowPair(theme);
    const dark = numberToCssHex(pair.dark);
    const twoTone = pair.light !== pair.dark;
    const edge = twoTone ? numberToCssHex(pair.light) : mixCssHex(dark, '#ffffff', 0.4);
    const pool = poolColor(dark, edge);
    return {
        pool,
        fade: mixCssHex(pool, PANEL_NAVY, 0.68),
        edge,
        rim: twoTone ? mixCssHex(dark, edge, 0.5) : dark,
        line: mixCssHex(edge, '#ffffff', 0.75),
        lineGlow: mixCssHex(edge, '#ffffff', 0.3),
        strength: 1,
    };
}

/** A fainter glow: the fills and border move toward the navy, and `strength` fades the light round them. */
export function dimFrameGlow(glow: FrameGlow, strength: number): FrameGlow {
    const dim = (hex: string, keep: number) => mixCssHex(PANEL_NAVY, hex, keep);
    return { ...glow, pool: dim(glow.pool, strength), fade: dim(glow.fade, strength), edge: dim(glow.edge, 2 * strength), rim: dim(glow.rim, 2 * strength), strength };
}
