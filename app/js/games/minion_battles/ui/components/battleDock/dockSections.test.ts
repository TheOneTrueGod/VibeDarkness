import { describe, expect, it } from 'vitest';
import type { AbilitySource } from '../../../abilities/abilitySources';
import { getItemDef, ITEM_ICON_URLS } from '../../../character_defs/items';
import type { UnitAbilityRuntimeState } from '../../../game/units/Unit';
import { COMPACT_MODE_STRIP_HEIGHT_PX, GEAR_LABEL_LINE_PX, GEAR_UNDER_GAP_PX } from '../abilitySlot/slotSizes';
import { DOCK_GEAR_MAX_PX, DOCK_INNER_H_PX, DOCK_ITEMS_W_PX } from './battleDockLayout';
import { dockSectionsOf, fitGear, GEAR_GAP_PX, type DockCard } from './dockSections';

/** Any two real items: the split only needs their art and names. */
const WEAPON_ITEM = '014';
const UTILITY_ITEM = '005';

const card = (slotAbilityId: string): DockCard => ({ slotAbilityId, ability: { name: `Name of ${slotAbilityId}` }, hasModeStrip: false });
const weapon = (abilityId: string, itemId: string | null = WEAPON_ITEM): AbilitySource => ({ abilityId, slot: 'weapon', itemId });
const utility = (abilityId: string, itemId: string | null = UTILITY_ITEM): AbilitySource => ({ abilityId, slot: 'utility', itemId });

function heroWith(abilitySources: AbilitySource[], replacedBy: Record<string, string> = {}) {
    const abilityRuntime: Record<string, UnitAbilityRuntimeState> = {};
    for (const [abilityId, replacedAbilityId] of Object.entries(replacedBy)) {
        abilityRuntime[abilityId] = { currentUses: 1, maxUses: 1, recoveryChargesByType: {}, active: true, replacedAbilityId };
    }
    return { abilitySources, abilityRuntime };
}

describe('dockSectionsOf', () => {
    it('keeps the hand order in each section, and every card its hand index', () => {
        const unit = heroWith([utility('torch'), weapon('mace'), weapon('knife', '012')]);
        const { weapons, powers, items } = dockSectionsOf(unit, ['punch', 'torch', 'mace', 'dodge', 'knife', 'blast'].map(card));
        expect(weapons.map((g) => g.handIndex)).toEqual([2, 4]);
        expect(powers).toEqual([0, 3, 5]);
        expect(items.map((g) => g.handIndex)).toEqual([1]);
    });

    it("draws an item's own art and name for its only card", () => {
        const { weapons } = dockSectionsOf(heroWith([weapon('mace')]), [card('mace')]);
        expect(weapons[0]).toMatchObject({ iconUrl: ITEM_ICON_URLS[WEAPON_ITEM], label: getItemDef(WEAPON_ITEM)!.name });
    });

    it("draws the abilities' art when one item has two cards in the hand, and the item's when only one is left", () => {
        const unit = heroWith([weapon('bash'), weapon('block')]);
        const both = dockSectionsOf(unit, [card('bash'), card('block')]).weapons;
        expect(both.map((g) => g.iconUrl)).toEqual([undefined, undefined]);
        expect(both.map((g) => g.label)).toEqual([card('bash').ability.name, card('block').ability.name]);
        expect(dockSectionsOf(unit, [card('block')]).weapons[0]!.iconUrl).toBe(ITEM_ICON_URLS[WEAPON_ITEM]);
    });

    it('keeps a card that swaps in for a weapon on the left, in its own art', () => {
        const unit = heroWith([weapon('mace')], { burning_mace: 'mace' });
        const { weapons, powers } = dockSectionsOf(unit, [card('punch'), card('burning_mace')]);
        expect(powers).toEqual([0]);
        expect(weapons).toEqual([{ handIndex: 1, iconUrl: undefined, label: card('burning_mace').ability.name, hasModeStrip: false }]);
    });

    it('uses the ability itself when no item is known', () => {
        const { weapons } = dockSectionsOf(heroWith([weapon('kick', null)]), [card('kick')]);
        expect(weapons[0]).toMatchObject({ iconUrl: undefined, label: card('kick').ability.name });
    });

    it('gives a unit without sources only powers', () => {
        expect(dockSectionsOf(heroWith([]), ['mace', 'punch', 'torch'].map(card))).toEqual({ weapons: [], powers: [0, 1, 2], items: [] });
    });
});

describe('fitGear', () => {
    const WEAPON_SPACE = { w: 54, h: DOCK_INNER_H_PX };
    const ITEM_SPACE = { w: DOCK_ITEMS_W_PX, h: DOCK_INNER_H_PX };
    const plain = { hasModeStrip: false };
    const strip = { hasModeStrip: true };
    const STRIP_ROOM = GEAR_UNDER_GAP_PX + COMPACT_MODE_STRIP_HEIGHT_PX;

    it('never overflows its space, whichever slots have a mode strip', () => {
        for (const space of [WEAPON_SPACE, ITEM_SPACE]) {
            for (let count = 1; count <= 8; count++) {
                for (let strips = 0; strips <= count; strips++) {
                    const gear = Array.from({ length: count }, (_, i) => (i < strips ? strip : plain));
                    const { cols, diameterPx } = fitGear(gear, space);
                    let height = -GEAR_GAP_PX;
                    for (let i = 0; i < count; i += cols) {
                        height += GEAR_GAP_PX + diameterPx + (gear.slice(i, i + cols).some((g) => g.hasModeStrip) ? STRIP_ROOM : 0);
                    }
                    expect(diameterPx).toBeGreaterThan(0);
                    expect(height).toBeLessThanOrEqual(space.h);
                    expect(cols * diameterPx + (cols - 1) * GEAR_GAP_PX).toBeLessThanOrEqual(space.w);
                }
            }
        }
    });

    it('names a slot on its own, with room for the name, and drops the names of two or more', () => {
        const lone = fitGear([plain], { w: 100, h: DOCK_GEAR_MAX_PX });
        expect(lone.showLabels).toBe(true);
        expect(lone.diameterPx).toBeLessThanOrEqual(DOCK_GEAR_MAX_PX - GEAR_UNDER_GAP_PX - GEAR_LABEL_LINE_PX);
        expect(fitGear([plain, plain], ITEM_SPACE).showLabels).toBe(false);
    });

    it('never draws a slot larger than its full size', () => {
        expect(fitGear([plain], { w: 500, h: 500 }).diameterPx).toBe(DOCK_GEAR_MAX_PX);
    });
});
