import type { ItemDef } from '../types';
import { ResourceId } from '../../../resources/resourceIds';

/** The Gravity Core's Gravity bar: it sets the max and what a battle starts with. */
export const GRAVITY_CORE_MAX = 12;
export const GRAVITY_CORE_START = 0;

export const coreGravityItem: ItemDef = {
    id: '018',
    name: 'Gravity Core',
    description: 'Channels proximity to danger into gravitational force. Unlocks Force Push when researched.',
    slots: ['core'],
    slotLayout: { weaponSlots: 1, utilitySlots: 1 },
    // Force Push (0902) and Gravity Shield (0904) are granted via Gravity Core research `addCard`.
    cardsToAdd: ['0101', '0120', '0601'],
    resourceGrants: [{ resourceId: ResourceId.Gravity, max: GRAVITY_CORE_MAX, startingAmount: GRAVITY_CORE_START }],
    icon: '018_core_gravity.svg',
};
