/** Widths inside the dock's resource row, and which bars have to be scaled to fit them. */
import type { ResourceDisplay } from '../../../resources/Resource';
import { shouldRenderLightAsOrbs } from '../resources/lightBarDisplay';

export const RESOURCE_CELL_GAP_PX = 6;
export const RESOURCE_ICON_PX = 18;
/** Gap between the icon and the bar. */
export const RESOURCE_ICON_GAP_PX = 7;
/** Padding inside a cell's border, before the icon and after the bar. */
export const RESOURCE_CELL_PAD_LEFT_PX = 4;
export const RESOURCE_CELL_PAD_RIGHT_PX = 8;
/** A resource on its own still takes only half the row. */
const MIN_CELLS = 2;
const CELL_BORDER_PX = 1;

export function resourceCellWidth(count: number, rowWidth: number): number {
    const cells = Math.max(MIN_CELLS, count);
    return Math.floor((rowWidth - (cells - 1) * RESOURCE_CELL_GAP_PX) / cells);
}

/** What a cell leaves its bar. */
export function resourceBarWidth(cellWidth: number): number {
    const taken = 2 * CELL_BORDER_PX + RESOURCE_CELL_PAD_LEFT_PX + RESOURCE_ICON_PX + RESOURCE_ICON_GAP_PX + RESOURCE_CELL_PAD_RIGHT_PX;
    return Math.max(0, cellWidth - taken);
}

/** Pips, orbs and bullets have a size of their own; every other bar takes the width it is given. */
export function hasFixedSizeBar({ id, max, barStyle }: ResourceDisplay): boolean {
    if (id === 'ammo') return true;
    if (id === 'light') return shouldRenderLightAsOrbs(max);
    if (id === 'rock' || id === 'gravity') return false;
    return barStyle === 'pips';
}
