/** Slam - the Head Warden's: wider and heavier. */

import type { AbilityStatic } from '../../../abilities/Ability';
import { wardenSlam } from '../wardenAttacks';
import { HEAD_WARDEN_SLAM, HEAD_WARDEN_SLAM_ID } from '../wardenConstants';
import { HEAD_WARDEN_BIG_STRIKE } from '../wardenStrikes';

export const HeadSlamAbility_1207: AbilityStatic = wardenSlam(HEAD_WARDEN_SLAM_ID, HEAD_WARDEN_SLAM, HEAD_WARDEN_BIG_STRIKE);
