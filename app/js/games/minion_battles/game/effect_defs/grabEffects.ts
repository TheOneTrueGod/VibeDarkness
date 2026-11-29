/**
 * Grab hold visuals (spawned by `crowdControl/grab/tryApplyGrab.ts`):
 * - `GrabConvergePuff`: a gas puff that starts at `effectData.offset` from a unit and closes in on it over its
 *   life, shrinking and thickening as it arrives. Follows the unit live.
 * - `UnitFlash`: a solid disc over a unit that flares in and fades, following the unit live. Hidden during its
 *   delay. Generic: any "this unit flashes" moment can use it.
 */
import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { IEffectDef, IEffectRenderContext } from './types';

interface ConvergePuffData {
    unitId: string;
    offsetX: number;
    offsetY: number;
    sizePx: number;
    color: number;
    /** 0-1 per-puff variation (wobble phase). */
    phase?: number;
}

interface UnitFlashData {
    unitId: string;
    color: number;
    radius: number;
}

/**
 * Where the followed unit is now, relative to the effect's own position (where it was at spawn). Painters draw
 * at this offset instead of moving the visual, since the caller positions the visual (world space in battle,
 * hero-relative on the Storybook stage). Zero when the unit is unknown.
 */
function followOffset(effect: Effect, unitId: string, context: IEffectRenderContext): { x: number; y: number } {
    const at = context.getUnitPosition?.(unitId);
    return at ? { x: at.x - effect.x, y: at.y - effect.y } : { x: 0, y: 0 };
}

function isDelayed(effect: Effect): boolean {
    return effect.delay !== undefined && effect.elapsed < effect.delay;
}

export const grabConvergePuffEffectDef: IEffectDef = {
    createVisual(): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
        const g = visual as Graphics;
        g.clear();
        const d = effect.effectData as unknown as ConvergePuffData;
        const at = followOffset(effect, d.unitId, context);
        const p = effect.progress;
        // Ease in: drifts at first, then rushes onto the unit.
        const travel = p * p;
        const phase = d.phase ?? 0;
        const swirl = (1 - travel) * 0.6 * (phase - 0.5);
        const cos = Math.cos(swirl);
        const sin = Math.sin(swirl);
        const ox = (d.offsetX * cos - d.offsetY * sin) * (1 - travel);
        const oy = (d.offsetX * sin + d.offsetY * cos) * (1 - travel);
        const cx = at.x + ox;
        const cy = at.y + oy;

        const fadeIn = isDelayed(effect) ? 0 : Math.min(1, p / 0.15);
        const alpha = fadeIn * (0.35 + 0.4 * travel);
        const size = d.sizePx * (1 - 0.45 * travel);
        g.ellipse(cx, cy, size * 1.3, size * 0.8);
        g.fill({ color: d.color, alpha: alpha * 0.55 });
        g.ellipse(cx + size * 0.35, cy - size * 0.2, size * 0.8, size * 0.55);
        g.fill({ color: d.color, alpha });
    },
};

export const unitFlashEffectDef: IEffectDef = {
    createVisual(): Graphics {
        return new Graphics();
    },
    updateVisual(visual: Container, effect: Effect, context: IEffectRenderContext): void {
        const g = visual as Graphics;
        g.clear();
        if (isDelayed(effect)) return;
        const d = effect.effectData as unknown as UnitFlashData;
        const at = followOffset(effect, d.unitId, context);
        const p = effect.progress;
        // Quick flare to full, then a steady fade.
        const alpha = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
        g.circle(at.x, at.y, d.radius * 1.35);
        g.fill({ color: d.color, alpha: 0.35 * alpha });
        g.circle(at.x, at.y, d.radius);
        g.fill({ color: d.color, alpha: 0.8 * alpha });
    },
};
