/**
 * Iron Slam - his plain big attack: a circle on the target's spot, marked where they stand as he starts and landing
 * there however far they have gone since.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { JAILOR_BIG_DAMAGE, JAILOR_SLAM, JAILOR_SLAM_ID } from '../jailorConstants';
import { castTargetSpot, defineBigAttack } from '../jailorStrikes';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <ellipse cx="32" cy="46" rx="22" ry="9" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5"/>
  <path d="M32 6 L32 24" stroke="#ffb44d" stroke-width="3" stroke-dasharray="5 3" stroke-linecap="round"/>
  <circle cx="32" cy="34" r="11" fill="#4a505c" stroke="#9aa1ab" stroke-width="2.5"/>
  <path d="M14 38 L8 32 M50 38 L56 32 M20 54 L15 60 M44 54 L49 60" stroke="#ff4d3d" stroke-width="2.5" stroke-linecap="round"/>
</svg>`;

export const IronSlamAbility_1901: AbilityStatic = defineBigAttack({
    id: JAILOR_SLAM_ID,
    name: 'Iron Slam',
    image: IMAGE,
    timing: JAILOR_SLAM,
    windupLabel: 'Iron raised',
    targets: [{ type: 'unit', label: 'Target' }],
    shapes: (ctx) => [{ kind: 'circle', ...castTargetSpot(ctx), r: JAILOR_SLAM.radius }],
    tooltip: `Slams a marked circle for {${JAILOR_BIG_DAMAGE}} damage`,
});
