import type { ItemDef } from '../types';

export const coreWinddancerItem: ItemDef = {
    id: '025',
    name: 'Winddancer Core',
    description: 'Throws curved blades and dashes through the fight. Unlocks Wind Blade and Swift Dash when researched.',
    slots: ['core'],
    slotLayout: { weaponSlots: 1, utilitySlots: 1 },
    // Wind Blade (1701) and Swift Dash (1702, replacing Dodge) are granted via Winddancer Core research.
    cardsToAdd: ['0101', '0120', '0601'],
    icon: '025_core_winddancer.svg',
};
