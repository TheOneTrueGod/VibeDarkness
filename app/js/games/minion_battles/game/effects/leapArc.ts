/**
 * The look of a leaping unit: a ground shadow, a comet trail along its arc and two arcs spinning round it
 * (`BoardLeapArc` painter), read from the unit's live position. Spawn it at take-off, and draw the unit itself
 * raised by `kinematicHopHeight('arc', heightPx, share)` so the two match.
 */

import { BOARD_LEAP_ARC_EFFECT_TYPE, type BoardLeapArcData } from '../effect_defs/boardPieceEffects';
import type { Unit } from '../units/Unit';
import { Effect } from './Effect';

export interface LeapArcOptions {
    /** Landing point, world px. */
    to: { x: number; y: number };
    /** Flight time on the unit's own clock. */
    seconds: number;
    /** Peak height (px). */
    heightPx: number;
    /** Trail colour, and the brighter colour of the spinning arcs. */
    color: number;
    accent: number;
}

/** `unit` standing at its take-off point. */
export function createLeapArc(unit: Unit, { to, seconds, heightPx, color, accent }: LeapArcOptions): Effect {
    const data: BoardLeapArcData = {
        unitId: unit.id,
        toDx: to.x - unit.x,
        toDy: to.y - unit.y,
        heightPx,
        radius: unit.radius,
        color,
        accent,
    };
    return new Effect({
        x: unit.x,
        y: unit.y,
        duration: seconds,
        effectType: BOARD_LEAP_ARC_EFFECT_TYPE,
        effectData: { ...data },
        timeDomain: 'owner',
        ownerActorId: unit.id,
    });
}
