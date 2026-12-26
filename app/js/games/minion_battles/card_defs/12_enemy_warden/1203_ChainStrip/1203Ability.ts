/** Chain Strip - a strip from him over the target's stake, up to the first wall or pillar. */

import type { AbilityStatic } from '../../../abilities/Ability';
import { wardenStrip } from '../wardenAttacks';
import { WARDEN_STRIP, WARDEN_STRIP_ID } from '../wardenConstants';
import { WARDEN_BIG_STRIKE } from '../wardenStrikes';

export const ChainStripAbility_1203: AbilityStatic = wardenStrip(WARDEN_STRIP_ID, WARDEN_STRIP, WARDEN_BIG_STRIKE);
