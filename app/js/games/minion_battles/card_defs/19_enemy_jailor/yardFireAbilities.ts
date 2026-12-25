/** What the walls throw (1915, 1916): damage owners for the arena fire director. */

import type { AbilityStatic } from '../../abilities/Ability';
import { YardArrowAbility_1915 } from './1915_YardArrow/1915Ability';
import { ThrownDarkAbility_1916 } from './1916_ThrownDark/1916Ability';

export const YARD_FIRE_ABILITIES: readonly AbilityStatic[] = [YardArrowAbility_1915, ThrownDarkAbility_1916];
