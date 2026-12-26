/** Shackle - chains one hero to a stake that comes up beside them (`defineShackle`). Slower, shorter and weaker than the Jailor's. */

import type { AbilityStatic } from '../../../abilities/Ability';
import { GAOL_STAKE_CHARACTER_ID, JAILOR_IRON } from '../../19_enemy_jailor/jailorConstants';
import { defineShackle } from '../../gaolerAttacks/shackle';
import { WARDEN_SHACKLE, WARDEN_SHACKLE_ID, WARDEN_STAKE_HITS } from '../wardenConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M32 8 L32 22" stroke="#dbe4f0" stroke-width="4" stroke-dasharray="6 4" stroke-linecap="round"/>
  <path d="M21 34 A12 12 0 1 0 43 34" fill="none" stroke="#ffb44d" stroke-width="5" stroke-linecap="round"/>
  <path d="M21 34 A11 11 0 0 1 43 34" fill="none" stroke="#c4cad4" stroke-width="4" stroke-linecap="round"/>
  <circle cx="21" cy="34" r="3" fill="#dbe4f0"/><circle cx="43" cy="34" r="3" fill="#dbe4f0"/>
</svg>`;

export const ShackleAbility_1201: AbilityStatic = defineShackle({
    id: WARDEN_SHACKLE_ID,
    name: 'Shackle',
    image: IMAGE,
    windupLabel: 'Shackle thrown',
    tooltip: `Chains a hero to a stake for {${WARDEN_SHACKLE.holdSec}} seconds; dodge it, or break the stake with {${WARDEN_STAKE_HITS}} hits`,
    numbers: WARDEN_SHACKLE,
    stake: {
        characterId: GAOL_STAKE_CHARACTER_ID,
        name: 'Gaol Stake',
        health: { hits: WARDEN_STAKE_HITS },
    },
    color: JAILOR_IRON,
});
