/** Every ability of the Fallen King fight, registered as one list by `AbilityRegistry`. */

import type { AbilityStatic } from '../../abilities/Ability';
import { KING_DARK_ABILITIES } from './kingDarkAbilities';
import { KING_ROOM_ABILITIES } from './kingRoomAbilities';
import { KING_STRIKE_ABILITIES } from './kingStrikeAbilities';

export const KING_ABILITIES: readonly AbilityStatic[] = [
    ...KING_STRIKE_ABILITIES,
    ...KING_DARK_ABILITIES,
    ...KING_ROOM_ABILITIES,
];
