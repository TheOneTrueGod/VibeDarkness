import { describe, expect, it } from 'vitest';
// Registry first: it owns the module-load order for the ability <-> CastBehaviours import cycle.
import '../../abilities/AbilityRegistry';
import type { AbilityStatic } from '../../abilities/Ability';
import type { AbilityTimingInterval } from '../../abilities/abilityTimings';
import { SpellCircleBehaviour } from '../../abilities/CastBehaviours/SpellCircleBehaviour';
import { SPELL_CIRCLE_STYLE_LIGHT } from '../../game/spellCircles/spellCircles';
import { LightBlastAbility } from './0801_LightBlast/0801Ability';
import { LightImbuementAbility } from './0802_LightImbuement/0802Ability';
import { ImbuedBatAbility } from './0803_ImbuedBat/0803Ability';
import { GatherLightAbility } from './0804_GatherLight/0804Ability';
import { ShieldOfLightAbility } from './0805_ShieldOfLight/0805Ability';
import { LayHandsAbility } from './0806_LayHands/0806Ability';
import { WordCommandAbility } from './0807_WordCommand/0807Ability';
import {
    GATHER_LIGHT_SPELL_CIRCLE_INTENSITY,
    LAY_HANDS_SPELL_CIRCLE_INTENSITY,
    LIGHT_BLAST_SPELL_CIRCLE_INTENSITY,
    LIGHT_IMBUEMENT_SPELL_CIRCLE_INTENSITY,
    LIGHT_SPELL_CIRCLE_MAX_INTENSITY,
    SHIELD_OF_LIGHT_SPELL_CIRCLE_INTENSITY,
    WORD_COMMAND_SPELL_CIRCLE_INTENSITY,
} from './lightSpellCircle';

/** The Light spell circles an ability draws as it starts: on its windup, or on its first window when it has none. */
function windupCircles(ability: AbilityStatic): SpellCircleBehaviour[] {
    const timings = (ability.abilityTimings ?? []) as AbilityTimingInterval[];
    const windup = timings.find((t) => t.id === 'windup') ?? timings.find((t) => t.start === 0);
    return (windup?.castBehaviours ?? [])
        .map((entry) => entry.behaviour)
        .filter((b): b is SpellCircleBehaviour => b instanceof SpellCircleBehaviour && b.config.style === SPELL_CIRCLE_STYLE_LIGHT);
}

describe('Light spell circles on the Light cards', () => {
    it.each([
        ['Light Blast', LightBlastAbility, LIGHT_BLAST_SPELL_CIRCLE_INTENSITY],
        ['Light Imbuement', LightImbuementAbility, LIGHT_IMBUEMENT_SPELL_CIRCLE_INTENSITY],
        ['Gather Light', GatherLightAbility, GATHER_LIGHT_SPELL_CIRCLE_INTENSITY],
        ['Shield of Light', ShieldOfLightAbility, SHIELD_OF_LIGHT_SPELL_CIRCLE_INTENSITY],
        ['Lay Hands', LayHandsAbility, LAY_HANDS_SPELL_CIRCLE_INTENSITY],
        ['Word: Command', WordCommandAbility, WORD_COMMAND_SPELL_CIRCLE_INTENSITY],
    ] as const)('%s draws one over its windup at its intensity', (_name, ability, intensity) => {
        const circles = windupCircles(ability as AbilityStatic);
        expect(circles).toHaveLength(1);
        expect(circles[0]!.config.intensity).toBe(intensity);
        expect(intensity).toBeLessThan(LIGHT_SPELL_CIRCLE_MAX_INTENSITY);
    });

    it('Imbued Mace, a quick strike, draws none', () => {
        expect(windupCircles(ImbuedBatAbility as AbilityStatic)).toHaveLength(0);
    });
});
