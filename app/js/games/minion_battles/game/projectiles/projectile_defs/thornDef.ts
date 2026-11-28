/**
 * Thorns: a small, sharp isosceles triangle pointed along its flight. One shape, several palettes
 * (`createThornDef`), each its own projectile type:
 * - `thorn` (Nightbloom: pale core, dark green edge) reads as a Garden Heart thorn. Thorn Fans (1601), Spike Ring (1605).
 * - `green_thorn` (green core, deep green edge) reads as a nature thorn. Lanternite Strike (0010).
 */

import { Graphics } from 'pixi.js';
import type { IProjectileDef } from './types';

export const THORN_PROJECTILE_TYPE = 'thorn';
export const GREEN_THORN_PROJECTILE_TYPE = 'green_thorn';

export interface ThornPalette {
    body: number;
    edge: number;
}

/** Triangle points along +x (rotated to the velocity each frame): a long tip, a short base. */
function thornPoints(r: number): number[] {
    return [r * 2.2, 0, -r * 1.2, -r * 0.75, -r * 1.2, r * 0.75];
}

/** A thorn projectile look in `palette`, its point turned to face the way it flies. */
export function createThornDef(palette: ThornPalette): IProjectileDef {
    return {
        createVisual(proj) {
            const r = Math.max(3, proj.radius);
            const g = new Graphics();
            g.poly(thornPoints(r), true);
            g.fill({ color: palette.body, alpha: 0.98 });
            g.poly(thornPoints(r), true);
            g.stroke({ color: palette.edge, width: 1.5, alpha: 0.95, join: 'miter' });
            return g;
        },
        updateVisual(visual, proj) {
            visual.rotation = Math.atan2(proj.velocityY, proj.velocityX);
            visual.scale.set(1);
            visual.alpha = 1;
        },
    };
}

export const thornDef: IProjectileDef = createThornDef({ body: 0xe9d5ff, edge: 0x134e4a });
export const greenThornDef: IProjectileDef = createThornDef({ body: 0x4ade80, edge: 0x14532d });
