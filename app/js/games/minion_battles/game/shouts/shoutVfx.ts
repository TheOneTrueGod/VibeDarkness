/**
 * Shouts: a word or a rune glyph that pops above a point, rises and fades (chess move notation, a creature calling
 * out a rune). Render-only; the painter is `game/effect_defs/shoutEffects.ts`. See `AGENTS.md` in this folder.
 */

import type { EngineContext } from '../EngineContext';
import { Effect } from '../effects/Effect';
import { SHOUT_EFFECT_TYPE, type ShoutData } from '../effect_defs/shoutEffects';

export type ShoutContent = { kind: 'text'; text: string } | { kind: 'rune'; symbol: number };

export interface ShoutStyle {
    color: number;
    glow: number;
    /** Bigger, heavier look that lingers longer. */
    emphasis?: boolean;
    /** Overrides the default lifetime (1.1 s, or 1.5 s with `emphasis`). */
    durationSec?: number;
}

/** The least an engine needs to show a shout (test stubs may have no `addEffect`). */
export type ShoutVfxEngine = Pick<EngineContext, 'gameTime'> & {
    addEffect?(effect: Effect): void;
};

/**
 * Shout `content` above a body of `radius` at `at`. `at` is copied, so the shout stays where it was made and can
 * outlive the unit that made it. Nothing is drawn until `delaySec` has passed. Holds at a pause plane.
 */
export function spawnShoutVfx(
    engine: ShoutVfxEngine,
    at: { x: number; y: number; radius: number },
    content: ShoutContent,
    style: ShoutStyle,
    delaySec?: number,
): void {
    if (content.kind === 'text' && !content.text) return;
    const data: ShoutData = {
        content: { ...content },
        color: style.color,
        glow: style.glow,
        emphasis: style.emphasis ?? false,
    };
    engine.addEffect?.(
        new Effect({
            x: at.x,
            y: at.y - at.radius - 6,
            duration: style.durationSec ?? (style.emphasis ? 1.5 : 1.1),
            ...(delaySec ? { delay: delaySec } : {}),
            effectType: SHOUT_EFFECT_TYPE,
            effectData: { ...data },
            pauseBehaviour: 'hold',
        }),
    );
}
