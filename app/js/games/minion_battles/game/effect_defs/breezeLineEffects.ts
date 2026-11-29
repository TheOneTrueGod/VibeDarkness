/**
 * Breeze line painter (see `game/effects/breezeLines.ts`): a thin streak along the heading that stretches a
 * little and fades as it slides back. The head sits at the effect's position, the tail trails behind it.
 * Registered in `effect_defs/index.ts` by the wind cut step.
 */
import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { BreezeLineEffectData } from '../effects/breezeLines';
import type { IEffectDef, IEffectRenderContext } from './types';

export const breezeLineEffectDef: IEffectDef = {
    createVisual(_effect: Effect, _context: IEffectRenderContext): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, _context: IEffectRenderContext): void {
        const g = visual as Graphics;
        g.clear();
        const data = effect.effectData as unknown as BreezeLineEffectData;
        const p = effect.progress;
        const fade = Math.min(1, p / 0.08) * (1 - p) ** 1.3 * data.alpha;
        const len = data.length * (1 + 0.6 * p);
        g.moveTo(-data.dirX * len, -data.dirY * len);
        g.lineTo(0, 0);
        g.stroke({ color: data.color, width: data.width, alpha: fade, cap: 'round' });
    },
};
