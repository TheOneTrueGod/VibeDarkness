import type { ItemDef } from '../types';
import { PassiveStatKey } from '../../../../../researchTrees/types';

/** Earth Core passive: extra max movement points and movement recovered per round. */
export const EARTH_CORE_MOVEMENT_ADD = 1;

export const coreEarthItem: ItemDef = {
    id: '019',
    name: 'Earth Core',
    description: 'Channels the strength of stone into a stockpile of throwable rock.',
    slots: ['core'],
    slotLayout: { weaponSlots: 1, utilitySlots: 1 },
    cardsToAdd: ['0101', '0120', '0601'],
    resourcesToAdd: ['rock'],
    passiveBonus: {
        [PassiveStatKey.MaxMovementPoints]: { add: EARTH_CORE_MOVEMENT_ADD },
        [PassiveStatKey.MovementRegenPerRound]: { add: EARTH_CORE_MOVEMENT_ADD },
    },
    icon: '019_core_earth.svg',
};
