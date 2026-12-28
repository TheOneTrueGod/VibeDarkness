import { describe, expect, it } from 'vitest';
import { resolveCharacterLoadout } from './characterLoadout';
import { CORE_ITEM_IDS, ITEMS } from './items';
import { COMMAND_CORE_TREE_ID } from '../../../researchTrees/trees/command_core';

const BASIC_CORE = '004';
const WEAPONS_CORE = '006';
const STICK = '002';
const CHARGED_SHIELD = '016';
const SWORD = '013';
const TORCH = '005';
const PUNCH = '0120';
const DODGE = '0101';
const SWING_STICK = '0103';

const WEAPONS = Object.values(ITEMS).filter((item) => item.slots.includes('weapon'));

describe('what a weapon grants', () => {
    it.each(WEAPONS)('$name brings all of its abilities, on the weapon side and outside the picks', ({ id, cardsToAdd, secondaryCardsToAdd = [] }) => {
        const { abilityIds, weaponAbilityIds, equipmentAbilityIds, abilitySources } = resolveCharacterLoadout([BASIC_CORE, id], {});
        for (const abilityId of [...cardsToAdd, ...secondaryCardsToAdd]) {
            expect(abilityIds).toContain(abilityId);
            expect(weaponAbilityIds).toContain(abilityId);
            expect(equipmentAbilityIds).toContain(abilityId);
            expect(abilitySources).toContainEqual(expect.objectContaining({ abilityId, slot: 'weapon' }));
        }
    });

    it('puts a secondary ability after the weapon\'s own, and does not take it for the item itself', () => {
        const { weaponAbilityIds, abilitySources } = resolveCharacterLoadout([BASIC_CORE, STICK], {});
        expect(weaponAbilityIds).toEqual([SWING_STICK, PUNCH]);
        expect(abilitySources).toEqual([
            { abilityId: SWING_STICK, slot: 'weapon', itemId: STICK },
            { abilityId: PUNCH, slot: 'weapon', itemId: null },
        ]);
    });

    it('grants a secondary ability that several weapons share once, after all of their own', () => {
        const { weaponAbilityIds } = resolveCharacterLoadout([CORE_ITEM_IDS.EarthCore, CHARGED_SHIELD, SWORD], {});
        expect(weaponAbilityIds).toEqual(['0113', '0121', '0112', PUNCH]);
    });

    it('lists core, weapon, then utility abilities, whatever order the items were equipped in', () => {
        expect(resolveCharacterLoadout([TORCH, STICK, BASIC_CORE], {}).abilityIds).toEqual([DODGE, SWING_STICK, PUNCH, '0601']);
    });

    it('leaves a hero with no weapon their Punch', () => {
        const { weaponAbilityIds, equipmentAbilityIds } = resolveCharacterLoadout([BASIC_CORE], {});
        expect(weaponAbilityIds).toEqual([PUNCH]);
        expect(equipmentAbilityIds).toEqual([PUNCH]);
    });

    it.each([
        ['double_punch', '0116'],
        ['strong_punch', '0117'],
        ['sneaky_punch', '0118'],
        ['charging_punch', '0119'],
    ])('grants Training %s in place of Punch', (nodeId, abilityId) => {
        const loadout = resolveCharacterLoadout([BASIC_CORE, STICK], { training: [nodeId] });
        expect(loadout.weaponAbilityIds).toEqual([SWING_STICK, abilityId]);
        expect(loadout.equipmentAbilityIds).toEqual([SWING_STICK, abilityId]);
        expect(loadout.abilitySources).toContainEqual({ abilityId, slot: 'weapon', itemId: null });
    });
});

describe('weapon skills', () => {
    it.each([
        { name: 'Swing Mace', abilityId: '0115', core: CORE_ITEM_IDS.LightCore, item: '014' },
        { name: 'Laser Sword', abilityId: '0105', core: WEAPONS_CORE, item: '010' },
    ])('makes $name a weapon ability outside the picks whether its core or its item grants it', ({ abilityId, core, item }) => {
        const fromCore = resolveCharacterLoadout([core], {});
        expect(fromCore.abilitySources).toContainEqual({ abilityId, slot: 'weapon', itemId: null });
        expect(fromCore.equipmentAbilityIds).toContain(abilityId);
        const withItem = resolveCharacterLoadout([core, item], {});
        expect(withItem.weaponAbilityIds.filter((id) => id === abilityId)).toHaveLength(1);
        expect(withItem.abilitySources).toContainEqual({ abilityId, slot: 'weapon', itemId: item });
    });

    it('leaves Dodge and core research cards out', () => {
        const { abilityIds, weaponAbilityIds, equipmentAbilityIds } = resolveCharacterLoadout([CORE_ITEM_IDS.CommandCore], {
            [COMMAND_CORE_TREE_ID]: ['loyal_companion', 'guard'],
        });
        expect(abilityIds).toEqual(expect.arrayContaining([DODGE, '0704']));
        expect(weaponAbilityIds).toEqual([PUNCH]);
        expect(equipmentAbilityIds).toEqual([PUNCH]);
    });
});
