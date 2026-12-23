/**
 * How a dark crystal is hurled to a new spot (Rearrange 1401, Crystal Glide 1409): a quick leap in a low arc that
 * speeds up all the way and slams down. Spread `CRYSTAL_LEAP_ARRANGE` into an `Arrange` behaviour whose window lasts
 * `CRYSTAL_LEAP_SEC`; the slam itself is `crystalLandingStrike`.
 */

import type { ArrangeConfig } from '../../abilities/CastBehaviours/ArrangeBehaviour';
import { applyKinematicEase } from '../../abilities/CastBehaviours/kinematicTravelMath';
import { createLeapArc } from '../../game/effects/leapArc';
import type { Effect } from '../../game/effects/Effect';
import type { Unit } from '../../game/units/Unit';
import { COURT_ORCHID, COURT_VIOLET } from './courtMagicianConstants';

/** Take-off to slam. */
export const CRYSTAL_LEAP_SEC = 0.45;
/** Peak height of the arc (px), as high as the chess knight's. */
export const CRYSTAL_LEAP_HEIGHT_PX = 46;

/** Slow off the ground, fastest as it hits. */
export const crystalLeapEasing = (t: number): number => applyKinematicEase('easeInQuad', t);

/** Shadow, trail and spin of a crystal leaving for `to`. */
export function crystalLeapArc(crystal: Unit, to: { x: number; y: number }): Effect {
    return createLeapArc(crystal, {
        to,
        seconds: CRYSTAL_LEAP_SEC,
        heightPx: CRYSTAL_LEAP_HEIGHT_PX,
        color: COURT_VIOLET,
        accent: COURT_ORCHID,
    });
}

export const CRYSTAL_LEAP_ARRANGE = {
    // Over rock and walls on the way.
    flight: true,
    easing: crystalLeapEasing,
    hop: { heightPx: CRYSTAL_LEAP_HEIGHT_PX, profile: 'arc' },
    onDepart: (ctx, crystal, to) => ctx.engine.addEffect(crystalLeapArc(crystal, to)),
} satisfies Partial<ArrangeConfig>;
