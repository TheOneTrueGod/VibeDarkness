/** The Bell - one toll that strikes most of the yard. See `../bell.ts`. */

import { defineBell } from '../bell';
import { JAILOR_BELL_ID } from '../jailorConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M10 26 A24 24 0 0 0 10 44 M54 26 A24 24 0 0 1 54 44" stroke="#ff4d3d" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M32 12 Q44 14 44 30 L48 44 L16 44 L20 30 Q20 14 32 12 Z" fill="#6b5a35" stroke="#ffb44d" stroke-width="2.5" stroke-linejoin="round"/>
  <circle cx="32" cy="49" r="4" fill="#ffb44d"/>
</svg>`;

const { ability: TheBellAbility_1908, card: TheBellCard_1908 } = defineBell({
    id: JAILOR_BELL_ID,
    name: 'The Bell',
    image: IMAGE,
    tolls: 1,
});

export { TheBellAbility_1908, TheBellCard_1908 };
