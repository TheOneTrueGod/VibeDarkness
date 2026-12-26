/**
 * Key Ring - the Jailor does not like company: he swings his keys all the way round, a light hit that shoves whoever
 * stood beside him (`defineCloseSwing`; the `proximityCast` component casts it). Light, so it is no mark on his tally.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { KEY_SWING_EFFECT_TYPE } from '../../../game/effect_defs/jailorEffects';
import { defineCloseSwing } from '../../gaolerAttacks/closeSwing';
import type { CardDef } from '../../types';
import { JAILOR_IRON, JAILOR_KEYS, JAILOR_KEYS_ID } from '../jailorConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M51 20 A23 23 0 1 1 30 9" stroke="#ffb44d" stroke-width="2" fill="none" opacity="0.45" stroke-linecap="round"/>
  <circle cx="32" cy="24" r="8" fill="none" stroke="#9aa1ab" stroke-width="3"/>
  <path d="M28 31 L20 50 M20 50 L26 52 M22 45 L27 47" stroke="#ffb44d" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M33 32 L35 54 M35 54 L41 53 M34 48 L39 47" stroke="#ffb44d" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M38 30 L49 44 M49 44 L53 40 M45 39 L49 36" stroke="#ffb44d" stroke-width="3" fill="none" stroke-linecap="round"/>
</svg>`;

export const KeyRingAbility_1912: AbilityStatic = defineCloseSwing({
    id: JAILOR_KEYS_ID,
    name: 'Key Ring',
    image: IMAGE,
    windupLabel: 'Keys come round',
    tooltip: `Stay beside him and he swings his keys all the way round: {${JAILOR_KEYS.damage}} damage and a shove.`,
    numbers: JAILOR_KEYS,
    color: JAILOR_IRON,
    effectType: KEY_SWING_EFFECT_TYPE,
});

export const KeyRingCard_1912: CardDef = { abilityId: JAILOR_KEYS_ID };
