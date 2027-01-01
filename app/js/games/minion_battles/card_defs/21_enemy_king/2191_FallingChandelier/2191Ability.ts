/** Falling Chandelier - the great hall's light comes down. The `lightPath` director marks the floor and lands it. */

import { FALLING_CHANDELIER_ID, KING_CHANDELIER } from '../kingConstants';
import { defineDamageOwner } from '../kingDamageOwner';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14101f"/>
  <path d="M32 4 V24" stroke="#8d8577" stroke-width="2.5" stroke-dasharray="4 3"/>
  <path d="M14 34 Q32 46 50 34 M32 24 V42 M32 28 L16 34 M32 28 L48 34" stroke="#cbb27a" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M14 33 L11 26 L14 21 L17 26 Z M50 33 L47 26 L50 21 L53 26 Z M32 22 L29 16 L32 10 L35 16 Z" fill="#ffd36b"/>
  <ellipse cx="32" cy="53" rx="18" ry="5" fill="none" stroke="#e0445a" stroke-width="2"/>
</svg>`;

export const FallingChandelierAbility_2191 = defineDamageOwner({
    id: FALLING_CHANDELIER_ID,
    name: 'Falling Chandelier',
    image: IMAGE,
    damage: KING_CHANDELIER.fall.damage,
    tooltip: `The chandelier falls onto a marked circle, dealing {${KING_CHANDELIER.fall.damage}} damage to everyone in it`,
});
