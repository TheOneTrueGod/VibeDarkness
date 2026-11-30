/**
 * Pure geometry helpers for cone hit tests (no ability/engine imports).
 */

/** True if (ux, uy) lies in the cone from (casterX, casterY) along (dirX, dirY) within [minR, maxR]. */
export function pointInCone(
    casterX: number,
    casterY: number,
    ux: number,
    uy: number,
    dirX: number,
    dirY: number,
    minR: number,
    maxR: number,
    halfAngleRad: number,
): boolean {
    const vx = ux - casterX;
    const vy = uy - casterY;
    const dist = Math.sqrt(vx * vx + vy * vy);
    if (dist < minR || dist > maxR) return false;
    if (dist === 0) return false;
    const nx = vx / dist;
    const ny = vy / dist;
    const dDot = dirX * nx + dirY * ny;
    return dDot >= Math.cos(halfAngleRad);
}

/**
 * True when a circle overlaps the cone sector (the part of the ring `minR..maxR` within `halfAngleRad` of
 * the aim). Exact: a centre inside counts, and so does a body that only crosses a side edge, the far arc
 * or the near arc.
 */
export function circleOverlapsCone(
    originX: number,
    originY: number,
    cx: number,
    cy: number,
    radius: number,
    dirX: number,
    dirY: number,
    minR: number,
    maxR: number,
    halfAngleRad: number,
): boolean {
    const reach = Math.max(0, radius);
    const vx = cx - originX;
    const vy = cy - originY;
    const dist = Math.hypot(vx, vy);
    if (dist - reach > maxR) return false;
    if (dist + reach < minR) return false;
    if (dist <= 1e-9) return reach >= minR;
    // Within the angle span: the nearest point of the sector is along the centre's own ray.
    const dot = (dirX * vx + dirY * vy) / dist;
    if (dot >= Math.cos(halfAngleRad)) return true;
    // Outside it: the nearest point is on the side edge on the centre's side (a segment minR..maxR).
    const cross = dirX * vy - dirY * vx;
    const side = cross >= 0 ? 1 : -1;
    const ex = dirX * Math.cos(halfAngleRad) - dirY * Math.sin(halfAngleRad) * side;
    const ey = dirY * Math.cos(halfAngleRad) + dirX * Math.sin(halfAngleRad) * side;
    const t = Math.min(maxR, Math.max(minR, vx * ex + vy * ey));
    return Math.hypot(vx - ex * t, vy - ey * t) <= reach;
}
