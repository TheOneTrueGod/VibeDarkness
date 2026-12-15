/**
 * One filled polygon that shifts colour and fades over its life. A band cascade
 * (`game/effects/fadeCascade.ts`) spawns a staggered run of them along a swing's bar.
 *
 * Data: `points` (flat [x0, y0, x1, y1, ...], relative to the effect's position),
 * `colorFrom`, `colorTo`, `alphaFrom`, `alphaTo`. Draws nothing until the effect's `delay` elapses.
 */
import { Container, Graphics } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { IEffectDef, IEffectRenderContext } from './types';
import { lerp, lerpColor, numberOr } from './arcSegmentEffects';

export const POLYGON_FADE_EFFECT_TYPE = 'PolygonFade';

export const polygonFadeEffectDef: IEffectDef = {
    createVisual(): Container {
        return new Graphics();
    },
    updateVisual(visual, effect: Effect, _context: IEffectRenderContext): void {
        const g = visual as Graphics;
        g.clear();
        if (effect.delay !== undefined && effect.elapsed < effect.delay) return;
        const data = effect.effectData;
        const points = data?.points;
        if (!Array.isArray(points) || points.length < 6) return;
        const t = effect.progress;
        const color = lerpColor(numberOr(data, 'colorFrom', 0xffffff), numberOr(data, 'colorTo', 0xffffff), t);
        const alpha = lerp(numberOr(data, 'alphaFrom', 1), numberOr(data, 'alphaTo', 0), t);
        g.poly(points as number[]);
        g.fill({ color, alpha });
    },
};
