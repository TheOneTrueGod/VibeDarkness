/** Slam - a circle on the target's spot (`defineSlam`). */

import type { AbilityStatic } from '../../../abilities/Ability';
import { defineSlam } from '../../gaolerAttacks/slam';
import { WARDEN_BIG_DAMAGE, WARDEN_SLAM, WARDEN_SLAM_ID, WARDEN_SLAM_REACH } from '../wardenConstants';
import { WARDEN_BIG_STRIKE } from '../wardenStrikes';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <ellipse cx="32" cy="47" rx="19" ry="8" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5"/>
  <path d="M22 22 L22 34 Q22 44 32 44 Q42 44 42 34 L42 22 Z" fill="#4a505c" stroke="#9aa1ab" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M27 22 L27 32 M32 22 L32 33 M37 22 L37 32" stroke="#9aa1ab" stroke-width="2" stroke-linecap="round"/>
  <path d="M32 6 L32 16" stroke="#ffb44d" stroke-width="3" stroke-dasharray="5 3" stroke-linecap="round"/>
</svg>`;

export const SlamAbility_1202: AbilityStatic = defineSlam({
    id: WARDEN_SLAM_ID,
    name: 'Slam',
    image: IMAGE,
    windupLabel: 'Fist raised',
    tooltip: `Slams a marked circle for {${WARDEN_BIG_DAMAGE}} damage`,
    numbers: WARDEN_SLAM,
    strike: WARDEN_BIG_STRIKE,
    reach: WARDEN_SLAM_REACH,
});
