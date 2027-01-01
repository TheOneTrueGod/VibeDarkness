/** Sever - cuts every hero's shadow loose; it has to be guarded for a while. See `sever.ts`. */

import { KING_SEVER_ID, KING_TORN_SHADOW } from '../kingConstants';
import { defineSever } from './sever';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <circle cx="24" cy="20" r="6" fill="#d9ccff"/>
  <path d="M17 42 L20 28 Q24 25 28 28 L31 42 Z" fill="#d9ccff"/>
  <path d="M33 44 L52 50 Q54 44 48 41 L36 38 Z" fill="#0d0719" stroke="#8b5cf6" stroke-width="2" stroke-linejoin="round"/>
  <path d="M42 14 L22 52" stroke="#8b5cf6" stroke-width="3" stroke-linecap="round"/>
</svg>`;

export const SeverAbility_2140 = defineSever({
    id: KING_SEVER_ID,
    name: 'Sever',
    image: IMAGE,
    shadow: KING_TORN_SHADOW,
});
