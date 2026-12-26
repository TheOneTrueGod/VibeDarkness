import type { Unit } from '../../units/Unit';
import { peekPetState } from '../../units/components/petComponent';

export const Z_UNITS = 10;
/** Hovered / targeting-highlighted units (and their HP bars) draw above the other units. */
// Stays below terrain effects (10.5) and projectiles (11).
export const Z_UNITS_RAISED = Z_UNITS + 0.25;
/** The smaller unit of a grab pair draws just above its partner (both share one position). */
export const Z_GRAB_ON_TOP_BONUS = 0.1;
/** Pets draw above player units (but below the hover lift and the grab-partner bonus ordering of a raised unit). */
export const Z_PET_BONUS = 0.05;
/** A unit flying out of the battle draws over units, terrain effects and projectiles. */
export const Z_DEPARTING_UNIT = Z_UNITS + 2;

/** True for units that follow an owner as a pet. */
export function isPetUnit(unit: Unit): boolean {
    return peekPetState(unit)?.ownerUnitId !== undefined;
}

/** Base draw layer for a unit: raised when hovered, with a small lift for pets and grab-pair "on top" units. */
export function computeUnitZIndex(
    unit: Unit,
    opts: { raised: boolean; drawnAboveGrabPartner: boolean },
): number {
    let z = opts.raised ? Z_UNITS_RAISED : Z_UNITS;
    if (isPetUnit(unit)) z += Z_PET_BONUS;
    if (opts.drawnAboveGrabPartner) z += Z_GRAB_ON_TOP_BONUS;
    return z;
}
