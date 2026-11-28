/**
 * `ParticleWave` painter (model and spawner in `game/effects/particleWave.ts`): a soft band and a crisp
 * ring rolling outward, with a thin light edge, and the particles it leaves behind. Colours go through
 * `vortexPalette`, so a wave in the Gravity pair matches the Gravity spell circle's particles exactly.
 * Drawn under units, like a spell circle, so the caster stands on it.
 */
import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { particleWaveFrame, type ParticleWaveEffectData } from '../effects/particleWave';
import { vortexPalette } from './gravitySpellCircle';
import type { IEffectDef, IEffectRenderContext } from './types';

export const particleWaveEffectDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual(_effect: Effect, _context: IEffectRenderContext): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, _context: IEffectRenderContext): void {
        const g = visual as Graphics;
        const data = effect.effectData as unknown as ParticleWaveEffectData;
        const c = vortexPalette(data.primaryColor, data.secondaryColor);
        const f = particleWaveFrame(data, effect.progress);
        g.clear();
        if (f.ringAlpha > 0.01) {
            const w = data.ringWidthPx;
            g.circle(0, 0, f.ringRadius);
            g.stroke({ color: c.primary, width: w * 4, alpha: 0.22 * f.ringAlpha });
            g.circle(0, 0, f.ringRadius);
            g.stroke({ color: c.primary, width: w, alpha: 0.85 * f.ringAlpha });
            g.circle(0, 0, f.ringRadius + w * 0.5);
            g.stroke({ color: c.light, width: Math.max(0.5, w * 0.35), alpha: 0.7 * f.ringAlpha });
        }
        for (const q of f.particles) {
            g.circle(q.x, q.y, q.size);
            g.fill({ color: c[q.tone], alpha: q.alpha });
        }
    },
};
