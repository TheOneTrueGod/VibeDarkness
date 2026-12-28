import { describe, expect, it } from 'vitest';
import { luminance, resolveAbilityTheme, themeGlowPair } from './abilityTheme';
import { ARMORY_THEME } from './abilityThemes';
import { cssHexToNumber, numberToCssHex } from './colorUtils';
import { dimFrameGlow, frameGlowOf, PANEL_NAVY } from './frameGlow';

const theme = resolveAbilityTheme(ARMORY_THEME);

function distanceToNavy(hex: string): number {
    const a = cssHexToNumber(hex);
    const b = cssHexToNumber(PANEL_NAVY);
    return [16, 8, 0].reduce((sum, shift) => sum + Math.abs(((a >> shift) & 255) - ((b >> shift) & 255)), 0);
}

describe('frameGlowOf', () => {
    it('lights the pool with the darker colour of a two-tone theme and the edge with the lighter one', () => {
        const pair = themeGlowPair(theme);
        const glow = frameGlowOf(theme);

        expect(glow.edge).toBe(numberToCssHex(pair.light));
        expect(luminance(cssHexToNumber(glow.pool))).toBeLessThan(luminance(cssHexToNumber(glow.edge)));
        const swapped = resolveAbilityTheme({ ...ARMORY_THEME, primary: ARMORY_THEME.secondary!, secondary: ARMORY_THEME.primary });
        expect(frameGlowOf(swapped)).toEqual(glow);
    });

    it('dims the fills and border toward the navy', () => {
        const glow = frameGlowOf(theme);
        const faint = dimFrameGlow(glow, 0.2);

        for (const key of ['pool', 'fade', 'edge', 'rim'] as const) {
            expect(distanceToNavy(faint[key])).toBeLessThan(distanceToNavy(glow[key]));
        }
        expect(faint.strength).toBe(0.2);
    });
});
