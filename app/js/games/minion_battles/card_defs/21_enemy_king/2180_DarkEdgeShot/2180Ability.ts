/** Dark Shot - what flies out of the edge of the dark. The `edgeVolleys` director aims, warns and fires. */

import { deactivateProjectileOnBlock } from '../../../abilities/effectHelpers';
import { DARK_EDGE_SHOT_ID, DARK_SHOT } from '../kingConstants';
import { defineDamageOwner } from '../kingDamageOwner';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14101f"/>
  <path d="M4 22 Q14 14 12 32 T6 48 Z" fill="#0d0719" stroke="#8b5cf6" stroke-width="2"/>
  <path d="M16 32 H34" stroke="#b18cff" stroke-width="2" opacity="0.5" stroke-linecap="round"/>
  <path d="M56 32 L42 25 L32 32 L42 39 Z" fill="#1e1033" stroke="#b18cff" stroke-width="2.5" stroke-linejoin="round"/>
</svg>`;

export const DarkEdgeShotAbility_2180 = defineDamageOwner({
    id: DARK_EDGE_SHOT_ID,
    name: 'Dark Shot',
    image: IMAGE,
    damage: DARK_SHOT.damage,
    // Light: it stings, but banks no injury.
    injuryRatio: 0,
    onAttackBlocked: (_engine, _defender, attackInfo) => deactivateProjectileOnBlock(attackInfo),
    tooltip: `Shots fly out of the dark, dealing {${DARK_SHOT.damage}} damage`,
});
