/** Placing gaol lamps (`GaolLamp` special tiles), the light of the prison wing's missions. */

import { GAOL_LAMP_TILE_DEFAULTS } from '../../../specialTileDefs';
import type { SpecialTilePlacement } from '../../../types';

/** A wall cell, and how many tiles it lights at full strength if not the usual number. */
export type LampSpot = readonly [col: number, row: number, radius?: number];

/** Lit lamps on these wall cells. With a `groupId` they can be put out together. */
export function gaolLamps(spots: readonly LampSpot[], groupId?: string): SpecialTilePlacement[] {
    const light = GAOL_LAMP_TILE_DEFAULTS.emitsLight!;
    return spots.map(([col, row, radius = light.radius]) => ({
        ...GAOL_LAMP_TILE_DEFAULTS,
        col,
        row,
        ...(groupId !== undefined ? { groupId } : {}),
        emitsLight: { ...light, radius },
    }));
}
