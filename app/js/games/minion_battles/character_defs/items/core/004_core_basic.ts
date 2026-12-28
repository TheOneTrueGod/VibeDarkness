import type { ItemDef } from '../types';

/** BasicCore: Dodge. One weapon slot, one utility slot. Default for World of Darkness. */
export const coreBasicItem: ItemDef = {
    id: '004',
    name: 'BasicCore',
    slots: ['core'],
    slotLayout: { weaponSlots: 1, utilitySlots: 1 },
    cardsToAdd: ['0101'],
    icon: '004_core_basic.svg',
};
