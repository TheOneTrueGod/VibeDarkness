/** Chain Flick - a light flick of the chain on whoever stays beside him (`defineCloseSwing`; the `proximityCast` component casts it). */

import type { AbilityStatic } from '../../../abilities/Ability';
import { CHAIN_SWING_EFFECT_TYPE } from '../../../game/effect_defs/chainEffects';
import { JAILOR_IRON } from '../../19_enemy_jailor/jailorConstants';
import { defineCloseSwing } from '../../gaolerAttacks/closeSwing';
import { WARDEN_FLICK, WARDEN_FLICK_ID } from '../wardenConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M51 20 A23 23 0 1 1 30 9" stroke="#ffb44d" stroke-width="2" fill="none" opacity="0.45" stroke-linecap="round"/>
  <circle cx="32" cy="32" r="7" fill="#4a505c" stroke="#9aa1ab" stroke-width="2.5"/>
  <path d="M38 28 Q48 24 52 34 Q54 42 46 48" stroke="#dbe4f0" stroke-width="4" stroke-dasharray="6 4" fill="none" stroke-linecap="round"/>
</svg>`;

export const ChainFlickAbility_1204: AbilityStatic = defineCloseSwing({
    id: WARDEN_FLICK_ID,
    name: 'Chain Flick',
    image: IMAGE,
    windupLabel: 'Chain comes round',
    tooltip: `Stay beside him and he flicks his chain all the way round: {${WARDEN_FLICK.damage}} damage and a small shove`,
    numbers: WARDEN_FLICK,
    color: JAILOR_IRON,
    effectType: CHAIN_SWING_EFFECT_TYPE,
});
