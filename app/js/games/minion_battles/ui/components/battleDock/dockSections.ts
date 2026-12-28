/** Splits the one hand into the dock's three views of it, and fits any number of weapons or items in their section. */
import { abilitySourceOf, handBySection, type AbilitySource } from '../../../abilities/abilitySources';
import { getItemDef, ITEM_ICON_URLS } from '../../../character_defs/items';
import type { Unit } from '../../../game/units/Unit';
import {
    COMPACT_MODE_STRIP_HEIGHT_PX,
    GEAR_LABEL_LINE_PX,
    GEAR_LABEL_MAX_LINES,
    GEAR_UNDER_GAP_PX,
} from '../abilitySlot/slotSizes';
import { DOCK_GEAR_MAX_PX, type Box } from './battleDockLayout';

/** What the split needs of a card in the hand (an `AbilityHandCard` fits). */
export interface DockCard {
    slotAbilityId: string;
    ability: { name: string };
    hasModeStrip: boolean;
}

/** A weapon or item in the hand. */
export interface DockGear {
    /** Place in the whole hand, which is what selecting and highlights go by. */
    handIndex: number;
    /** The item's art. Absent: draw the ability's own. */
    iconUrl?: string;
    label: string;
    hasModeStrip: boolean;
}

export interface DockSections {
    weapons: DockGear[];
    /** Hand indexes. */
    powers: number[];
    items: DockGear[];
}

/**
 * An item's art stands for its ability only when that is unmistakable: the item has one card in the hand, and the card
 * is the item's own rather than one that has swapped in for it (Imbued Bat), which the player has to notice.
 */
function gearOf(card: DockCard, handIndex: number, source: AbilitySource, cardsOfItem: number): DockGear {
    const { slotAbilityId, ability, hasModeStrip } = card;
    const { itemId } = source;
    const item = itemId !== null && cardsOfItem === 1 && source.abilityId === slotAbilityId ? getItemDef(itemId) : undefined;
    return {
        handIndex,
        iconUrl: item && ITEM_ICON_URLS[item.id],
        label: item?.name ?? ability.name,
        hasModeStrip,
    };
}

/** Every section keeps the hand's order. A unit without sources (an old battle save) has only powers. */
export function dockSectionsOf(unit: Pick<Unit, 'abilitySources' | 'abilityRuntime'>, hand: readonly DockCard[]): DockSections {
    const { weapon, power, utility } = handBySection(unit, hand.map((card) => card.slotAbilityId));
    const sources = hand.map((card) => abilitySourceOf(unit, card.slotAbilityId));
    const gearAt = (handIndex: number): DockGear => {
        const source = sources[handIndex]!;
        const cardsOfItem = sources.filter((s) => s?.itemId === source.itemId).length;
        return gearOf(hand[handIndex]!, handIndex, source, cardsOfItem);
    };
    return { weapons: weapon.map(gearAt), powers: power, items: utility.map(gearAt) };
}

export const GEAR_GAP_PX = 6;

export interface GearFit {
    cols: number;
    diameterPx: number;
    /** Only a slot on its own has room for its name. */
    showLabels: boolean;
}

/** Height under a slot's circle. It does not shrink with the circle: the text would be too small to read. */
function underPx({ hasModeStrip }: Pick<DockGear, 'hasModeStrip'>, showLabels: boolean): number {
    if (hasModeStrip) return GEAR_UNDER_GAP_PX + COMPACT_MODE_STRIP_HEIGHT_PX;
    return showLabels ? GEAR_UNDER_GAP_PX + GEAR_LABEL_MAX_LINES * GEAR_LABEL_LINE_PX : 0;
}

/** The largest round slots, all one size, that fit `space`, and the columns that allow it. */
export function fitGear(gear: readonly Pick<DockGear, 'hasModeStrip'>[], space: Box): GearFit {
    const showLabels = gear.length === 1;
    let best = { cols: 1, diameterPx: 0 };
    for (let cols = 1; cols <= gear.length; cols++) {
        const rows = Math.ceil(gear.length / cols);
        let under = 0;
        for (let row = 0; row < rows; row++) {
            under += Math.max(...gear.slice(row * cols, (row + 1) * cols).map((g) => underPx(g, showLabels)));
        }
        const diameterPx = Math.floor(Math.min(
            DOCK_GEAR_MAX_PX,
            (space.w - GEAR_GAP_PX * (cols - 1)) / cols,
            (space.h - GEAR_GAP_PX * (rows - 1) - under) / rows,
        ));
        if (diameterPx > best.diameterPx) best = { cols, diameterPx };
    }
    return { ...best, showLabels };
}
