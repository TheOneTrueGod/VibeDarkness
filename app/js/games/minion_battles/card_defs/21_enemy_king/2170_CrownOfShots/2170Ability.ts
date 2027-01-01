/** Crown of Shots - one arc more with every pulse of the altar. See `crownOfShots.ts`. */

import { getBattleVariable } from '../../../game/battleVariables';
import { ALTAR_PULSES_VARIABLE, KING_CROWN, KING_CROWN_ID } from '../kingConstants';
import { defineCrownOfShots } from './crownOfShots';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M20 50 L20 38 L26 43 L32 35 L38 43 L44 38 L44 50 Z" fill="#8b5cf6"/>
  <g fill="#b18cff"><circle cx="10" cy="32" r="3"/><circle cx="17" cy="21" r="3"/><circle cx="27" cy="14" r="3"/><circle cx="37" cy="14" r="3"/><circle cx="47" cy="21" r="3"/><circle cx="54" cy="32" r="3"/></g>
  <g fill="#6d4bb8"><circle cx="19" cy="31" r="2.4"/><circle cx="27" cy="24" r="2.4"/><circle cx="37" cy="24" r="2.4"/><circle cx="45" cy="31" r="2.4"/></g>
</svg>`;

export const CrownOfShotsAbility_2170 = defineCrownOfShots({
    id: KING_CROWN_ID,
    name: 'Crown of Shots',
    image: IMAGE,
    shots: KING_CROWN.shots,
    waves: (battle) => Math.min(KING_CROWN.maxWaves, KING_CROWN.waves + getBattleVariable(battle, ALTAR_PULSES_VARIABLE)),
});
