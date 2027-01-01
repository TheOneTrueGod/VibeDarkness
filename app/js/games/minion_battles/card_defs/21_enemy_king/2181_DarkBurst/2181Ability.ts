/** Dark Burst - the shots a lump of Falling Dark (2131, 2132) bursts into. */

import { deactivateProjectileOnBlock } from '../../../abilities/effectHelpers';
import { DARK_BURST, DARK_BURST_ID } from '../kingConstants';
import { defineDamageOwner } from '../kingDamageOwner';

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14101f"/>
  <circle cx="32" cy="32" r="8" fill="#0d0719" stroke="#8b5cf6" stroke-width="2"/>
  <path d="M32 18 V8 M32 46 V56 M18 32 H8 M46 32 H56 M22 22 L15 15 M42 22 L49 15 M22 42 L15 49 M42 42 L49 49" stroke="#b18cff" stroke-width="3" stroke-linecap="round"/>
</svg>`;

export const DarkBurstAbility_2181 = defineDamageOwner({
    id: DARK_BURST_ID,
    name: 'Dark Burst',
    image: IMAGE,
    damage: DARK_BURST.damage,
    // Light: it stings, but banks no injury.
    injuryRatio: 0,
    onAttackBlocked: (_engine, _defender, attackInfo) => deactivateProjectileOnBlock(attackInfo),
    tooltip: `Falling darkness bursts into shots, dealing {${DARK_BURST.damage}} damage each`,
});
