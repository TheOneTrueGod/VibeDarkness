import type { ItemDef } from '../types';

/** Torch - utility item every new character starts with (`getDefaultEquipmentForCampaign`). */
export const throwTorchUtilityItem: ItemDef = {
    id: '005',
    name: 'Torch',
    slots: ['utility'],
    attackRange: 'ranged',
    cardsToAdd: ['0601'],
    icon: '005_throw_torch.svg',
};
