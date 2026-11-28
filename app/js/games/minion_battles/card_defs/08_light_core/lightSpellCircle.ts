import { CastBehaviours } from '../../abilities/CastBehaviours';
import type { CastBehaviourEntry, CastBehaviourSetupContext } from '../../abilities/castBehaviourTypes';
import { SPELL_CIRCLE_STYLE_LIGHT } from '../../game/spellCircles/spellCircles';

/**
 * How strong each Light ability's spell circle looks (0 faintest .. 1 strongest), set per ability as a
 * design call (plan `docs/ideas/plans/0013_2026-11-26_light-spell-circle.md`, P0.3). Keep today's abilities
 * under {@link LIGHT_SPELL_CIRCLE_MAX_INTENSITY} so stronger abilities added later have room to look stronger.
 */
export const LIGHT_SPELL_CIRCLE_MAX_INTENSITY = 0.5;
export const GATHER_LIGHT_SPELL_CIRCLE_INTENSITY = 0.1;
export const LIGHT_BLAST_SPELL_CIRCLE_INTENSITY = 0.1;
export const SHIELD_OF_LIGHT_SPELL_CIRCLE_INTENSITY = 0.3;
export const LAY_HANDS_SPELL_CIRCLE_INTENSITY = 0.3;
export const WORD_COMMAND_SPELL_CIRCLE_INTENSITY = 0.3;
export const LIGHT_IMBUEMENT_SPELL_CIRCLE_INTENSITY = 0.45;

export interface LightSpellCircleOptions {
    /** Draw it only when this holds at window open (visual only). */
    when?: (ctx: CastBehaviourSetupContext) => boolean;
    /**
     * Seconds from window open until the circle lands, for a circle that plays over the start of a longer
     * window (Shield of Light: the block is already up while it plays). Omitted = it lands on the window's end.
     */
    castSeconds?: number;
}

/**
 * The Light spell circle at `intensity`, opening with the timing window it is put on. By default it spans that
 * window (put it in a windup timing's `castBehaviours`); `castSeconds` gives it its own length instead.
 */
export function lightSpellCircle(intensity: number, options: LightSpellCircleOptions = {}): CastBehaviourEntry {
    const { when, castSeconds } = options;
    const behaviour = CastBehaviours.SpellCircle({
        style: SPELL_CIRCLE_STYLE_LIGHT,
        intensity,
        ...(when ? { when } : {}),
        ...(castSeconds !== undefined ? { castSeconds } : {}),
    });
    return castSeconds !== undefined
        ? { timingStart: 'start', behaviour }
        : { timingStart: 'start', timingEnd: 'end', behaviour };
}
