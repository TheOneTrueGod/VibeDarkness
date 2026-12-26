/** Slam - a circle on the target's spot. */

import type { AbilityStatic } from '../../../abilities/Ability';
import { wardenSlam } from '../wardenAttacks';
import { WARDEN_SLAM, WARDEN_SLAM_ID } from '../wardenConstants';
import { WARDEN_BIG_STRIKE } from '../wardenStrikes';

export const SlamAbility_1202: AbilityStatic = wardenSlam(WARDEN_SLAM_ID, WARDEN_SLAM, WARDEN_BIG_STRIKE);
