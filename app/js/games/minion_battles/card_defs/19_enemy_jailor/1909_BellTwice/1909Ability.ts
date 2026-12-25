/** Twice Round - two tolls, the second one on other floor the moment the first has landed. See `../bell.ts`. */

import { defineBell } from '../bell';
import { JAILOR_DOUBLE_BELL_ID } from '../jailorConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M14 24 A22 22 0 0 0 14 44 M50 24 A22 22 0 0 1 50 44" stroke="#ff4d3d" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M7 20 A30 30 0 0 0 7 46 M57 20 A30 30 0 0 1 57 46" stroke="#ff4d3d" stroke-width="2" fill="none" opacity="0.6" stroke-linecap="round"/>
  <path d="M32 12 Q42 14 42 30 L46 44 L18 44 L22 30 Q22 14 32 12 Z" fill="#6b5a35" stroke="#ffb44d" stroke-width="2.5" stroke-linejoin="round"/>
  <circle cx="32" cy="49" r="4" fill="#ffb44d"/>
</svg>`;

const { ability: BellTwiceAbility_1909, card: BellTwiceCard_1909 } = defineBell({
    id: JAILOR_DOUBLE_BELL_ID,
    name: 'Twice Round',
    image: IMAGE,
    tolls: 2,
});

export { BellTwiceAbility_1909, BellTwiceCard_1909 };
