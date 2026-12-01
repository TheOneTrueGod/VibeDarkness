import type { ItemDef } from '../types';
import { ResourceId } from '../../../resources/resourceIds';
import { MOMENTUM_MAX, MOMENTUM_STARTING_AMOUNT } from '../../../resources/Momentum';

export const coreWinddancerItem: ItemDef = {
    id: '025',
    name: 'Winddancer Core',
    description: 'Throws curved blades and slides in with wide cuts of wind. Unlocks Wind Blade and Wind Slash when researched.',
    slots: ['core'],
    slotLayout: { weaponSlots: 1, utilitySlots: 1 },
    // Wind Blade (1701) and Wind Slash (1703) are granted by the Winddancer Core node; Swift Dash (1702) by its own node.
    cardsToAdd: ['0101', '0120', '0601'],
    resourceGrants: [{ resourceId: ResourceId.Momentum, max: MOMENTUM_MAX, startingAmount: MOMENTUM_STARTING_AMOUNT }],
    icon: '025_core_winddancer.svg',
};
