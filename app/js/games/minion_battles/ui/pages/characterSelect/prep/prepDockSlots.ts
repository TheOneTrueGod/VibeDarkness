/**
 * What the Prepare screen's bar shows: the picks sorted into weapons, powers and items as the battle's bar sorts the
 * hand, with the equipment slots they come from, and where a dragged card would land. Pure.
 */
import { getAbility } from '../../../../abilities/AbilityRegistry';
import { abilitySourceOf, type AbilitySource } from '../../../../abilities/abilitySources';
import { getEquippedForSlot } from '../../../../character_defs/items';
import type { VisibleEquipmentSlot } from '../../../../character_defs/items/equipmentSlots';
import { PREP_ABILITY_SLOT_COUNT } from '../../../../storylines/questPrepLoadout';
import { usesHandModeStrip } from '../../../components/abilitySlot/slotSizes';
import { dockSectionsOf, type DockGear } from '../../../components/battleDock/dockSections';

/** An ability shown as a round slot. */
export interface PrepAbilityGear {
    kind: 'ability';
    /** Place among the picks, which is what reordering and swapping go by. */
    pickIndex: number;
    abilityId: string;
    /** From a weapon or an item: always brought. */
    granted: boolean;
    iconUrl?: string;
    label: string;
    hasModeStrip: boolean;
    /** The equipment slot whose item gives this ability, when the player can see that slot. */
    slot: VisibleEquipmentSlot | null;
}

/** An equipment slot no ability on the bar stands for: empty, locked, or holding an item with no card here. */
export interface PrepSlotGear {
    kind: 'slot';
    slot: VisibleEquipmentSlot;
    itemId: string | null;
    hasModeStrip: false;
}

export type PrepGear = PrepAbilityGear | PrepSlotGear;

export interface PrepDockModel {
    weapons: PrepGear[];
    /** Places among the picks. */
    powers: number[];
    /** Picks still open, drawn after the powers. */
    openPicks: number;
    items: PrepGear[];
    core: VisibleEquipmentSlot | null;
}

export interface PrepDockInput {
    pickIds: readonly string[];
    grantedIds: readonly string[];
    abilitySources: readonly AbilitySource[];
    /** Every ability the hero has is brought, so there is nothing to fill open slots with. */
    readOnly: boolean;
    slots: readonly VisibleEquipmentSlot[];
    /** Equipment as the slots show it, which leads `savedEquipment` while a change is being saved. */
    equipment: readonly string[];
    /** Equipment the picks were worked out from. */
    savedEquipment: readonly string[];
}

/** The section each of `abilityIds` belongs to on the bar, as `{ weapons, powers, items }` of places in the list. */
export function prepSections(abilityIds: readonly string[], abilitySources: readonly AbilitySource[]) {
    return dockSectionsOf(
        { abilitySources: [...abilitySources], abilityRuntime: {} },
        abilityIds.map((id) => {
            const ability = getAbility(id);
            return { slotAbilityId: id, ability: { name: ability?.name ?? '' }, hasModeStrip: usesHandModeStrip(ability?.abilityModes) };
        }),
    );
}

export function prepDockModel(input: PrepDockInput): PrepDockModel {
    const { pickIds, grantedIds, abilitySources, readOnly, slots, equipment, savedEquipment } = input;
    const sections = prepSections(pickIds, abilitySources);
    const unit = { abilitySources: [...abilitySources], abilityRuntime: {} };

    const gearOf = (type: 'weapon' | 'utility', gear: readonly DockGear[]): PrepGear[] => {
        const typeSlots = slots.filter((slot) => slot.type === type);
        const itemIn = (slot: VisibleEquipmentSlot) => getEquippedForSlot([...equipment], slot.type, slot.index);
        const shown: PrepGear[] = [];
        const covered = new Set<VisibleEquipmentSlot>();
        for (const { handIndex, iconUrl, label, hasModeStrip } of gear) {
            const abilityId = pickIds[handIndex]!;
            const itemId = abilitySourceOf(unit, abilityId)?.itemId ?? null;
            // Just swapped out: its slot already shows the new item.
            if (itemId !== null && savedEquipment.includes(itemId) && !equipment.includes(itemId)) continue;
            const slot = itemId === null ? null : (typeSlots.find((s) => itemIn(s) === itemId) ?? null);
            if (slot) covered.add(slot);
            shown.push({ kind: 'ability', pickIndex: handIndex, abilityId, granted: grantedIds.includes(abilityId), iconUrl, label, hasModeStrip, slot });
        }
        const uncovered = typeSlots
            .filter((slot) => !covered.has(slot))
            .map((slot): PrepSlotGear => ({ kind: 'slot', slot, itemId: itemIn(slot), hasModeStrip: false }));
        // Ahead of what stands for no item (Punch), where the slot's own ability will be.
        const firstWithoutSlot = shown.findIndex((g) => g.slot === null);
        shown.splice(firstWithoutSlot < 0 ? shown.length : firstWithoutSlot, 0, ...uncovered);
        return shown;
    };

    const picked = pickIds.filter((id) => !grantedIds.includes(id)).length;
    return {
        weapons: gearOf('weapon', sections.weapons),
        powers: sections.powers,
        openPicks: readOnly ? 0 : Math.max(0, PREP_ABILITY_SLOT_COUNT - picked),
        items: gearOf('utility', sections.items),
        core: slots.find((slot) => slot.type === 'core') ?? null,
    };
}

/** A card's box on screen. */
export type SlotBox = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/** Past the section's cards by more than this, a drop moves nothing. */
const DROP_REACH_PX = 40;

function outside(x: number, y: number, boxes: readonly SlotBox[]): boolean {
    return (
        x < Math.min(...boxes.map((b) => b.left)) - DROP_REACH_PX
        || x > Math.max(...boxes.map((b) => b.left + b.width)) + DROP_REACH_PX
        || y < Math.min(...boxes.map((b) => b.top)) - DROP_REACH_PX
        || y > Math.max(...boxes.map((b) => b.top + b.height)) + DROP_REACH_PX
    );
}

export function isOneColumn(boxes: readonly SlotBox[]): boolean {
    return boxes.length > 1 && boxes.every((b) => Math.abs(b.left - boxes[0]!.left) < 1);
}

/**
 * The gap a card dropped at (`x`, `y`) would land in, among its section's cards in reading order: 0 before the first,
 * `boxes.length` after the last. Null when it would stay where it is, or is dropped clear of the section.
 */
export function dropGapAt(x: number, y: number, fromPlace: number, boxes: readonly SlotBox[]): number | null {
    if (boxes.length < 2 || outside(x, y, boxes)) return null;
    let gap: number;
    if (isOneColumn(boxes)) {
        gap = boxes.filter((b) => y > b.top + b.height / 2).length;
    } else {
        const distance = (b: SlotBox) => Math.max(b.top - y, y - (b.top + b.height), 0);
        const nearest = boxes.reduce((best, b) => (distance(b) < distance(best) ? b : best));
        const rowStart = boxes.findIndex((b) => Math.abs(b.top - nearest.top) < 1);
        gap = rowStart + boxes.filter((b) => Math.abs(b.top - nearest.top) < 1 && x > b.left + b.width / 2).length;
    }
    return gap === fromPlace || gap === fromPlace + 1 ? null : gap;
}

/** The gap among all the picks for `gap` within a section (its places among the picks, in order). */
export function pickGapFor(sectionPicks: readonly number[], gap: number): number {
    return gap < sectionPicks.length ? sectionPicks[gap]! : sectionPicks[sectionPicks.length - 1]! + 1;
}
