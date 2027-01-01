/** What nobody casts by hand: shots out of the dark, the ghosts' bite, the falling chandelier (2180 to 2191). */

import type { AbilityStatic } from '../../abilities/Ability';
import { DarkEdgeShotAbility_2180 } from './2180_DarkEdgeShot/2180Ability';
import { DarkBurstAbility_2181 } from './2181_DarkBurst/2181Ability';
import { GhostBiteAbility_2190 } from './2190_GhostBite/2190Ability';
import { FallingChandelierAbility_2191 } from './2191_FallingChandelier/2191Ability';

export const KING_DARK_ABILITIES: readonly AbilityStatic[] = [
    DarkEdgeShotAbility_2180,
    DarkBurstAbility_2181,
    GhostBiteAbility_2190,
    FallingChandelierAbility_2191,
];
