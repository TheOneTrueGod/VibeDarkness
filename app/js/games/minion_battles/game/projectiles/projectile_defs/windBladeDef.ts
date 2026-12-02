/**
 * Wind blade projectiles (Winddancer look, artbook plan 0014): a thin Crescent blade and a spinning
 * Whirling edge disc. Colours come from the Winddancer theme (primary body, secondary edge), so another
 * tree can reuse the defs under its own theme by registering a variant.
 *
 * Facing is read from the CURRENT velocity every frame, so a curving blade turns as it flies.
 * On expiry both spawn a `createWindScatter` through the def's `onExpire` hook.
 */

import { Container, Graphics } from 'pixi.js';
import type { IProjectileDef } from './types';
import { WINDDANCER_THEME } from '../../../themes/abilityThemes';
import { resolveAbilityTheme } from '../../../themes/abilityTheme';
import { createWindScatter, windCutColors } from '../../effects/windCut';
import type { Projectile } from '../Projectile';
import type { Effect } from '../../effects/Effect';

export const WIND_CRESCENT_PROJECTILE_TYPE = 'wind_crescent';
export const WIND_WHIRL_PROJECTILE_TYPE = 'wind_whirl';

const THEME = resolveAbilityTheme(WINDDANCER_THEME);
const BODY = THEME.primaryNum;
const EDGE = THEME.secondaryNum;

/** Blades on the Whirling edge disc. */
const WHIRL_BLADES = 3;
/** Disc spin in radians per second of game time. */
const WHIRL_SPIN_RAD_PER_SEC = 14;

/** Range-end break-up: the blade thins into a few short lines and specks. Deterministic, render-only. */
function scatterOnExpire(proj: Projectile, engine: { addEffect?: (effect: Effect) => void }): void {
    engine.addEffect?.(createWindScatter(proj.x, proj.y, Math.atan2(proj.velocityY, proj.velocityX), windCutColors()));
}

/** Points of a crescent facing +x: outer arc bulging forward, inner arc cut back. */
function crescentPoints(r: number): number[] {
    const pts: number[] = [];
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
        const a = -Math.PI / 2 + (i / steps) * Math.PI;
        pts.push(Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.3);
    }
    for (let i = steps; i >= 0; i--) {
        const a = -Math.PI / 2 + (i / steps) * Math.PI;
        pts.push(Math.cos(a) * r * 0.7 - r * 0.2, Math.sin(a) * r * 1.2);
    }
    return pts;
}

export const windCrescentDef: IProjectileDef = {
    createVisual(proj) {
        const root = new Container();
        const r = Math.max(4, proj.radius);
        const glow = new Graphics();
        glow.circle(0, 0, r * 1.6);
        glow.fill({ color: EDGE, alpha: 0.14 });
        root.addChild(glow);

        const blade = new Graphics();
        const pts = crescentPoints(r);
        blade.poly(pts, true);
        blade.fill({ color: BODY, alpha: 0.95 });
        blade.poly(pts, true);
        blade.stroke({ color: EDGE, width: 1.5, alpha: 0.95 });
        root.addChild(blade);
        return root;
    },
    updateVisual(visual, proj) {
        visual.rotation = Math.atan2(proj.velocityY, proj.velocityX);
    },
    onExpire: scatterOnExpire,
};

export const windWhirlDef: IProjectileDef = {
    createVisual(proj) {
        const root = new Container();
        const r = Math.max(5, proj.radius);
        const glow = new Graphics();
        // The filled circle is the collision radius. The renderer scales this visual when the
        // station grows the radius, so the circle stays on the hitbox and the aim preview.
        glow.circle(0, 0, r);
        glow.fill({ color: EDGE, alpha: 0.14 });
        root.addChild(glow);

        // The spinning part is its own child so the glow stays still.
        const disc = new Graphics();
        for (let i = 0; i < WHIRL_BLADES; i++) {
            const a = (i / WHIRL_BLADES) * Math.PI * 2;
            const tip = r;
            const pts = [
                Math.cos(a) * tip, Math.sin(a) * tip,
                Math.cos(a + 0.9) * r * 0.55, Math.sin(a + 0.9) * r * 0.55,
                0, 0,
            ];
            disc.poly(pts, true);
            disc.fill({ color: BODY, alpha: 0.95 });
            disc.poly(pts, true);
            disc.stroke({ color: EDGE, width: 1.2, alpha: 0.95 });
        }
        root.addChild(disc);
        return root;
    },
    updateVisual(visual, _proj, gameTime) {
        // Spin the disc (child 1) from game time so it freezes with the game; keep the root unrotated.
        const disc = visual.children[1];
        if (disc) disc.rotation = gameTime * WHIRL_SPIN_RAD_PER_SEC;
    },
    onExpire: scatterOnExpire,
};
