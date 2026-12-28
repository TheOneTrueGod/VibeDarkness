/** Weapons or items as round slots, all one size and as large as their fixed space allows. */
import React from 'react';
import type { Box } from './battleDockLayout';
import { fitGear, GEAR_GAP_PX } from './dockSections';

export interface GearGridLook {
    diameterPx: number;
    /** Only a slot on its own has room for its name. */
    showLabel: boolean;
    /** Room for the slot's mode names, when that is more than its diameter. */
    stripWidthPx?: number;
}

export function GearGrid<T extends { hasModeStrip: boolean }>({ gear, space, renderGear }: {
    gear: readonly T[];
    space: Box;
    /** Must return a keyed element. */
    renderGear: (gear: T, place: number, look: GearGridLook) => React.ReactNode;
}) {
    const { cols, diameterPx, showLabels } = fitGear(gear, space);
    // In one column nothing is beside a slot, so its mode names may use the whole section.
    const look: GearGridLook = { diameterPx, showLabel: showLabels, stripWidthPx: cols === 1 ? space.w : undefined };
    return (
        <div className="flex shrink-0 items-center justify-center" style={{ width: space.w, height: space.h }}>
            <div className="flex flex-wrap justify-center" style={{ gap: GEAR_GAP_PX, width: cols * diameterPx + (cols - 1) * GEAR_GAP_PX }}>
                {gear.map((g, place) => renderGear(g, place, look))}
            </div>
        </div>
    );
}
