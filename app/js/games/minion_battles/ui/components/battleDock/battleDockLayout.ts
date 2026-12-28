/** Sizes of the battle dock: the one panel that floats over the bottom of the battlefield. */

/** Panel edge to content, and either side of a divider. */
export const DOCK_PAD_PX = 12;
export const DOCK_INNER_H_PX = 144;
export const DOCK_HEIGHT_PX = DOCK_INNER_H_PX + 2 * DOCK_PAD_PX;
/** Panel to the bottom of the battlefield. */
export const DOCK_EDGE_PX = 8;
/** What the camera keeps clear. */
export const DOCK_INSET_PX = DOCK_HEIGHT_PX + DOCK_EDGE_PX;

export const DOCK_HERO_SECTION_W_PX = 160;
export const DOCK_HERO_PX = 96;
export const DOCK_SECTION_GAP_PX = 10;
export const DOCK_ITEMS_W_PX = 64;
export const DOCK_GEAR_MAX_PX = 64;

export const DOCK_TURN_ROW_H_PX = 32;
export const DOCK_RESOURCE_ROW_H_PX = 24;
export const DOCK_RESOURCE_MARGIN_PX = 7;

export const RUNE_W_PX = 66;
export const RUNE_H_PX = 74;
export const RUNE_GAP_PX = 8;
export const DOCK_MIN_POWERS = 5;

const DIVIDER_PX = 1;
const MIN_SCALE = 0.4;

export interface Box {
    w: number;
    h: number;
}

/** What is left of the hero's section for the weapons, and the items' section. */
export const DOCK_WEAPONS_SPACE: Box = { w: DOCK_HERO_SECTION_W_PX - DOCK_HERO_PX - DOCK_SECTION_GAP_PX, h: DOCK_INNER_H_PX };
export const DOCK_ITEMS_SPACE: Box = { w: DOCK_ITEMS_W_PX, h: DOCK_INNER_H_PX };

/** Width of the powers section: it only grows past `DOCK_MIN_POWERS`, one rune and gap at a time. */
export function dockPowersWidth(powerCount: number): number {
    const runes = Math.max(DOCK_MIN_POWERS, powerCount);
    return runes * RUNE_W_PX + (runes - 1) * RUNE_GAP_PX;
}

/** Outer width of the panel. */
export function dockWidth(powerCount: number, hasItems: boolean): number {
    const sections = [DOCK_HERO_SECTION_W_PX, dockPowersWidth(powerCount), ...(hasItems ? [DOCK_ITEMS_W_PX] : [])];
    // Between two sections: a divider with clear space on both sides.
    const between = (sections.length - 1) * (2 * DOCK_PAD_PX + DIVIDER_PX);
    return sections.reduce((sum, w) => sum + w, 0) + between + 2 * DOCK_PAD_PX;
}

/** 1, or less when the panel and `DOCK_EDGE_PX` on both sides do not fit `availableW`. Never below 0.4. */
export function dockScale(panelW: number, availableW: number): number {
    return Math.max(MIN_SCALE, Math.min(1, (availableW - 2 * DOCK_EDGE_PX) / panelW));
}

/** Height to keep clear for content that ends just above a panel `panelW` wide, which is smaller where it is scaled down. */
export function dockClearance(panelW: number, availableW: number): number {
    return Math.round(DOCK_HEIGHT_PX * dockScale(panelW, availableW)) + 2 * DOCK_EDGE_PX;
}

/** The largest scale, up to `maxScale`, at which `count` boxes fit in `space`, and the columns that give it. */
export function fitBoxes(count: number, item: Box, space: Box, gap: number, maxScale = 1): { cols: number; scale: number } {
    let best = { cols: 1, scale: 0 };
    for (let cols = 1; cols <= count; cols++) {
        const rows = Math.ceil(count / cols);
        const scale = Math.min(maxScale, (space.w - gap * (cols - 1)) / cols / item.w, (space.h - gap * (rows - 1)) / rows / item.h);
        if (scale > best.scale + 0.001) best = { cols, scale };
    }
    return best;
}
