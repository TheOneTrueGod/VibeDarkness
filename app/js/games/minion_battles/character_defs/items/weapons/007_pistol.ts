import type { ItemDef } from '../types';

/** Pistol - 2 Pistol cards. */
export const pistolItem: ItemDef = {
    id: '007',
    name: 'Pistol',
    slots: ['weapon'],
    attackRange: 'ranged',
    cardsToAdd: ['0203', '0101'],
    secondaryCardsToAdd: ['0120'],
    icon: '007_pistol.svg',
};
