import { WALL_CRYSTAL_LIGHT_AMOUNT } from '../../../storylines/specialTileDefs';

/** Glyph opacity of a sleeping rune in full darkness (an awake one is fully opaque). */
export const RUNE_ASLEEP_OPACITY = 0.6;
/** Share of the glyph's opacity left once its tile is lit as brightly as the middle of a wall crystal's light. */
export const RUNE_LIT_SHARE = 0.06;

/**
 * Opacity of a rune's glyph on a tile at `lightLevel`: runes hide in light. Full (for its state) in darkness,
 * fading to almost nothing at a wall crystal's light level. Rendering only; no game rule may read it.
 */
export function runeReadability(lightLevel: number, awake: boolean): number {
    const lit = Math.min(1, Math.max(0, lightLevel / WALL_CRYSTAL_LIGHT_AMOUNT));
    const full = awake ? 1 : RUNE_ASLEEP_OPACITY;
    return full * (1 - lit * (1 - RUNE_LIT_SHARE));
}
