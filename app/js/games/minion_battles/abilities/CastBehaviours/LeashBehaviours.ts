/**
 * LeashBehaviours: lunge past a tethered unit's leash and get reeled back (the Snapjaw's Snap Bite).
 *
 * - `StretchLeash({ reachPx })`: on its first tick it deliberately stretches the caster's Stem to (its current
 *   length + `reachPx`) with `stretchNodeLeash`; every tick it keeps the stretch at least the current length, so a
 *   lunge that is already past the leash is never snapped back mid-cast. Attach with `timingStart: 'start',
 *   timingEnd: 'end'`. An interrupt releases the stretch.
 * - `ReelToLeash()`: each tick, when the caster is farther from the Stem's top end than its leash
 *   (`tetherMaxLength`), pulls it straight toward that end by its share of the excess over the window (all of it
 *   on the last tick, so it ends exactly at the leash edge), lowering the stretch to the new length so nothing
 *   snaps. The last tick releases the stretch. The pull ignores terrain: the node goes back the way it came.
 *   An interrupt releases the stretch.
 *
 * Both do nothing for a caster with no tether. The leash tick (`nodeTreeHooks.applyLeash`) releases a stretch left
 * behind by a cast that ended some other way, so a missed release cannot hold the Stem long.
 */

import { getTetherSegment } from '../../game/tethers/tether';
import {
    peekNodeTreeState,
    releaseNodeLeashStretch,
    setNodeLeashStretch,
    stretchNodeLeash,
} from '../../game/units/components/nodeTree';
import type {
    CastBehaviour,
    CastBehaviourInterruptContext,
    CastBehaviourTickContext,
} from '../castBehaviourTypes';

/** Remaining excess (px) below which the reel counts as home. */
const REEL_EPSILON_PX = 1e-6;

export type StretchReach = number | ((ctx: CastBehaviourTickContext) => number);

export interface StretchLeashConfig {
    /** How far past its current Stem length the caster may reach (px). */
    reachPx: StretchReach;
}

export class StretchLeashBehaviour implements CastBehaviour {
    constructor(private readonly config: StretchLeashConfig) {}

    onTick(ctx: CastBehaviourTickContext): void {
        const caster = ctx.caster;
        const seg = getTetherSegment(ctx.engine, caster);
        if (!seg) return;
        const current = Math.hypot(caster.x - seg.ax, caster.y - seg.ay);
        if (ctx.isFirstTick) {
            const reach = typeof this.config.reachPx === 'function' ? this.config.reachPx(ctx) : this.config.reachPx;
            stretchNodeLeash(caster, current + reach);
        }
        stretchNodeLeash(caster, current);
    }

    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        releaseNodeLeashStretch(ctx.caster);
    }
}

export class ReelToLeashBehaviour implements CastBehaviour {
    onTick(ctx: CastBehaviourTickContext): void {
        const caster = ctx.caster;
        const state = peekNodeTreeState(caster);
        const seg = getTetherSegment(ctx.engine, caster);
        if (!state || !seg || state.tetherMaxLength === null) return;

        const leash = state.tetherMaxLength;
        const dx = caster.x - seg.ax;
        const dy = caster.y - seg.ay;
        const dist = Math.hypot(dx, dy);
        const excess = dist - leash;
        if (excess > REEL_EPSILON_PX) {
            const remaining = 1 - ctx.prevWindowProgress;
            const share = ctx.isLastTick || remaining <= 1e-9
                ? 1
                : Math.min(1, Math.max(0, (ctx.windowProgress - ctx.prevWindowProgress) / remaining));
            const newDist = dist - excess * share;
            caster.x = seg.ax + (dx / dist) * newDist;
            caster.y = seg.ay + (dy / dist) * newDist;
            caster.claimAbilityMovement();
            caster.invalidateMovementPath();
            setNodeLeashStretch(caster, newDist);
        }
        if (ctx.isLastTick) releaseNodeLeashStretch(caster);
    }

    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        releaseNodeLeashStretch(ctx.caster);
    }
}

export function StretchLeash(config: StretchLeashConfig): StretchLeashBehaviour {
    return new StretchLeashBehaviour(config);
}

export function ReelToLeash(): ReelToLeashBehaviour {
    return new ReelToLeashBehaviour();
}
