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

/**
 * The Light spell circle over a windup interval, at `intensity`. Put it in a windup timing's
 * `castBehaviours`. `when` draws it only when that holds at window open (visual only).
 */
export function lightSpellCircle(intensity: number, when?: (ctx: CastBehaviourSetupContext) => boolean): CastBehaviourEntry {
    return {
        timingStart: 'start',
        timingEnd: 'end',
        behaviour: CastBehaviours.SpellCircle({ style: SPELL_CIRCLE_STYLE_LIGHT, intensity, ...(when ? { when } : {}) }),
    };
}
