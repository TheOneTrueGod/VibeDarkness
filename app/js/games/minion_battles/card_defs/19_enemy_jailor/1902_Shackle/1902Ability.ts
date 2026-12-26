/**
 * Shackle - chains a hero to a stake that comes up beside them (`defineShackle`). With two heroes and from Lockdown on,
 * one cast goes for two of them. Light, not one of his big attacks: a miss is no mark on the tally.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { defineShackle } from '../../gaolerAttacks/shackle';
import {
    GAOL_STAKE_CHARACTER_ID,
    GAOL_STAKE_HP_PARTY,
    GAOL_STAKE_HP_SOLO,
    JAILOR_IRON,
    JAILOR_LOCKDOWN_AT,
    JAILOR_SHACKLE,
    JAILOR_SHACKLE_ID,
} from '../jailorConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M12 12 L28 28" stroke="#dbe4f0" stroke-width="4" stroke-dasharray="6 4" stroke-linecap="round"/>
  <path d="M27 31 A13 13 0 1 0 45 31" fill="none" stroke="#ffb44d" stroke-width="5" stroke-linecap="round"/>
  <path d="M27 31 A11 11 0 0 1 45 31" fill="none" stroke="#c4cad4" stroke-width="4" stroke-linecap="round"/>
  <circle cx="27" cy="31" r="3" fill="#dbe4f0"/><circle cx="45" cy="31" r="3" fill="#dbe4f0"/>
</svg>`;

export const ShackleAbility_1902: AbilityStatic = defineShackle({
    id: JAILOR_SHACKLE_ID,
    name: 'Shackle',
    image: IMAGE,
    windupLabel: 'Shackle thrown',
    tooltip: `Chains a hero to a stake for {${JAILOR_SHACKLE.holdSec}} seconds; dodge it, or break the stake`,
    numbers: JAILOR_SHACKLE,
    stake: {
        characterId: GAOL_STAKE_CHARACTER_ID,
        name: 'Gaol Stake',
        hpSolo: GAOL_STAKE_HP_SOLO,
        hpParty: GAOL_STAKE_HP_PARTY,
    },
    color: JAILOR_IRON,
    secondHeroAtHealth: JAILOR_LOCKDOWN_AT,
});
