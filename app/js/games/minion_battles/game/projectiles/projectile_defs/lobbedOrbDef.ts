/**
 * Lobbed orb: a round glob (body, bright core, dark rim) that rises and falls along a parabola over its
 * flight. Thornbinder's bramble spike and the Husk's disease glob are presets of it.
 *
 * `alpha` fades the whole orb and `sizeScale` shrinks or grows how it is drawn (the hit radius is unchanged).
 * `pulse` breathes its drawn radius on WALL time, so the pulse keeps playing while the game is paused (it is
 * render-only and never touches gameplay state).
 */

import { Container, Graphics } from 'pixi.js';
import { projectileArcLiftPx } from '../projectileArc';
import type { IProjectileDef } from './types';

export interface LobbedOrbPulse {
    /** Wall seconds per full grow-and-shrink cycle. */
    periodSec: number;
    /** Peak change of the drawn radius either side of its resting size, in px. */
    radiusPx: number;
}

export interface LobbedOrbStyle {
    bodyColor: number;
    coreColor: number;
    rimColor: number;
    /** Opacity of the whole orb (default 1). */
    alpha?: number;
    /** Drawn size as a share of the projectile's radius (default 1). */
    sizeScale?: number;
    /** Optional wall-time size pulse. */
    pulse?: LobbedOrbPulse;
}

function wallSeconds(): number {
    return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
}

/** The dark rim's outer edge sits this far outside the projectile radius. */
const RIM_OUTSET_PX = 1.5;

/** Scale factor at `wallSec` that moves a `drawnRadiusPx` circle by the pulse (1 with none). Exported for tests. */
export function lobbedOrbPulseScale(pulse: LobbedOrbPulse | undefined, wallSec: number, drawnRadiusPx: number): number {
    if (!pulse || pulse.periodSec <= 0 || drawnRadiusPx <= 0) return 1;
    return 1 + (pulse.radiusPx * Math.sin((wallSec / pulse.periodSec) * Math.PI * 2)) / drawnRadiusPx;
}

export function createLobbedOrbDef(style: LobbedOrbStyle): IProjectileDef {
    const alpha = style.alpha ?? 1;
    const sizeScale = style.sizeScale ?? 1;
    return {
        createVisual(proj) {
            const g = new Graphics();
            g.circle(0, 0, proj.radius);
            g.fill({ color: style.bodyColor, alpha: 0.95 });
            g.circle(0, 0, proj.radius * 0.5);
            g.fill({ color: style.coreColor, alpha: 0.98 });
            g.circle(0, 0, proj.radius + 1);
            g.stroke({ color: style.rimColor, width: 1, alpha: 0.8 });
            // The renderer owns the outer container's scale (growth); size and pulse live on the child.
            const visual = new Container();
            visual.addChild(g);
            return visual;
        },
        updateVisual(visual, proj) {
            visual.y = proj.y - projectileArcLiftPx(proj);
            visual.rotation = 0;
            const drawnRadius = (proj.radius + RIM_OUTSET_PX) * sizeScale;
            visual.children[0]?.scale.set(sizeScale * lobbedOrbPulseScale(style.pulse, wallSeconds(), drawnRadius));
            visual.alpha = alpha;
        },
    };
}
