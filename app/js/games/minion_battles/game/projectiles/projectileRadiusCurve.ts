/**
 * Radius over flight: a projectile whose hit radius changes as it flies, linearly from `startRadius` at
 * launch to `endRadius` at the end of its range (a shrinking orb, a widening wave). Progress is travel
 * progress (`distanceTraveled / maxDistance`), which is the lifetime fraction for a constant-speed flight
 * and stands still with the projectile during hitstop. The renderer scales the visual with `radius`.
 *
 * Plain data on the projectile instance (`Projectile.radiusOverFlight`), serialized with it.
 */

export interface ProjectileRadiusOverFlight {
    /** Radius at launch (px). */
    startRadius: number;
    /** Radius at the end of the range (px). */
    endRadius: number;
}

/** 0 at launch .. 1 at max range. A zero-range projectile counts as finished. */
export function projectileFlightProgress(proj: { distanceTraveled: number; maxDistance: number }): number {
    if (proj.maxDistance <= 0) return 1;
    return Math.max(0, Math.min(1, proj.distanceTraveled / proj.maxDistance));
}

/** The radius at `progress` (clamped to 0..1). */
export function radiusAtFlightProgress(curve: ProjectileRadiusOverFlight, progress: number): number {
    const t = Math.max(0, Math.min(1, progress));
    return curve.startRadius + (curve.endRadius - curve.startRadius) * t;
}

export function cloneRadiusOverFlight(curve: ProjectileRadiusOverFlight): ProjectileRadiusOverFlight {
    return { startRadius: curve.startRadius, endRadius: curve.endRadius };
}

/** Reads a saved curve; null when `data` is not one. */
export function parseRadiusOverFlight(data: unknown): ProjectileRadiusOverFlight | null {
    const d = data as Partial<ProjectileRadiusOverFlight> | null | undefined;
    if (!d || typeof d.startRadius !== 'number' || typeof d.endRadius !== 'number') return null;
    return { startRadius: d.startRadius, endRadius: d.endRadius };
}
