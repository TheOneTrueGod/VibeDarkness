/**
 * `AbsorbParticle` painter (spawner and motion in `game/effects/absorbBurst.ts`): one faceted chip that
 * bursts out, hangs, then flies into its target unit, read live through `getUnitPosition`. Drawn as
 * vector facets (the `rockChip` effect art's shape) so it needs no texture.
 */
import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { absorbParticlePose, type AbsorbParticleData } from '../effects/absorbBurst';
import type { IEffectDef, IEffectRenderContext } from './types';

/** Facets of a unit-size chip centred on 0,0 (from `assets/effects/rockChip.svg`, 64px art, centre 33,30). */
const CHIP_FACETS = {
    mid: [-19, -2, -7, -12, 11, -8, -1, 16, -15, 12],
    dark: [5, 14, 19, 0, 11, -8, -1, 16],
    light: [-7, -12, 5, -18, 19, -8, 11, -8],
} as const;
const CHIP_ART_PX = 38;

function facet(g: Graphics, points: readonly number[], scale: number, color: number, alpha: number): void {
    g.poly(points.map((v) => v * scale));
    g.fill({ color, alpha });
}

export const absorbParticleEffectDef: IEffectDef = {
    createVisual(_effect: Effect, _context: IEffectRenderContext): Container {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
        const g = visual as Graphics;
        const data = effect.effectData as unknown as AbsorbParticleData;
        const target = context.getUnitPosition?.(data.targetUnitId) ?? { x: data.fallbackX, y: data.fallbackY };
        const pose = absorbParticlePose(data, effect.elapsed - (effect.delay ?? 0), target);
        g.clear();
        g.x = pose.x;
        g.y = pose.y;
        g.rotation = pose.rotation;
        if (pose.alpha <= 0.01 || pose.scale <= 0) return;
        const s = (data.size * pose.scale) / CHIP_ART_PX;
        facet(g, CHIP_FACETS.mid, s, data.colors.mid, pose.alpha);
        facet(g, CHIP_FACETS.dark, s, data.colors.dark, pose.alpha);
        facet(g, CHIP_FACETS.light, s, data.colors.light, pose.alpha);
    },
};
