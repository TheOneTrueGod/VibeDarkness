/**
 * An area cut into equal slices round its middle, like a clock face: "which slice am I in" and "that slice, between
 * these two distances" as a strike shape. Used by attacks that mark whole sections of the floor at once and by ground
 * that behaves differently in one section (`directors/slowSection`).
 */

import type { StrikeShape } from '../../abilities/strikeShapes';

export interface AreaSections {
    /** How many equal slices. */
    slices: number;
    /** Angle (radians) where slice 0 starts; slices run clockwise on screen (angles grow towards +y). */
    turn: number;
}

const TAU = Math.PI * 2;

/** Index of the slice holding (x, y), seen from `centre`. */
export function sliceAt(sections: AreaSections, centre: { x: number; y: number }, x: number, y: number): number {
    const a = (((Math.atan2(y - centre.y, x - centre.x) - sections.turn) % TAU) + TAU) % TAU;
    return Math.min(sections.slices - 1, Math.floor(a / (TAU / sections.slices)));
}

/** The angle through the middle of a slice. */
export function sliceMiddle(sections: AreaSections, slice: number): number {
    return sections.turn + ((slice + 0.5) * TAU) / sections.slices;
}

/** A slice between two distances from the middle, as a strike shape. */
export function sliceShape(
    sections: AreaSections,
    centre: { x: number; y: number },
    slice: number,
    r0: number,
    r1: number,
): Extract<StrikeShape, { kind: 'sector' }> {
    const width = TAU / sections.slices;
    const from = sections.turn + slice * width;
    return { kind: 'sector', x: centre.x, y: centre.y, r0, r1, from, to: from + width };
}
