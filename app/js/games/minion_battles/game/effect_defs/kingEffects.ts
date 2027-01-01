/**
 * Visual effects of the Fallen King's fight. All render-only, drawn from the effect's own time, so they hold still
 * wherever it does. What is state (the dark edge, a wave down a lane, torn shadows) is drawn by its renderer instead
 * (`GameRenderer/renderers/`).
 */

import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { drawRibbons, drawShadowBurst, ribbonFlowTail, RIBBON_FLOW_SECONDS, THIN_RIBBON_PX } from './ribbonPainter';
import type { IEffectDef, IEffectRenderContext } from './types';

/**
 * Thin ribbons that reach out from one unit to another, hold on, let go and flow on into it. `effectData` is
 * `ShadowReachEffectData`; make it with `shadowReachSeconds` long. Both ends follow their units.
 */
export const SHADOW_REACH_EFFECT_TYPE = 'ShadowReach';
/** Shadow bursts apart at (x, y): a pale ring and dark flecks out to `effectRadius`. */
export const SHADOW_BURST_EFFECT_TYPE = 'ShadowBurst';

export interface ShadowReachEffectData {
    fromUnitId: string;
    toUnitId: string;
    /** Where the far end is until the unit is found, and stays once it is gone. The near end is the effect's `x`/`y`. */
    toX: number;
    toY: number;
    /** They arrive after `reachSec`, and let go after `holdSec` (both from the start). */
    reachSec: number;
    holdSec: number;
}

export function shadowReachSeconds({ holdSec }: Pick<ShadowReachEffectData, 'holdSec'>): number {
    return holdSec + RIBBON_FLOW_SECONDS;
}

const shadowReachDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual: () => new Graphics(),
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
        const g = visual as Graphics;
        g.clear();
        const { fromUnitId, toUnitId, toX, toY, reachSec, holdSec } = effect.effectData as unknown as ShadowReachEffectData;
        const from = context.getUnitPosition?.(fromUnitId) ?? effect;
        const to = context.getUnitPosition?.(toUnitId) ?? { x: toX, y: toY };
        drawRibbons(g, {
            // The visual already stands at the effect's own place.
            from: { x: from.x - effect.x, y: from.y - effect.y },
            to: { x: to.x - effect.x, y: to.y - effect.y },
            head: reachSec > 0 ? effect.elapsed / reachSec : 1,
            tail: ribbonFlowTail(effect.elapsed - holdSec),
            width: THIN_RIBBON_PX,
            time: effect.elapsed,
        });
    },
};

const shadowBurstDef: IEffectDef = {
    createVisual: () => new Graphics(),
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        drawShadowBurst(g, { x: 0, y: 0 }, effect.effectRadius ?? 70, effect.progress);
    },
};

export const KING_EFFECT_DEFS: Record<string, IEffectDef> = {
    [SHADOW_REACH_EFFECT_TYPE]: shadowReachDef,
    [SHADOW_BURST_EFFECT_TYPE]: shadowBurstDef,
};
