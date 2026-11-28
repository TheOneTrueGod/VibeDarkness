import type { ItemDef } from '../types';

/** Brightness of the light the Light Core's wearer gives off at all times. */
export const LIGHT_CORE_CARRIED_LIGHT_AMOUNT = 2;
export const LIGHT_CORE_CARRIED_LIGHT_RADIUS = 1;

export const coreLightItem: ItemDef = {
    id: '017',
    name: 'Light Core',
    description: 'Channels ambient light into combat energy.',
    slots: ['core'],
    slotLayout: { weaponSlots: 1, utilitySlots: 1 },
    // Light Blast (0801) is granted separately by Light Core research; Throw Torch stays.
    cardsToAdd: ['0101', '0120', '0115', '0601'],
    resourcesToAdd: ['light'],
    carriedLight: {
        lightAmount: LIGHT_CORE_CARRIED_LIGHT_AMOUNT,
        radius: LIGHT_CORE_CARRIED_LIGHT_RADIUS,
    },
    icon: '017_core_light.svg',
};
