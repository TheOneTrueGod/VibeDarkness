/** Every ability of the Jailor fight, registered as one list by `AbilityRegistry`. */

import type { AbilityStatic } from '../../abilities/Ability';
import { CHAIN_ATTACK_ABILITIES } from './chainAttackAbilities';
import { YARD_ABILITIES } from './yardAbilities';
import { YARD_FIRE_ABILITIES } from './yardFireAbilities';

export const JAILOR_ABILITIES: readonly AbilityStatic[] = [
    ...CHAIN_ATTACK_ABILITIES,
    ...YARD_ABILITIES,
    ...YARD_FIRE_ABILITIES,
];
