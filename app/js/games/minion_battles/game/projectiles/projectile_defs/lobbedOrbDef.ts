/**
 * Lobbed orb: a round glob (body, bright core, dark rim) that rises and falls along a parabola over its
 * flight. Thornbinder's bramble spike and the Husk's disease glob are presets of it.
 *
 * `alpha` fades the whole orb. `pulse` breathes its size on WALL time, so the pulse keeps playing
 * while the game is paused (it is render-only and never touches gameplay state).
 */

import { Graphics } from 'pixi.js';
import type { IProjectileDef } from './types';

export interface LobbedOrbPulse {
    /** Wall seconds per full grow-and-shrink cycle. */
    periodSec: number;
    /** Peak scale change either side of 1 (0.1 = 90%..110%). */
    scaleAmplitude: number;
}

export interface LobbedOrbStyle {
    bodyColor: number;
    coreColor: number;
    rimColor: number;
    /** Opacity of the whole orb (default 1). */
    alpha?: number;
    /** Optional wall-time size pulse. */
    pulse?: LobbedOrbPulse;
}

function wallSeconds(): number {
    return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
}

/** Scale at `wallSec` for a pulse (1 with none). Exported for tests. */
export function lobbedOrbPulseScale(pulse: LobbedOrbPulse | undefined, wallSec: number): number {
    if (!pulse || pulse.periodSec <= 0) return 1;
    return 1 + pulse.scaleAmplitude * Math.sin((wallSec / pulse.periodSec) * Math.PI * 2);
}

export function createLobbedOrbDef(style: LobbedOrbStyle): IProjectileDef {
    const alpha = style.alpha ?? 1;
    return {
        createVisual(proj) {
            const g = new Graphics();
            g.circle(0, 0, proj.radius);
            g.fill({ color: style.bodyColor, alpha: 0.95 });
            g.circle(0, 0, proj.radius * 0.5);
            g.fill({ color: style.coreColor, alpha: 0.98 });
            g.circle(0, 0, proj.radius + 1);
            g.stroke({ color: style.rimColor, width: 1, alpha: 0.8 });
            return g;
        },
        updateVisual(visual, proj) {
            if (proj.maxDistance > 0) {
                const t = Math.min(1, proj.distanceTraveled / proj.maxDistance);
                const arcH = proj.arcHeight ?? Math.min(proj.maxDistance * 0.4, 100);
                visual.y = proj.y - 4 * t * (1 - t) * arcH;
            }
            visual.rotation = 0;
            visual.scale.set(lobbedOrbPulseScale(style.pulse, wallSeconds()));
            visual.alpha = alpha;
        },
    };
}
