/** Chain Lane - a wide strip from him over the target's stake and on to the bars (`defineChainLane`). */

import type { AbilityStatic } from '../../../abilities/Ability';
import { defineChainLane } from '../../gaolerAttacks/chainLane';
import { JAILOR_BIG_DAMAGE, JAILOR_CHAIN_LANE, JAILOR_CHAIN_LANE_ID } from '../jailorConstants';
import { JAILOR_BIG_STRIKE } from '../jailorStrikes';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M6 42 L46 6 L58 20 L20 56 Z" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M14 49 L50 15" stroke="#ffb44d" stroke-width="4" stroke-dasharray="7 4" stroke-linecap="round"/>
  <circle cx="32" cy="32" r="5" fill="#4a505c" stroke="#dbe4f0" stroke-width="2"/>
</svg>`;

export const ChainLaneAbility_1903: AbilityStatic = defineChainLane({
    id: JAILOR_CHAIN_LANE_ID,
    name: 'Chain Lane',
    image: IMAGE,
    windupLabel: 'Chain drawn back',
    tooltip: `Whips a chain across the yard: {${JAILOR_BIG_DAMAGE}} damage in a lane through the stake`,
    numbers: JAILOR_CHAIN_LANE,
    strike: JAILOR_BIG_STRIKE,
    runsTo: 'bars',
});
