/** Short Crown - two thinner arcs, for beside something else. See `../2170_CrownOfShots/crownOfShots.ts`. */

import { defineCrownOfShots } from '../2170_CrownOfShots/crownOfShots';
import { KING_CROWN, KING_SHORT_CROWN_ID } from '../kingConstants';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M22 50 L22 40 L27 44 L32 37 L37 44 L42 40 L42 50 Z" fill="#8b5cf6"/>
  <g fill="#b18cff"><circle cx="13" cy="29" r="3"/><circle cx="24" cy="18" r="3"/><circle cx="40" cy="18" r="3"/><circle cx="51" cy="29" r="3"/></g>
</svg>`;

export const ShortCrownAbility_2171 = defineCrownOfShots({
    id: KING_SHORT_CROWN_ID,
    name: 'Short Crown',
    image: IMAGE,
    shots: KING_CROWN.short.shots,
    waves: () => KING_CROWN.short.waves,
});
