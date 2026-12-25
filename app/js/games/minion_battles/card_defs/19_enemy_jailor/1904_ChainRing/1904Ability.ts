/**
 * Chain Ring - a ring round the target's stake, wide enough to reach past the end of the chain. The way out is in:
 * beside the stake nothing lands.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { JAILOR_BIG_DAMAGE, JAILOR_CHAIN_RING, JAILOR_CHAIN_RING_ID } from '../jailorConstants';
import { defineBigAttack, stakeSpot } from '../jailorStrikes';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <circle cx="32" cy="32" r="18" fill="none" stroke="#ff4d3d" stroke-width="12" opacity="0.3"/>
  <circle cx="32" cy="32" r="24" fill="none" stroke="#ff4d3d" stroke-width="2.5"/>
  <circle cx="32" cy="32" r="12" fill="none" stroke="#ff4d3d" stroke-width="2.5"/>
  <circle cx="32" cy="32" r="18" fill="none" stroke="#ffb44d" stroke-width="3" stroke-dasharray="7 4"/>
  <circle cx="32" cy="32" r="5" fill="#4a505c" stroke="#dbe4f0" stroke-width="2"/>
</svg>`;

export const ChainRingAbility_1904: AbilityStatic = defineBigAttack({
    id: JAILOR_CHAIN_RING_ID,
    name: 'Chain Ring',
    image: IMAGE,
    timing: JAILOR_CHAIN_RING,
    windupLabel: 'Chain swings round',
    targets: [{ type: 'unit', label: 'Target' }],
    shapes: (ctx) => [{ kind: 'ring', ...stakeSpot(ctx), r0: JAILOR_CHAIN_RING.innerPx, r1: JAILOR_CHAIN_RING.outerPx }],
    tooltip: `{${JAILOR_BIG_DAMAGE}} damage in a ring round the stake; beside the stake is safe`,
});
