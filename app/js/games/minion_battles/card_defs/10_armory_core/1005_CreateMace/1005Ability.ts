/**
 * Recharge Mace — conjure a mace over one second, then hold it.
 *
 * Four mace icons spin out around the caster, circle, and come back in.
 * The caster can keep walking, at reduced speed. This card becomes Charge Mace,
 * which toggles to Whirl. Equipped weapon abilities stay.
 * The weapon starts reloaded: a battle opens with it already held (`startsReloaded`).
 * Other held weapons stay. Costs Charge. Two uses, both recovered at each round start.
 */

import { defineConjure } from '../../../abilities/archetypes/defineConjure';
import chargeMaceSvg from '../chargeMace.svg?raw';
import { type CardDef } from '../../types';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { formatTooltipLegacyLines } from '../../../abilities/tooltipTokens';
import {
    ARMORY_CREATE_RESOURCE_COSTS,
    ARMORY_CREATE_MAX_USES,
    ARMORY_CREATE_RECOVERIES,
    ARMORY_CONJURE_ORBIT,
    ARMORY_RECHARGE_TOKEN_PULL,
    ARMORY_MACE_WEAPON_ID,
    CREATE_MACE_ABILITY_ID,
    CREATE_SWORD_CAST_DURATION,
    CREATE_SWORD_MOVE_MULT,
} from '../armoryConstants';

const TOOLTIP_LINES = [
    'Conjure a mace. This card becomes Charge Mace, and can switch to Whirl, until Whirl is used or the mace is spent.',
] as const;

export const CreateMaceAbility_1005 = defineConjure({
    id: CREATE_MACE_ABILITY_ID,
    name: 'Recharge Mace',
    flavorText: 'You clench your fist, and a heavy mace of light fills it.',
    image: chargeMaceSvg,
    weaponId: ARMORY_MACE_WEAPON_ID,
    resourceCosts: ARMORY_CREATE_RESOURCE_COSTS,
    maxUses: ARMORY_CREATE_MAX_USES,
    recoveries: ARMORY_CREATE_RECOVERIES,
    duration: CREATE_SWORD_CAST_DURATION,
    moveMult: CREATE_SWORD_MOVE_MULT,
    windupMovement: 'medium',
    orbit: ARMORY_CONJURE_ORBIT,
    tokenPull: ARMORY_RECHARGE_TOKEN_PULL,
    getTooltipText(gameState?: unknown): string[] {
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            {},
            resolveTooltipContext(gameState, { ability: { id: CREATE_MACE_ABILITY_ID } }),
        );
    },
});

export const CreateMaceCard: CardDef = {
    abilityId: CREATE_MACE_ABILITY_ID,
};
