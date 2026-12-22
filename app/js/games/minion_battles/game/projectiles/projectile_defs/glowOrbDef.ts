/**
 * Glow orb: a small pulsing ball of energy (body, bright core, rim) that can pop in a ring when it ends.
 * Energy Blast and the light orb are presets of it.
 */

import { Graphics } from 'pixi.js';
import { Effect } from '../../effects/Effect';
import type { IProjectileDef } from './types';

export interface GlowOrbStyle {
    bodyColor: number;
    coreColor: number;
    rimColor: number;
    /** Ring drawn where the projectile ends (range end, wall or hit). Omit when the ability draws its own. */
    endRing?: { radius: number; durationSec: number };
}

export function createGlowOrbDef(style: GlowOrbStyle): IProjectileDef {
    const { endRing } = style;
    return {
        createVisual(proj) {
            const g = new Graphics();
            g.circle(0, 0, proj.radius);
            g.fill({ color: style.bodyColor, alpha: 0.95 });
            g.circle(0, 0, proj.radius * 0.65);
            g.fill({ color: style.coreColor, alpha: 0.85 });
            g.circle(0, 0, proj.radius * 1.25);
            g.stroke({ color: style.rimColor, width: 2, alpha: 0.8 });
            return g;
        },
        updateVisual(visual, _proj, gameTime) {
            const pulse = (Math.sin(gameTime * 16) + 1) / 2;
            visual.scale.set(0.9 + pulse * 0.3);
            visual.alpha = 0.8 + pulse * 0.2;
        },
        ...(endRing
            ? {
                onExpire(proj, engine) {
                    engine.addEffect?.(new Effect({
                        x: proj.x,
                        y: proj.y,
                        duration: endRing.durationSec,
                        effectType: 'Explosion',
                        effectRadius: endRing.radius,
                        effectProperties: { radius: endRing.radius, color: style.rimColor, direction: 'expand', shape: 'ring' },
                    }));
                },
            } satisfies Pick<IProjectileDef, 'onExpire'>
            : {}),
    };
}

export const energyBlastDef = createGlowOrbDef({ bodyColor: 0x93e7ff, coreColor: 0xd8f7ff, rimColor: 0x63d7ff });

/** A small ball of warm light. */
export const LIGHT_ORB_PROJECTILE_TYPE = 'light_orb';
export const lightOrbDef = createGlowOrbDef({
    bodyColor: 0xffe066,
    coreColor: 0xfffbe6,
    rimColor: 0xfacc15,
    endRing: { radius: 16, durationSec: 0.25 },
});
