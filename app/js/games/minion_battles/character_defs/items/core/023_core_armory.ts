import type { ItemDef } from '../types';

export const coreArmoryItem: ItemDef = {
    id: '023',
    name: 'Armory Core',
    description: 'Conjure weapons and plant turrets. Unlocks Charge Sword, Throw Sword, Charge Mace and Whirl when researched.',
    slots: ['core'],
    slotLayout: { weaponSlots: 1, utilitySlots: 1 },
    cardsToAdd: ['0101', '0120', '0601'],
    resourcesToAdd: ['charge', 'heat'],
    icon: '023_core_armory.svg',
};
