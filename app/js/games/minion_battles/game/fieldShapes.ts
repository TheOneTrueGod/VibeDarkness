/**
 * Field shapes - the ground area a lingering field covers, and which way it shoves what is inside.
 *
 * A field (e.g. the Gravity Locus field buff) stores one `FieldShape` in world space and asks it:
 * - `fieldShapeContains`: is this point inside? (unit centres, like the old radius check)
 * - `fieldShapeNudge`: the nudge for a unit at this point, for a {@link FieldNudgeDirection}.
 *
 * Shapes are plain JSON, so a field serializes its shape as-is. Rectangles reuse the
 * `OrientedRect` geometry from `hitboxes/OrientedRectHitbox.ts`, so the field, its telegraph and any
 * rectangle hitbox agree on what "inside" means.
 */

import {
    orientedRectFromCentre,
    pointInOrientedRect,
    toOrientedRectLocal,
    type OrientedRect,
} from '../hitboxes/OrientedRectHitbox';

/** A disk around (`x`, `y`). */
export interface CircleFieldShape {
    kind: 'circle';
    x: number;
    y: number;
    radius: number;
}

/** A rectangle centred on (`centerX`, `centerY`) whose length runs along the unit vector (`dirX`, `dirY`). */
export interface RectFieldShape {
    kind: 'rect';
    centerX: number;
    centerY: number;
    dirX: number;
    dirY: number;
    length: number;
    width: number;
}

export type FieldShape = CircleFieldShape | RectFieldShape;

/**
 * Which way a field shoves a unit inside it:
 * - `towardCentre`: in toward the centre, never past it (a pull).
 * - `awayFromCentre`: straight out from the centre.
 * - `awayFromAxis`: sideways, away from the shape's length axis ("parting the waves"). A unit on the axis
 *   goes to the `+across` side. Circles have no axis, so they push away from the centre.
 */
export type FieldNudgeDirection = 'towardCentre' | 'awayFromCentre' | 'awayFromAxis';

const EPSILON = 1e-3;

/**
 * A rectangle that keeps its back edge where a `baseLength` rectangle centred on `anchor` would have it, and
 * runs `length` forward along `dir`. With `length === baseLength` it is centred on `anchor`; longer ones grow
 * away from whoever aimed it (Gravity Locus's Push field under Wide Locus).
 */
export function rectFieldFromBackEdge(
    anchor: { x: number; y: number },
    dir: { x: number; y: number },
    baseLength: number,
    length: number,
    width: number,
): RectFieldShape {
    const centreOffset = length / 2 - baseLength / 2;
    return {
        kind: 'rect',
        centerX: anchor.x + dir.x * centreOffset,
        centerY: anchor.y + dir.y * centreOffset,
        dirX: dir.x,
        dirY: dir.y,
        length,
        width,
    };
}

/** The rectangle's full geometry (corners, half extents) for hit tests and drawing. */
export function rectFieldGeometry(shape: RectFieldShape): OrientedRect {
    return orientedRectFromCentre(
        { x: shape.centerX, y: shape.centerY },
        { x: shape.dirX, y: shape.dirY },
        shape.length,
        shape.width,
    );
}

/** The shape's centre. */
export function fieldShapeCentre(shape: FieldShape): { x: number; y: number } {
    return shape.kind === 'circle' ? { x: shape.x, y: shape.y } : { x: shape.centerX, y: shape.centerY };
}

/** True when (`px`, `py`) lies inside the shape (edges included). */
export function fieldShapeContains(shape: FieldShape, px: number, py: number): boolean {
    if (shape.kind === 'circle') {
        const dx = px - shape.x;
        const dy = py - shape.y;
        return dx * dx + dy * dy <= shape.radius * shape.radius;
    }
    return pointInOrientedRect(rectFieldGeometry(shape), px, py);
}

/**
 * The nudge (px) for a unit at (`px`, `py`) inside `shape`, `distance` long, or null when there is no way to
 * go (a pull that is already at the centre).
 */
export function fieldShapeNudge(
    shape: FieldShape,
    direction: FieldNudgeDirection,
    px: number,
    py: number,
    distance: number,
): { x: number; y: number } | null {
    if (direction === 'awayFromAxis' && shape.kind === 'rect') {
        const { across } = toOrientedRectLocal(rectFieldGeometry(shape), px, py);
        const side = across < 0 ? -1 : 1;
        return { x: -shape.dirY * side * distance, y: shape.dirX * side * distance };
    }

    const centre = fieldShapeCentre(shape);
    const dx = px - centre.x;
    const dy = py - centre.y;
    const dist = Math.hypot(dx, dy);
    if (direction === 'towardCentre') {
        if (dist < EPSILON) return null;
        const pull = Math.min(distance, dist);
        return { x: -(dx / dist) * pull, y: -(dy / dist) * pull };
    }
    if (dist < EPSILON) return { x: distance, y: 0 };
    return { x: (dx / dist) * distance, y: (dy / dist) * distance };
}
