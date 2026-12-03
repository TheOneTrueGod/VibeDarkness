/**
 * Red exclamation that pops up off an alerted unit (the Metal Gear mark). Follows the unit when
 * the render context can see it; otherwise it rises from where the effect was spawned.
 */

import { Text, TextStyle, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { IEffectDef, IEffectRenderContext } from './types';

const DEFAULT_ALERT_MARK_COLOR = 0xff2a2a;

export const alertMarkEffectDef: IEffectDef = {
    createVisual(_effect: Effect, _context: IEffectRenderContext): Text {
        const t = new Text({
            text: '!',
            style: new TextStyle({
                fontFamily: 'Arial, Helvetica, sans-serif',
                fontSize: 28,
                fontWeight: '900',
                fill: DEFAULT_ALERT_MARK_COLOR,
                stroke: { color: 0x1a0505, width: 4 },
            }),
        });
        t.anchor.set(0.5, 0.5);
        return t;
    },
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
        const t = visual as Text;
        const data = effect.effectData as { followUnitId?: string; risePx?: number; color?: number };
        const color = data.color ?? DEFAULT_ALERT_MARK_COLOR;
        const follow = data.followUnitId ? context.getUnitPosition?.(data.followUnitId) : undefined;
        if (follow) {
            t.x = follow.x;
            t.y = follow.y;
        }
        const p = effect.progress;
        const rise = (data.risePx ?? 36) * (1 - (1 - Math.min(1, p / 0.35)) ** 2);
        t.y -= rise;
        const pop = p < 0.16 ? p / 0.16 : 1;
        const settle = p < 0.16 ? 0.35 + pop * 1.15 : 1 + Math.max(0, 1 - (p - 0.16) / 0.22) * 0.4;
        t.scale.set(settle);
        t.alpha = p < 0.72 ? 1 : Math.max(0, 1 - (p - 0.72) / 0.28);
        t.style.fill = color;
    },
};
