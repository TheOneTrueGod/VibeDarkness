import type { GameEngine } from '../../GameEngine';

/** Glyph opacity of a sleeping rune in full light (an awake one is fully opaque). */
export const RUNE_ASLEEP_OPACITY = 0.6;
/** FireLight from which a rune's glyph shows in full: any firelit tile. It fades to nothing below that. */
export const RUNE_READABLE_LIGHT = 1;

/**
 * The light on a tile that reveals a rune: its FireLight, and never more than is seen there (void darkness hides
 * it again). Other light types, e.g. a seal's DarkLight, reveal nothing. Null when the battle has no lighting.
 */
export function runeRevealingLight(
    engine: Pick<GameEngine, 'getLightAt' | 'getLightIntensity'>,
    col: number,
    row: number,
): number | null {
    const fire = engine.getLightIntensity(col, row, 'FireLight');
    const seen = engine.getLightAt(col, row);
    return fire == null || seen == null ? null : Math.min(fire, seen);
}

/**
 * Opacity of a rune's glyph at `lightLevel` (`runeRevealingLight`): only light reveals a rune. Nothing in darkness, awake or
 * not, rising to full (for its state) at `RUNE_READABLE_LIGHT`. Rendering only; no game rule may read it.
 */
export function runeReadability(lightLevel: number, awake: boolean): number {
    const lit = Math.min(1, Math.max(0, lightLevel / RUNE_READABLE_LIGHT));
    return lit * (awake ? 1 : RUNE_ASLEEP_OPACITY);
}
