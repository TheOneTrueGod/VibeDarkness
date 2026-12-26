/** Chain Strip - the Head Warden's: heavier, and it comes twice a round. */

import type { AbilityStatic } from '../../../abilities/Ability';
import { wardenStrip } from '../wardenAttacks';
import { HEAD_WARDEN_STRIP, HEAD_WARDEN_STRIP_ID } from '../wardenConstants';
import { HEAD_WARDEN_BIG_STRIKE } from '../wardenStrikes';

export const HeadStripAbility_1208: AbilityStatic = wardenStrip(HEAD_WARDEN_STRIP_ID, HEAD_WARDEN_STRIP, HEAD_WARDEN_BIG_STRIKE);
