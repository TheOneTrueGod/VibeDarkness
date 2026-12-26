/** Every ability of the Wardens, registered as one list by `AbilityRegistry`. The flick and the call are both Wardens'. */

import type { AbilityStatic } from '../../abilities/Ability';
import { ShackleAbility_1201 } from './1201_Shackle/1201Ability';
import { SlamAbility_1202 } from './1202_Slam/1202Ability';
import { ChainStripAbility_1203 } from './1203_ChainStrip/1203Ability';
import { ChainFlickAbility_1204 } from './1204_ChainFlick/1204Ability';
import { CallAbility_1205 } from './1205_Call/1205Ability';
import { HeadShackleAbility_1206 } from './1206_HeadShackle/1206Ability';
import { HeadSlamAbility_1207 } from './1207_HeadSlam/1207Ability';
import { HeadStripAbility_1208 } from './1208_HeadStrip/1208Ability';

export const WARDEN_ABILITIES: readonly AbilityStatic[] = [
    ShackleAbility_1201,
    SlamAbility_1202,
    ChainStripAbility_1203,
    ChainFlickAbility_1204,
    CallAbility_1205,
    HeadShackleAbility_1206,
    HeadSlamAbility_1207,
    HeadStripAbility_1208,
];
