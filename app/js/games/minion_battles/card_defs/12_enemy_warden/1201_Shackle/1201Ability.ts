/** Shackle - chains one hero to a stake that comes up beside them. Slower, shorter and weaker than the Jailor's. */

import type { AbilityStatic } from '../../../abilities/Ability';
import { wardenShackle } from '../wardenAttacks';
import { WARDEN_SHACKLE, WARDEN_SHACKLE_ID, WARDEN_STAKE_HP } from '../wardenConstants';

export const ShackleAbility_1201: AbilityStatic = wardenShackle(WARDEN_SHACKLE_ID, WARDEN_SHACKLE, WARDEN_STAKE_HP);
