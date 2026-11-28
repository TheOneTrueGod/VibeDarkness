/**
 * `Speck` painter (spawner in `game/effects/specks.ts`): one palette dot, coloured through `vortexPalette`
 * so it matches the spell circle of the same pair. Fades in and out with `speckAlpha`.
 */
import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { speckAlpha, type SpeckEffectData } from '../effects/specks';
import { vortexPalette } from './gravitySpellCircle';
import type { IEffectDef, IEffectRenderContext } from './types';

export const speckEffectDef: IEffectDef = {
    createVisual(_effect: Effect, _context: IEffectRenderContext): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, _context: IEffectRenderContext): void {
        const g = visual as Graphics;
        const data = effect.effectData as unknown as SpeckEffectData;
        const alpha = speckAlpha(effect.progress);
        g.clear();
        if (alpha <= 0.01) return;
        const color = vortexPalette(data.primaryColor, data.secondaryColor)[data.tone];
        g.circle(0, 0, data.size);
        g.fill({ color, alpha });
    },
};
