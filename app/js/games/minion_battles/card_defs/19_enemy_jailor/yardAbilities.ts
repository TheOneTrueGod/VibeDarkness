/** The bell, the key ring, the rats and their bite (1908, 1909, 1912-1914). */

import type { AbilityStatic } from '../../abilities/Ability';
import { TheBellAbility_1908 } from './1908_TheBell/1908Ability';
import { BellTwiceAbility_1909 } from './1909_BellTwice/1909Ability';
import { KeyRingAbility_1912 } from './1912_KeyRing/1912Ability';
import { OpenTheCellsAbility_1913 } from './1913_OpenTheCells/1913Ability';
import { RatBiteAbility_1914 } from './1914_RatBite/1914Ability';

export const YARD_ABILITIES: readonly AbilityStatic[] = [
    TheBellAbility_1908,
    BellTwiceAbility_1909,
    KeyRingAbility_1912,
    OpenTheCellsAbility_1913,
    RatBiteAbility_1914,
];
