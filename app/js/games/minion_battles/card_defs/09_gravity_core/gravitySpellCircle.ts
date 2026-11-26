import { CastBehaviours } from '../../abilities/CastBehaviours';
import type { CastBehaviourEntry } from '../../abilities/castBehaviourTypes';
import { SPELL_CIRCLE_STYLE_GRAVITY } from '../../game/spellCircles/spellCircles';

/**
 * The Gravity vortex spell circle over a windup interval, at `intensity` (0 light .. 1 heavy; each ability's
 * value is in `gravityConstants.ts`). Put it in a windup timing's `castBehaviours`. Pass `castSeconds` when
 * the payoff lands after the interval ends (Ease Burdens picks its ally mid-charge).
 */
export function gravitySpellCircle(intensity: number, castSeconds?: number): CastBehaviourEntry {
    return {
        timingStart: 'start',
        timingEnd: 'end',
        behaviour: CastBehaviours.SpellCircle({
            style: SPELL_CIRCLE_STYLE_GRAVITY,
            intensity,
            ...(castSeconds !== undefined ? { castSeconds } : {}),
        }),
    };
}
