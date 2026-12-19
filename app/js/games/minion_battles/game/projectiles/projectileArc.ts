/**
 * How high a lobbed projectile is drawn above its ground position. Render-only: hit detection and landing
 * stay on the ground line. Shared by the lobbed orb visual and particle trails that follow the arc.
 */
export interface ArcingProjectile {
    distanceTraveled?: number;
    maxDistance?: number;
    arcHeight?: number;
}

/** Screen-up offset in px: a parabola over the flight, peaking at `arcHeight` halfway. */
export function projectileArcLiftPx(proj: ArcingProjectile): number {
    const max = proj.maxDistance ?? 0;
    if (max <= 0) return 0;
    const t = Math.min(1, (proj.distanceTraveled ?? 0) / max);
    const height = proj.arcHeight ?? Math.min(max * 0.4, 100);
    return 4 * t * (1 - t) * height;
}
