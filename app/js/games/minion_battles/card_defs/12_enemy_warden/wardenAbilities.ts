/** Every ability of the Iron Warden, registered as one list by `AbilityRegistry`. */

import type { AbilityStatic } from '../../abilities/Ability';
import { ShackleAbility_1201 } from './1201_Shackle/1201Ability';
import { SlamAbility_1202 } from './1202_Slam/1202Ability';
import { ChainStripAbility_1203 } from './1203_ChainStrip/1203Ability';
import { ChainFlickAbility_1204 } from './1204_ChainFlick/1204Ability';
import { CallAbility_1205 } from './1205_Call/1205Ability';

export const WARDEN_ABILITIES: readonly AbilityStatic[] = [
    ShackleAbility_1201,
    SlamAbility_1202,
    ChainStripAbility_1203,
    ChainFlickAbility_1204,
    CallAbility_1205,
];
