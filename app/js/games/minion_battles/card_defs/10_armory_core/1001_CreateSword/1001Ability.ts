/**
 * Recharge Sword — conjure a blade over one second, then hold it.
 *
 * Four sword icons spin out around the caster, circle, and come back in.
 * The caster can keep walking, at reduced speed. This card becomes Charge Sword,
 * which toggles to Throw Sword. Equipped weapon abilities stay.
 * The weapon starts reloaded: a battle opens with it already held (`startsReloaded`).
 * Other held weapons stay. Costs Charge. Two uses, both recovered at each round start.
 */

import { defineConjure } from '../../../abilities/archetypes/defineConjure';
import chargeSwordSvg from '../chargeSword.svg?raw';
import { type CardDef } from '../../types';
import { resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { formatTooltipLegacyLines } from '../../../abilities/tooltipTokens';
import {
    ARMORY_CREATE_RESOURCE_COSTS,
    ARMORY_CREATE_MAX_USES,
    ARMORY_CREATE_RECOVERIES,
    ARMORY_CONJURE_ORBIT,
    ARMORY_RECHARGE_TOKEN_PULL,
    ARMORY_SWORD_WEAPON_ID,
    CREATE_SWORD_ABILITY_ID,
    CREATE_SWORD_CAST_DURATION,
    CREATE_SWORD_MOVE_MULT,
} from '../armoryConstants';

const TOOLTIP_LINES = [
    'Conjure a sword. This card becomes Charge Sword, and can switch to Throw Sword, until it is thrown or spent.',
] as const;

export const CreateSwordAbility = defineConjure({
    id: CREATE_SWORD_ABILITY_ID,
    name: 'Recharge Sword',
    flavorText: 'You open your hand, and a blade of light forms in your grip.',
    image: chargeSwordSvg,
    weaponId: ARMORY_SWORD_WEAPON_ID,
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
            resolveTooltipContext(gameState, { ability: { id: CREATE_SWORD_ABILITY_ID } }),
        );
    },
});

export const CreateSwordCard: CardDef = {
    abilityId: CREATE_SWORD_ABILITY_ID,
};
