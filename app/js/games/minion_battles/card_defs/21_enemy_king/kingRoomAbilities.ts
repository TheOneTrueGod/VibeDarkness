/** What belongs to one room: Sever, Decree, Eclipse and the waves of shots (2140 to 2172). */

import type { AbilityStatic } from '../../abilities/Ability';
import { SeverAbility_2140 } from './2140_Sever/2140Ability';
import { LongSeverAbility_2141 } from './2141_LongSever/2141Ability';
import { DecreeAbility_2150 } from './2150_Decree/2150Ability';
import { EclipseAbility_2160 } from './2160_Eclipse/2160Ability';
import { CrownOfShotsAbility_2170 } from './2170_CrownOfShots/2170Ability';
import { ShortCrownAbility_2171 } from './2171_ShortCrown/2171Ability';
import { CallTheDarkAbility_2172 } from './2172_CallTheDark/2172Ability';

export const KING_ROOM_ABILITIES: readonly AbilityStatic[] = [
    SeverAbility_2140,
    LongSeverAbility_2141,
    DecreeAbility_2150,
    EclipseAbility_2160,
    CrownOfShotsAbility_2170,
    ShortCrownAbility_2171,
    CallTheDarkAbility_2172,
];
