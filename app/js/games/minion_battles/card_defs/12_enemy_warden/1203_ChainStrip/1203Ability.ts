/** Chain Strip - a strip from him over the target's stake, up to the first solid tile (`defineChainLane`): a pillar is cover. */

import type { AbilityStatic } from '../../../abilities/Ability';
import { defineChainLane } from '../../gaolerAttacks/chainLane';
import { WARDEN_BIG_DAMAGE, WARDEN_STRIP, WARDEN_STRIP_ID, WARDEN_STRIP_REACH } from '../wardenConstants';
import { WARDEN_BIG_STRIKE } from '../wardenStrikes';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M8 24 L48 24 L48 40 L8 40 Z" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M10 32 L44 32" stroke="#ffb44d" stroke-width="4" stroke-dasharray="7 4" stroke-linecap="round"/>
  <path d="M50 16 L58 16 L58 48 L50 48 Z" fill="#4a505c" stroke="#9aa1ab" stroke-width="2"/>
</svg>`;

export const ChainStripAbility_1203: AbilityStatic = defineChainLane({
    id: WARDEN_STRIP_ID,
    name: 'Chain Strip',
    image: IMAGE,
    windupLabel: 'Chain drawn back',
    tooltip: `Whips a chain through the stake: {${WARDEN_BIG_DAMAGE}} damage in a strip up to the first wall or pillar`,
    numbers: WARDEN_STRIP,
    strike: WARDEN_BIG_STRIKE,
    reach: WARDEN_STRIP_REACH,
    runsTo: 'solid',
});
