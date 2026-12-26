/** Shackle - the Head Warden's: a longer chain that holds longer, and a stouter stake. */

import type { AbilityStatic } from '../../../abilities/Ability';
import { wardenShackle } from '../wardenAttacks';
import { HEAD_WARDEN_SHACKLE, HEAD_WARDEN_SHACKLE_ID, HEAD_WARDEN_STAKE_HP } from '../wardenConstants';

export const HeadShackleAbility_1206: AbilityStatic = wardenShackle(HEAD_WARDEN_SHACKLE_ID, HEAD_WARDEN_SHACKLE, HEAD_WARDEN_STAKE_HP);
