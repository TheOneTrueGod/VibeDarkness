import { CastBehaviours } from '../../abilities/CastBehaviours';
import type { CastBehaviourEntry, CastBehaviourSetupContext } from '../../abilities/castBehaviourTypes';
import { SPELL_CIRCLE_STYLE_WINDDANCER } from '../../game/spellCircles/spellCircles';

/**
 * How strong a Winddancer ability's spell circle (the Eye of the storm) looks, 0 faintest .. 1 strongest, set
 * per ability as a design call (plan `docs/ideas/plans/0014_2026-11-28_winddancer-core-look.md`). Keep today's
 * abilities under {@link WINDDANCER_SPELL_CIRCLE_MAX_INTENSITY} so stronger abilities added later have room.
 */
export const WINDDANCER_SPELL_CIRCLE_MAX_INTENSITY = 0.5;

export interface WinddancerSpellCircleOptions {
    /** Draw it only when this holds at window open (visual only). */
    when?: (ctx: CastBehaviourSetupContext) => boolean;
    /** Seconds from window open until the circle lands, for a circle that plays over the start of a longer window. Omitted = it lands on the window's end. */
    castSeconds?: number;
}

/**
 * The Winddancer spell circle at `intensity`, opening with the timing window it is put on. By default it
 * spans that window (put it in a windup timing's `castBehaviours`); `castSeconds` gives it its own length.
 */
export function winddancerSpellCircle(intensity: number, options: WinddancerSpellCircleOptions = {}): CastBehaviourEntry {
    const { when, castSeconds } = options;
    const behaviour = CastBehaviours.SpellCircle({
        style: SPELL_CIRCLE_STYLE_WINDDANCER,
        intensity,
        ...(when ? { when } : {}),
        ...(castSeconds !== undefined ? { castSeconds } : {}),
    });
    return castSeconds !== undefined
        ? { timingStart: 'start', behaviour }
        : { timingStart: 'start', timingEnd: 'end', behaviour };
}
