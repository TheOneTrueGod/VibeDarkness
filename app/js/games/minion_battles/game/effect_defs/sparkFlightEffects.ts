/** Painter of spark flights (`game/effects/sparkFlight.ts`). Drawn from the effect's own time, so it holds still when that does. */

import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { SPARK_GLOW_SECONDS, type SparkFlightEffectData } from '../effects/sparkFlight';
import type { IEffectDef } from './types';

const SPARK = 0xffe9a8;
const GLOW = 0xffb347;
/** Sparks that make the journey, and loose ones that only spray out of the light and die. */
const FLYING = 12;
const LOOSE = 10;
/** They leave one after another over this share of the flight, and the last arrive that much after the first. */
const LEAVE_SHARE = 0.22;
const SPRAY = { px: 46, sec: 0.45 } as const;
/** How far out of the straight line they swing, px. */
const SWING_PX = 34;
const TAIL = { dots: 5, share: 0.035 } as const;
const GLOW_PX = 34;

/** A number from 0 to 1 that is always the same for the same spark. */
function scatter(seed: number, i: number): number {
    const s = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    return s - Math.floor(s);
}

function dot(g: Graphics, x: number, y: number, r: number, alpha: number): void {
    g.circle(x, y, r * 2.6);
    g.fill({ color: GLOW, alpha: 0.28 * alpha });
    g.circle(x, y, r);
    g.fill({ color: SPARK, alpha });
}

export const sparkFlightEffectDef: IEffectDef = {
    createVisual: () => new Graphics(),
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const { toX, toY, flySec, seed } = effect.effectData as unknown as SparkFlightEffectData;
        const { elapsed } = effect;
        // The visual already stands at the effect's own place.
        const [dx, dy] = [toX - effect.x, toY - effect.y];
        const length = Math.hypot(dx, dy) || 1;

        if (elapsed < SPRAY.sec) {
            const k = elapsed / SPRAY.sec;
            const out = 1 - (1 - k) ** 2;
            for (let i = 0; i < LOOSE; i++) {
                const a = ((i + scatter(seed, i)) / LOOSE) * Math.PI * 2;
                const far = 14 + SPRAY.px * out * (0.5 + 0.5 * scatter(seed, i + 40));
                dot(g, Math.cos(a) * far, Math.sin(a) * far, 2.4 * (1 - k * 0.6), 1 - k);
            }
        }

        for (let i = 0; i < FLYING; i++) {
            const age = elapsed / flySec - LEAVE_SHARE * (i / FLYING);
            if (age <= 0 || age >= 1) continue;
            const swing = (scatter(seed, i + 80) * 2 - 1) * SWING_PX;
            for (let j = TAIL.dots; j >= 0; j--) {
                const k = age - j * TAIL.share;
                if (k <= 0) continue;
                // Slow out of the light, and quicker and quicker towards where they are headed.
                const along = k ** 1.6;
                const aside = Math.sin(k * Math.PI) * swing;
                const x = dx * along - (dy / length) * aside;
                const y = dy * along + (dx / length) * aside;
                dot(g, x, y, 3.2 - j * 0.4, (1 - j / (TAIL.dots + 1)) * Math.min(1, age * 8));
            }
        }

        const glow = (elapsed - flySec) / SPARK_GLOW_SECONDS;
        if (glow >= 0 && glow < 1) {
            g.circle(dx, dy, GLOW_PX * (0.4 + 0.6 * glow));
            g.fill({ color: GLOW, alpha: 0.45 * (1 - glow) });
            g.circle(dx, dy, GLOW_PX * (0.3 + 0.9 * glow));
            g.stroke({ color: SPARK, width: 3 * (1 - glow), alpha: 0.9 * (1 - glow) });
        }
    },
};
