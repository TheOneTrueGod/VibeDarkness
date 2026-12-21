/**
 * Builds a pew from doodads: a column of `Pew` slices, closed off with an end slice where it is
 * capped (`PewEndNorth` on its top cell, `PewEndSouth` on its bottom cell). Leave an end open
 * where the pew runs into a wall; cap it where it faces open floor, such as an aisle.
 */

import type { DoodadPlacement } from '../managers/DoodadManager';
import { PEW_DOODAD_ID, PEW_END_NORTH_DOODAD_ID, PEW_END_SOUTH_DOODAD_ID } from './doodadDefs';

export interface PewEnds {
    /** Cap the top cell (the pew stops short of its top edge). */
    north?: boolean;
    /** Cap the bottom cell (the pew stops short of its bottom edge). */
    south?: boolean;
}

/** Pew slices for one pew running north-south down `col` from `firstRow` to `lastRow` (inclusive). */
export function pewDoodads(col: number, firstRow: number, lastRow: number, ends: PewEnds = {}): DoodadPlacement[] {
    const slices: DoodadPlacement[] = [];
    for (let row = firstRow; row <= lastRow; row++) {
        let defId = PEW_DOODAD_ID;
        if (row === lastRow && ends.south) defId = PEW_END_SOUTH_DOODAD_ID;
        if (row === firstRow && ends.north) defId = PEW_END_NORTH_DOODAD_ID;
        slices.push({ defId, col, row });
    }
    return slices;
}
