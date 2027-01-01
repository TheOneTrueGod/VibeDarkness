/** Long Sever - so close to the altar the dark holds on to a shadow for twice as long. See `../2140_Sever/sever.ts`. */

import { defineSever } from '../2140_Sever/sever';
import { KING_LONG_SEVER_ID, KING_TORN_SHADOW_LONG } from '../kingConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <circle cx="20" cy="20" r="6" fill="#d9ccff"/>
  <path d="M13 42 L16 28 Q20 25 24 28 L27 42 Z" fill="#d9ccff"/>
  <path d="M29 45 L56 54 Q59 46 52 42 L32 38 Z" fill="#0d0719" stroke="#8b5cf6" stroke-width="2" stroke-linejoin="round"/>
  <path d="M38 14 L18 52 M46 14 L26 52" stroke="#8b5cf6" stroke-width="3" stroke-linecap="round"/>
</svg>`;

export const LongSeverAbility_2141 = defineSever({
    id: KING_LONG_SEVER_ID,
    name: 'Long Sever',
    image: IMAGE,
    shadow: KING_TORN_SHADOW_LONG,
});
