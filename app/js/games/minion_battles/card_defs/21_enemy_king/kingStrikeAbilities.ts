/** His blows: the sweep, the waves of his shadow and the light he devours (2101 to 2133). */

import type { AbilityStatic } from '../../abilities/Ability';
import { SceptreSweepAbility_2101 } from './2101_SceptreSweep/2101Ability';
import { ShadowWaveAbility_2110, ShadowWavesAtOnceAbility_2112, ShadowWavesInTurnAbility_2111 } from './2110_ShadowWave/2110Ability';
import {
    DevourAltarAbility_2124,
    DevourBoardAbility_2121,
    DevourHallAbility_2122,
    DevourNaveAbility_2123,
    DevourThroneAbility_2120,
} from './2120_DevouredLight/2120Ability';
import { BurstingDarkAbility_2131, DarkBarrageAbility_2133, FallingDarkAbility_2130, LateFallingDarkAbility_2132 } from './2130_FallingDark/2130Ability';

export const KING_STRIKE_ABILITIES: readonly AbilityStatic[] = [
    SceptreSweepAbility_2101,
    ShadowWaveAbility_2110,
    ShadowWavesInTurnAbility_2111,
    ShadowWavesAtOnceAbility_2112,
    DevourThroneAbility_2120,
    DevourBoardAbility_2121,
    DevourHallAbility_2122,
    DevourNaveAbility_2123,
    DevourAltarAbility_2124,
    FallingDarkAbility_2130,
    BurstingDarkAbility_2131,
    LateFallingDarkAbility_2132,
    DarkBarrageAbility_2133,
];
