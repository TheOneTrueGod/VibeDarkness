import { describe, expect, it } from 'vitest';
import type { AbilitySource } from '../../../../abilities/abilitySources';
import type { VisibleEquipmentSlot } from '../../../../character_defs/items/equipmentSlots';
import { moveQuestPrepAbility, PREP_ABILITY_SLOT_COUNT } from '../../../../storylines/questPrepLoadout';
import { dropGapAt, isOneColumn, pickGapFor, prepDockModel, type PrepDockInput, type PrepGear, type SlotBox } from './prepDockSlots';

/** Any two real weapons and a real utility item: only which slot they fit matters here. */
const WEAPON_ITEM = '014';
const OTHER_WEAPON_ITEM = '013';
const UTILITY_ITEM = '005';

const weaponSlot: VisibleEquipmentSlot = { type: 'weapon', index: 0, label: 'weapon', locked: false };
const utilitySlot: VisibleEquipmentSlot = { type: 'utility', index: 0, label: 'utility', locked: false };
const coreSlot: VisibleEquipmentSlot = { type: 'core', label: 'core', locked: true };
const mace: AbilitySource = { abilityId: 'mace', slot: 'weapon', itemId: WEAPON_ITEM };
const torch: AbilitySource = { abilityId: 'torch', slot: 'utility', itemId: UTILITY_ITEM };
/** Shared by weapons: with them, but standing for no item. */
const punch: AbilitySource = { abilityId: 'punch', slot: 'weapon', itemId: null };

function model(input: Partial<PrepDockInput>) {
    const equipment = input.equipment ?? [];
    return prepDockModel({
        pickIds: [],
        grantedIds: [],
        abilitySources: [mace, torch, punch],
        readOnly: false,
        slots: [weaponSlot, coreSlot, utilitySlot],
        equipment,
        savedEquipment: equipment,
        ...input,
    });
}

const brief = (gear: PrepGear[]) => gear.map((g) => (g.kind === 'ability' ? g.abilityId : `${g.slot.type}:${g.itemId ?? 'empty'}`));

describe('prepDockModel', () => {
    it('puts each pick in its section and keeps its place among the picks', () => {
        const { weapons, powers, items, core } = model({
            pickIds: ['blast', 'torch', 'punch', 'dodge', 'mace'],
            grantedIds: ['torch', 'mace'],
            equipment: [WEAPON_ITEM, UTILITY_ITEM],
        });
        expect(weapons).toMatchObject([
            { abilityId: 'punch', pickIndex: 2, granted: false, slot: null },
            { abilityId: 'mace', pickIndex: 4, granted: true, slot: weaponSlot },
        ]);
        expect(powers).toEqual([0, 3]);
        expect(items).toMatchObject([{ abilityId: 'torch', pickIndex: 1, granted: true, slot: utilitySlot }]);
        expect(core).toBe(coreSlot);
    });

    it('shows a slot of its own for equipment no ability stands for', () => {
        expect(brief(model({}).weapons)).toEqual(['weapon:empty']);
        expect(brief(model({ equipment: [UTILITY_ITEM] }).items)).toEqual([`utility:${UTILITY_ITEM}`]);
    });

    it('has no slot for equipment the player does not know about yet', () => {
        const { weapons, items } = model({ pickIds: ['mace'], grantedIds: ['mace'], equipment: [WEAPON_ITEM], slots: [] });
        expect(weapons).toMatchObject([{ abilityId: 'mace', slot: null }]);
        expect(items).toEqual([]);
    });

    it('shows the new item in its slot while a swap is being saved, not the old ability', () => {
        const { weapons } = model({
            pickIds: ['mace', 'punch'],
            grantedIds: ['mace', 'punch'],
            savedEquipment: [WEAPON_ITEM],
            equipment: [OTHER_WEAPON_ITEM],
        });
        expect(brief(weapons)).toEqual([`weapon:${OTHER_WEAPON_ITEM}`, 'punch']);
    });

    it('keeps an empty weapon slot ahead of the abilities no item stands for', () => {
        expect(brief(model({ pickIds: ['punch'], grantedIds: ['punch'] }).weapons)).toEqual(['weapon:empty', 'punch']);
    });

    it('has open picks for what is left to choose, not counting equipment, and none when everything is brought', () => {
        const picks = { pickIds: ['mace', 'blast', 'punch'], grantedIds: ['mace'], equipment: [WEAPON_ITEM] };
        expect(model(picks).openPicks).toBe(PREP_ABILITY_SLOT_COUNT - 2);
        expect(model({ ...picks, readOnly: true }).openPicks).toBe(0);
    });
});

const box = (left: number, top: number): SlotBox => ({ left, top, width: 50, height: 50 });
const ROW = [box(0, 0), box(60, 0), box(120, 0)];
const COLUMN = [box(0, 0), box(0, 60), box(0, 120)];
/** Two by two, in reading order. */
const GRID = [box(0, 0), box(60, 0), box(0, 60), box(60, 60)];

describe('dropGapAt', () => {
    it('finds the gap along a row', () => {
        expect(dropGapAt(170, 25, 0, ROW)).toBe(3);
        expect(dropGapAt(100, 25, 0, ROW)).toBe(2);
        expect(dropGapAt(-5, 25, 2, ROW)).toBe(0);
    });

    it('finds the gap down a column', () => {
        expect(isOneColumn(COLUMN)).toBe(true);
        expect(dropGapAt(25, 165, 0, COLUMN)).toBe(3);
        expect(dropGapAt(25, 5, 2, COLUMN)).toBe(0);
    });

    it('goes by the nearest row of a grid', () => {
        expect(isOneColumn(GRID)).toBe(false);
        expect(dropGapAt(5, 85, 0, GRID)).toBe(2);
        expect(dropGapAt(105, 85, 0, GRID)).toBe(4);
        expect(dropGapAt(5, 20, 3, GRID)).toBe(0);
    });

    it('moves nothing where the card already is, clear of the section, or on its own', () => {
        expect(dropGapAt(65, 25, 1, ROW)).toBeNull();
        expect(dropGapAt(115, 25, 1, ROW)).toBeNull();
        expect(dropGapAt(25, 200, 1, ROW)).toBeNull();
        expect(dropGapAt(400, 25, 0, ROW)).toBeNull();
        expect(dropGapAt(25, 25, 0, [box(0, 0)])).toBeNull();
    });
});

describe('pickGapFor', () => {
    /** Powers a, b, c with a weapon and an item between them. */
    const picks = ['a', 'mace', 'b', 'torch', 'c'];
    const powers = [0, 2, 4];
    const powersAfter = (from: number, gap: number) =>
        moveQuestPrepAbility(picks, powers[from]!, pickGapFor(powers, gap)).filter((id) => id.length === 1);

    it('reorders a section without regard to what is between its picks', () => {
        expect(powersAfter(0, 3)).toEqual(['b', 'c', 'a']);
        expect(powersAfter(0, 2)).toEqual(['b', 'a', 'c']);
        expect(powersAfter(2, 0)).toEqual(['c', 'a', 'b']);
        expect(powersAfter(2, 1)).toEqual(['a', 'c', 'b']);
    });
});
