import type { ItemDef } from '../types';

/** Laser Sword - 2 Laser Sword cards. */
export const laserSwordItem: ItemDef = {
    id: '010',
    name: 'Laser Sword',
    slots: ['weapon'],
    attackRange: 'melee',
    cardsToAdd: ['0105'],
    secondaryCardsToAdd: ['0120'],
    icon: '010_laser_sword.svg',
};
