/**
 * Curved projectile paths: a constant turn rate makes a projectile fly a circular arc.
 *
 * Sign convention (both `launchAngleRad` and `turnRate`): **positive = counter-clockwise on screen**
 * (from +x towards -y, since screen y points down). This is the opposite of `withAimOffset` and of
 * plain `atan2` angles, which grow clockwise on screen.
 *
 * `solveCurveToPoint` finds the arc that leaves `from` at a set angle off the straight line and passes
 * through `to`. `turnStep` is the exact per-step motion along such an arc; `Projectile.move` and
 * `sampleCurve` both use it, so a projectile, its preview and the tests agree to float precision and
 * the result does not depend on how a tick is cut into pieces.
 *
 * Pure: no engine, no randomness.
 */

export interface Point {
    x: number;
    y: number;
}

export interface CurveToPointSolution {
    /** Unit launch direction. */
    dirX: number;
    dirY: number;
    /** Turn rate in rad/s (positive = counter-clockwise on screen). 0 for a straight shot. */
    turnRate: number;
    /** Distance flown along the arc from `from` to `to`. Equals the straight distance when `turnRate` is 0. */
    arcLength: number;
    /** Distance flown for one full circle back to `from`. Equals `arcLength` when `turnRate` is 0 (no loop). */
    loopLength: number;
}

/** Below this launch angle (or `sin` of it) the path is treated as a straight line. */
const STRAIGHT_EPSILON = 1e-9;

/**
 * Constant-turn-rate arc from `from` that leaves at `launchAngleRad` off the straight line to `to`
 * (signed: + = counter-clockwise in screen space) and passes through `to`.
 *
 * With D = |to - from| and θ the launch angle: radius R = D / (2 sin|θ|), `arcLength` = 2R|θ|,
 * `loopLength` = 2πR, and `turnRate` = speed / R with the sign opposite to θ (the path bends back onto
 * the line). θ = 0, a zero-length aim, or |θ| at or past π gives a straight line along the aim.
 * θ = ±90° makes the throw line the circle's diameter (a returning loop).
 */
export function solveCurveToPoint(from: Point, to: Point, launchAngleRad: number, speed: number): CurveToPointSolution {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const aimX = dist > 0 ? dx / dist : 1;
    const aimY = dist > 0 ? dy / dist : 0;
    const absTheta = Math.abs(launchAngleRad);
    const sinTheta = Math.sin(absTheta);
    if (dist === 0 || absTheta < STRAIGHT_EPSILON || absTheta >= Math.PI || sinTheta < STRAIGHT_EPSILON || speed <= 0) {
        return { dirX: aimX, dirY: aimY, turnRate: 0, arcLength: dist, loopLength: dist };
    }

    // Counter-clockwise on screen is a negative rotation in y-down (atan2) terms.
    const screenRot = -launchAngleRad;
    const cos = Math.cos(screenRot);
    const sin = Math.sin(screenRot);
    const radius = dist / (2 * sinTheta);
    return {
        dirX: aimX * cos - aimY * sin,
        dirY: aimX * sin + aimY * cos,
        turnRate: -Math.sign(launchAngleRad) * (speed / radius),
        arcLength: 2 * radius * absTheta,
        loopLength: 2 * Math.PI * radius,
    };
}

/** Bisection steps for {@link launchAngleForArcLength} (far below a pixel of error). */
const ARC_SOLVE_STEPS = 48;

/**
 * Launch angle (radians, unsigned) whose arc from one end of a `chord` px line to the other is `arcLength`
 * px long: the θ with `chord * θ / sin θ = arcLength` (see {@link solveCurveToPoint}). A shorter chord
 * needs a wider angle (a fatter curve), so a fixed arc length keeps the flight time the same however far
 * the aim is. Clamped to `minRad..maxRad` (`maxRad` below π); an arc no longer than the chord gives
 * `minRad`. Pure and deterministic (fixed bisection).
 */
export function launchAngleForArcLength(chord: number, arcLength: number, minRad: number, maxRad: number): number {
    const lo0 = Math.max(0, minRad);
    const hi0 = Math.max(lo0, Math.min(maxRad, Math.PI - 1e-6));
    if (chord <= 0) return hi0;
    const ratio = arcLength / chord;
    const lengthRatio = (t: number) => (t < STRAIGHT_EPSILON ? 1 : t / Math.sin(t));
    if (ratio <= lengthRatio(lo0)) return lo0;
    if (ratio >= lengthRatio(hi0)) return hi0;
    let lo = lo0;
    let hi = hi0;
    for (let i = 0; i < ARC_SOLVE_STEPS; i++) {
        const mid = (lo + hi) / 2;
        if (lengthRatio(mid) < ratio) lo = mid;
        else hi = mid;
    }
    return (lo + hi) / 2;
}

/** Widest launch angle a fixed-arc-length curve opens to (a very close aim): past this it loops backwards. */
export const DEFAULT_MAX_CURVE_LAUNCH_DEG = 135;

/** One point of a launch-angle-by-distance curve: aims `chordPx` away leave at `deg` (unsigned). */
export interface CurveAngleStop {
    chordPx: number;
    deg: number;
}

/**
 * Unsigned launch angle (degrees) for an aim `chord` px away, read off `stops` (sorted by `chordPx`):
 * linear between neighbouring stops, held flat before the first and after the last. Pure.
 */
export function launchAngleFromStops(stops: readonly CurveAngleStop[], chord: number): number {
    if (stops.length === 0) return 0;
    if (chord <= stops[0]!.chordPx) return stops[0]!.deg;
    for (let i = 1; i < stops.length; i++) {
        const b = stops[i]!;
        if (chord > b.chordPx) continue;
        const a = stops[i - 1]!;
        const span = b.chordPx - a.chordPx;
        const t = span > 0 ? (chord - a.chordPx) / span : 1;
        return a.deg + (b.deg - a.deg) * t;
    }
    return stops[stops.length - 1]!.deg;
}

/**
 * The signed launch angle (degrees) a `withCurveToAim` curve uses for an aim `chord` px away. Fixed unless
 * `launchAngleByChord` or `arcLengthPx` is set:
 * - `launchAngleByChord` (wins): read off those distance / angle stops, so the designer picks where the
 *   curve opens past 90 degrees (leaving backwards) and how flat it is at range.
 * - `arcLengthPx`: solved so the arc is that long (wider for a closer aim), between |`launchAngleDeg`| and
 *   `maxLaunchAngleDeg`.
 * The side always comes from the sign of `launchAngleDeg`. Previews call it with the same options to match
 * the flight.
 */
export function curveLaunchAngleDeg(
    curve: {
        launchAngleDeg: number;
        arcLengthPx?: number;
        maxLaunchAngleDeg?: number;
        launchAngleByChord?: readonly CurveAngleStop[];
    },
    chord: number,
): number {
    if (curve.launchAngleDeg === 0) return 0;
    if (curve.launchAngleByChord) {
        return Math.sign(curve.launchAngleDeg) * launchAngleFromStops(curve.launchAngleByChord, chord);
    }
    if (curve.arcLengthPx === undefined) return curve.launchAngleDeg;
    const toRad = Math.PI / 180;
    const rad = launchAngleForArcLength(
        chord,
        curve.arcLengthPx,
        Math.abs(curve.launchAngleDeg) * toRad,
        (curve.maxLaunchAngleDeg ?? DEFAULT_MAX_CURVE_LAUNCH_DEG) * toRad,
    );
    return Math.sign(curve.launchAngleDeg) * (rad / toRad);
}

/**
 * Point on the segment from `from` to `aim`, `shortfallPx` short of `aim`.
 * A non-positive shortfall, or a zero-length aim, returns `aim`. The result never passes `from`.
 */
export function retreatAim(from: Point, aim: Point, shortfallPx: number): Point {
    const dx = aim.x - from.x;
    const dy = aim.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0 || shortfallPx <= 0) return { x: aim.x, y: aim.y };
    const keep = Math.max(0, dist - shortfallPx);
    const scale = keep / dist;
    return { x: from.x + dx * scale, y: from.y + dy * scale };
}

/** Displacement and end velocity of one constant-turn step. See {@link turnStep}. */
export interface TurnStepResult {
    dx: number;
    dy: number;
    vx: number;
    vy: number;
}

/**
 * Exact motion over `dt` seconds for velocity (`vx`, `vy`) turning at `turnRate` rad/s (positive =
 * counter-clockwise on screen): the chord from start to end of the arc, and the velocity at the end.
 * The turn is split by time, so two steps of dt/2 land exactly where one step of dt does.
 * `turnRate` 0 is a straight step.
 */
export function turnStep(vx: number, vy: number, turnRate: number, dt: number): TurnStepResult {
    if (turnRate === 0 || dt === 0) return { dx: vx * dt, dy: vy * dt, vx, vy };
    // y-down rotation rate (positive = clockwise on screen).
    const w = -turnRate;
    const phi = w * dt;
    const s = Math.sin(phi);
    const c = Math.cos(phi);
    // ∫ R(w t) v dt = (1/w) [sin(phi) v + (1 - cos(phi)) J v], with J v = (-vy, vx).
    const oneMinusC = 1 - c;
    return {
        dx: (s * vx - oneMinusC * vy) / w,
        dy: (s * vy + oneMinusC * vx) / w,
        vx: vx * c - vy * s,
        vy: vx * s + vy * c,
    };
}

/**
 * The point `distance` px along the solved path from `from` (for previews and tests). Past `arcLength`
 * the path keeps curving round the same circle; a straight solution keeps going straight.
 */
export function sampleCurve(from: Point, sol: CurveToPointSolution, speed: number, distance: number): Point {
    if (sol.turnRate === 0 || speed <= 0) {
        return { x: from.x + sol.dirX * distance, y: from.y + sol.dirY * distance };
    }
    const step = turnStep(sol.dirX * speed, sol.dirY * speed, sol.turnRate, distance / speed);
    return { x: from.x + step.dx, y: from.y + step.dy };
}
