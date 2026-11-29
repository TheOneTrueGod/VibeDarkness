/**
 * Targeting preview for `ProjectileLaunch().withCurveToAim(...)`: the solved arc drawn as a thin dashed
 * curve. It samples the path with the same `solveCurveToPoint` / `sampleCurve` the projectile flies, so
 * the preview and the flight match. Pass several launch angles to draw several shots (e.g. two blades
 * curving in from either side).
 */

import type { IAbilityPreviewGraphics } from './Ability';
import { clampToMaxRange } from './previewHelpers';
import { sampleCurve, solveCurveToPoint, type Point } from '../game/projectiles/projectileCurve';

export interface CurvedShotPreviewOptions {
    /** Clamp the aim to this distance from `from`, as the launch's `withMaxRange` does. */
    maxRange?: number;
    /** Same as `withCurveToAim`'s `travel`. Default `'toAim'`. */
    travel?: 'toAim' | 'loop';
    /** Same as `withCurveToAim`'s `overshootPx` (`'toAim'` only). Default 0. */
    overshootPx?: number;
    /** `'loop'` ends this far short of a full circle (the projectile's radius). Default 0. */
    projectileRadius?: number;
    color?: number;
    width?: number;
    alpha?: number;
    /** Dash and gap lengths in px. Default 8 and 6. */
    dashPx?: number;
    gapPx?: number;
}

/** Path points are sampled at most this far apart, so dashes on a tight curve still bend. */
const SAMPLE_STEP_PX = 4;
/** Cap on drawn length, for a degenerate (near-straight) loop. */
const MAX_PREVIEW_LENGTH_PX = 4000;

/**
 * Draws the curved flight from `from` through `to` for each launch angle (degrees; positive =
 * counter-clockwise on screen, as in `withCurveToAim`). Strokes once at the end.
 */
export function drawCurvedShotPreview(
    gr: IAbilityPreviewGraphics,
    from: Point,
    to: Point,
    launchAngleDeg: number | readonly number[],
    opts: CurvedShotPreviewOptions = {},
): void {
    const aim = opts.maxRange !== undefined
        ? (() => {
            const c = clampToMaxRange(from, to, opts.maxRange);
            return { x: c.endX, y: c.endY };
        })()
        : to;
    if (aim.x === from.x && aim.y === from.y) return;

    const dash = Math.max(1, opts.dashPx ?? 8);
    const gap = Math.max(0, opts.gapPx ?? 6);
    const angles = typeof launchAngleDeg === 'number' ? [launchAngleDeg] : launchAngleDeg;
    let drew = false;
    for (const deg of angles) {
        // Speed only scales time; 1 px/s keeps distances and seconds equal.
        const sol = solveCurveToPoint(from, aim, (deg * Math.PI) / 180, 1);
        const travel = opts.travel === 'loop'
            ? sol.loopLength - (opts.projectileRadius ?? 0)
            : sol.arcLength + (opts.overshootPx ?? 0);
        const length = Math.min(Math.max(0, travel), MAX_PREVIEW_LENGTH_PX);
        for (let start = 0; start < length; start += dash + gap) {
            const end = Math.min(length, start + dash);
            const first = sampleCurve(from, sol, 1, start);
            gr.moveTo(first.x, first.y);
            for (let d = start + SAMPLE_STEP_PX; d < end; d += SAMPLE_STEP_PX) {
                const p = sampleCurve(from, sol, 1, d);
                gr.lineTo(p.x, p.y);
            }
            const last = sampleCurve(from, sol, 1, end);
            gr.lineTo(last.x, last.y);
            drew = true;
        }
    }
    if (drew) {
        gr.stroke({ color: opts.color ?? 0xc0c0c0, width: opts.width ?? 1.5, alpha: opts.alpha ?? 0.7 });
    }
}
