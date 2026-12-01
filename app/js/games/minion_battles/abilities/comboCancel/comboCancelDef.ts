import type { ConditionalCancelDef } from '../abilityTimings';
import { comboAppearances, comboWindowOpen, unitComboGrant } from './comboGrant';

/**
 * Combo Cancel conditional-cancel def: eligible while the caster's Combo grant still lets this ability
 * appear again in the chain (`comboAppearances`). No tag filter: any ability may follow.
 */
export function buildComboCancelDef(): ConditionalCancelDef {
    return {
        followUpDefault: 'same_ability',
        condition: ({ caster, abilityId }) => {
            const active = caster.activeAbilities.find((a) => a.abilityId === abilityId);
            const grant = unitComboGrant(caster, abilityId);
            return grant !== null && comboWindowOpen(grant, comboAppearances(active));
        },
    };
}
