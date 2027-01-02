/**
 * Visual effects of the Fallen King's fight. All render-only, drawn from the effect's own time, so they hold still
 * wherever it does. What is state (the dark edge, a wave down a lane, torn shadows) is drawn by its renderer instead
 * (`GameRenderer/renderers/`).
 */

import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { drawRibbons, drawShadowBurst, drawTendrils, ribbonFlowTail, RIBBON_FLOW_SECONDS, THIN_RIBBON_PX, type TendrilFan } from './ribbonPainter';
import type { IEffectDef, IEffectRenderContext } from './types';

/**
 * Thin ribbons that reach out from one unit to another, hold on, let go and flow on into it. `effectData` is
 * `ShadowReachEffectData`; make it with `shadowReachSeconds` long. Both ends follow their units.
 */
export const SHADOW_REACH_EFFECT_TYPE = 'ShadowReach';
/** Shadow bursts apart at (x, y): a pale ring and dark flecks out to `effectRadius`. */
export const SHADOW_BURST_EFFECT_TYPE = 'ShadowBurst';

/** Tendrils that grow out of (x, y) and writhe for the whole of the effect: something is about to lash out. */
export const SHADOW_GATHER_EFFECT_TYPE = 'ShadowGather';
/** Tendrils that lash out from (x, y), from one side of their fan to the other, and let go. Make it `SHADOW_LASH_SECONDS` long. */
export const SHADOW_LASH_EFFECT_TYPE = 'ShadowLash';

/** `effectData` of both: the fan the strike covers. */
export type ShadowTendrilsEffectData = Omit<TendrilFan, 'at'>;

export interface ShadowReachEffectData {
    /** Missing: they start at the effect's own place. */
    fromUnitId?: string;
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
        const from = (fromUnitId !== undefined && context.getUnitPosition?.(fromUnitId)) || effect;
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

/** They grow this far before they lash out, as a share of their reach. */
const GATHER_SHARE = 0.56;
/** From the first tendril to the last, how long one takes to its tip, and how long it stays there. */
const LASH = { sweepSec: 0.1, reachSec: 0.09, holdSec: 0.16 } as const;
export const SHADOW_LASH_SECONDS = LASH.sweepSec + LASH.reachSec + LASH.holdSec + RIBBON_FLOW_SECONDS;

const fanOf = (effect: Effect): TendrilFan => ({ at: { x: 0, y: 0 }, ...(effect.effectData as unknown as ShadowTendrilsEffectData) });

const shadowGatherDef: IEffectDef = {
    drawUnderUnits: true,
    createVisual: () => new Graphics(),
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        // Each creeps out and shrinks back a little, by itself.
        drawTendrils(g, fanOf(effect), effect.elapsed * 1.6, (i) => ({
            head: GATHER_SHARE * Math.sqrt(effect.progress) * (1 + 0.16 * Math.sin(effect.elapsed * 7 + i * 2.1)),
        }));
    },
};

const shadowLashDef: IEffectDef = {
    // Whoever is hit stays to be seen.
    drawUnderUnits: true,
    createVisual: () => new Graphics(),
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const fan = fanOf(effect);
        drawTendrils(g, fan, effect.elapsed * 2, (i) => {
            const age = effect.elapsed - LASH.sweepSec * (i / Math.max(1, fan.count - 1));
            return {
                head: GATHER_SHARE + (1 - GATHER_SHARE) * Math.max(0, Math.min(1, age / LASH.reachSec)),
                tail: ribbonFlowTail(age - LASH.reachSec - LASH.holdSec),
            };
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
    [SHADOW_GATHER_EFFECT_TYPE]: shadowGatherDef,
    [SHADOW_LASH_EFFECT_TYPE]: shadowLashDef,
};
