/** His slam, his shackle, everything he does to a chained hero, and his charge (1901-1907, 1910, 1911). */

import type { AbilityStatic } from '../../abilities/Ability';
import { IronSlamAbility_1901 } from './1901_IronSlam/1901Ability';
import { ShackleAbility_1902 } from './1902_Shackle/1902Ability';
import { ChainLaneAbility_1903 } from './1903_ChainLane/1903Ability';
import { ChainRingAbility_1904 } from './1904_ChainRing/1904Ability';
import { TwinLanesAbility_1905 } from './1905_TwinLanes/1905Ability';
import { DeadWeightAbility_1906 } from './1906_DeadWeight/1906Ability';
import { RunDownAbility_1907 } from './1907_RunDown/1907Ability';
import { LastNameAbility_1910 } from './1910_LastName/1910Ability';
import { ReelInAbility_1911 } from './1911_ReelIn/1911Ability';

export const CHAIN_ATTACK_ABILITIES: readonly AbilityStatic[] = [
    IronSlamAbility_1901,
    ShackleAbility_1902,
    ChainLaneAbility_1903,
    ChainRingAbility_1904,
    TwinLanesAbility_1905,
    DeadWeightAbility_1906,
    RunDownAbility_1907,
    LastNameAbility_1910,
    ReelInAbility_1911,
];
