/**
 * The `aimLines` windup telegraph (`AimLinesTelegraph` in `Ability.ts`): short lines from the caster's muzzle along
 * each direction its next volley will fly, and motes gathering into the muzzle. Drawn by `PreviewRenderer` for any
 * ability that declares it; display only.
 *
 * A cast can have several volleys (one per active interval). The telegraph runs over each windup interval that ends
 * where an active interval starts (`volleyWindupAt`), so every volley is told before it fires.
 */

import type { AimLinesTelegraph, IAbilityPreviewGraphics } from './Ability';
import { AbilityPhase, type AbilityTimingInterval } from './abilityTimings';

/** Seconds a muzzle mote takes to fall into the muzzle. */
const MOTE_CYCLE_SEC = 0.45;
/** How far out a mote starts, in caster radii. */
const MOTE_SPAWN_RADII = 0.9;

/**
 * The volley being wound up at `elapsed` (cast seconds) and how far through its windup the cast is (0-1), or null
 * when `elapsed` is not inside a windup interval that leads straight into an active one. `volley` counts the active
 * intervals before it (0 = the first).
 */
export function volleyWindupAt(
    intervals: readonly AbilityTimingInterval[],
    elapsed: number,
): { volley: number; progress: number } | null {
    let volley = 0;
    for (let i = 0; i < intervals.length; i++) {
        const iv = intervals[i];
        if (iv.abilityPhase === AbilityPhase.Active) {
            volley++;
            continue;
        }
        const next = intervals[i + 1];
        if (iv.abilityPhase !== AbilityPhase.Windup || next?.abilityPhase !== AbilityPhase.Active) continue;
        if (Math.abs(next.start - iv.end) > 1e-6) continue;
        if (elapsed >= iv.start && elapsed < iv.end) {
            const len = iv.end - iv.start;
            return { volley, progress: len > 0 ? (elapsed - iv.start) / len : 1 };
        }
    }
    return null;
}

/** The offsets (degrees) of volley `volley`. */
export function aimLinesOffsets(telegraph: AimLinesTelegraph, volley: number, gameState: unknown): readonly number[] {
    return typeof telegraph.offsetsDeg === 'function' ? telegraph.offsetsDeg(volley, gameState) : telegraph.offsetsDeg;
}

/**
 * Draw the telegraph for a caster at (`x`, `y`) of `radius`, aiming at `aim` (radians), `progress` (0-1) through
 * the volley's windup. `timeSec` animates the motes (any clock; the caster's local time holds them still on pause).
 */
export function drawAimLinesTelegraph(
    gr: IAbilityPreviewGraphics,
    telegraph: AimLinesTelegraph,
    caster: { x: number; y: number; radius: number },
    aim: number,
    offsetsDeg: readonly number[],
    progress: number,
    timeSec: number,
): void {
    const alpha = telegraph.alpha ?? 1;
    const muzzle = caster.radius * (telegraph.muzzleRadii ?? 1);
    const len = telegraph.lengthPx * (0.35 + 0.65 * progress);
    const lineAlpha = (0.45 + 0.5 * progress) * alpha;
    for (const deg of offsetsDeg) {
        const a = aim + (deg * Math.PI) / 180;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        // A small gap past the muzzle so the lines read as flight paths, not part of the barrel.
        const start = muzzle + 4;
        gr.moveTo(caster.x + cos * start, caster.y + sin * start);
        gr.lineTo(caster.x + cos * (start + len), caster.y + sin * (start + len));
        gr.stroke({ color: telegraph.color, width: telegraph.lineWidth ?? 2, alpha: lineAlpha });
    }

    const motes = telegraph.muzzleParticles;
    if (!motes) return;
    const mx = caster.x + Math.cos(aim) * muzzle;
    const my = caster.y + Math.sin(aim) * muzzle;
    const count = motes.count ?? 8;
    const spawn = caster.radius * MOTE_SPAWN_RADII;
    // More motes join as the windup goes on.
    const shown = Math.max(1, Math.ceil(count * (0.4 + 0.6 * progress)));
    for (let i = 0; i < shown; i++) {
        const phase = ((i * 0.618034) % 1 + 1) % 1;
        const t = (((timeSec / MOTE_CYCLE_SEC + phase) % 1) + 1) % 1; // 0 = just spawned, 1 = in the muzzle
        // Spread round the muzzle, biased forward so they read as coming in to the barrel's mouth.
        const a = aim + (phase - 0.5) * Math.PI * 1.6;
        const d = spawn * (1 - t);
        gr.circle(mx + Math.cos(a) * d, my + Math.sin(a) * d, 1.2 + 1.3 * t);
        gr.fill({ color: motes.color, alpha: (0.3 + 0.6 * t) * alpha });
    }
    // The charge at the mouth, swelling to the shot.
    gr.circle(mx, my, 1.5 + 3 * progress);
    gr.fill({ color: motes.color, alpha: (0.45 + 0.45 * progress) * alpha });
}
