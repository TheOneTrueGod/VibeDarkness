/**
 * Pure maths for `KinematicTravelBehaviour`: a polyline of waypoints, an easing curve over it, and a render-only
 * hop height. No engine imports, so painters (a leap's shadow and trail) can draw the same curve the caster flies.
 */

export interface TravelPoint {
    x: number;
    y: number;
}

/** Named easing curves (names, not functions, so a config or an effect's data can carry one). */
export type KinematicEase = 'linear' | 'easeInQuad' | 'easeOutCubic' | 'easeInOutQuad' | 'easeInOutCubic' | 'easeInOutSine';

export function applyKinematicEase(ease: KinematicEase, t: number): number {
    const c = Math.max(0, Math.min(1, t));
    switch (ease) {
        case 'linear':
            return c;
        case 'easeInQuad':
            return c * c;
        case 'easeOutCubic':
            return 1 - (1 - c) ** 3;
        case 'easeInOutQuad':
            return c < 0.5 ? 2 * c * c : 1 - ((-2 * c + 2) ** 2) / 2;
        case 'easeInOutCubic':
            return c < 0.5 ? 4 * c * c * c : 1 - ((-2 * c + 2) ** 3) / 2;
        case 'easeInOutSine':
            return -(Math.cos(Math.PI * c) - 1) / 2;
    }
}

/**
 * How the render-only height runs over the travel.
 * - `arc`: one parabola over the whole travel, peaking half way (a leap).
 * - `hopPerSegment`: a small parabola for each segment between waypoints (heavy steps, one per square).
 * - `hover`: rises quickly, floats, settles at the end (a glide just above the ground).
 */
export type KinematicHopProfile = 'arc' | 'hopPerSegment' | 'hover';

/** Share of the travel a `hover` spends rising (and settling). */
const HOVER_EDGE = 0.2;

/** Cumulative distances along `points` (first entry 0). */
export function cumulativeLengths(points: readonly TravelPoint[]): number[] {
    const out = [0];
    for (let i = 1; i < points.length; i++) {
        out.push(out[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y));
    }
    return out;
}

/** Position `distance` px along the polyline (clamped to its ends) and the index of the segment it is on. */
export function pointAlongPolyline(
    points: readonly TravelPoint[],
    cumulative: readonly number[],
    distance: number,
): { x: number; y: number; segment: number; segmentT: number } {
    const last = points.length - 1;
    if (last <= 0) return { x: points[0]?.x ?? 0, y: points[0]?.y ?? 0, segment: 0, segmentT: 1 };
    const total = cumulative[last]!;
    if (distance >= total) return { x: points[last]!.x, y: points[last]!.y, segment: last - 1, segmentT: 1 };
    const d = Math.max(0, distance);
    let seg = 0;
    while (seg < last - 1 && cumulative[seg + 1]! <= d) seg++;
    const segLen = cumulative[seg + 1]! - cumulative[seg]!;
    const t = segLen > 0 ? (d - cumulative[seg]!) / segLen : 1;
    const a = points[seg]!;
    const b = points[seg + 1]!;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, segment: seg, segmentT: t };
}

/**
 * Render height (px, up) at eased travel share `s` (0..1). `segment` / `segmentT` come from
 * {@link pointAlongPolyline} for `hopPerSegment`.
 */
export function kinematicHopHeight(
    profile: KinematicHopProfile,
    heightPx: number,
    s: number,
    segment?: { segmentT: number },
): number {
    if (heightPx === 0) return 0;
    const c = Math.max(0, Math.min(1, s));
    switch (profile) {
        case 'arc':
            return 4 * heightPx * c * (1 - c);
        case 'hopPerSegment': {
            const t = segment ? segment.segmentT : c;
            return 4 * heightPx * t * (1 - t);
        }
        case 'hover': {
            const rise = Math.min(1, c / HOVER_EDGE, (1 - c) / HOVER_EDGE);
            return heightPx * Math.sin((Math.max(0, rise) * Math.PI) / 2);
        }
    }
}
