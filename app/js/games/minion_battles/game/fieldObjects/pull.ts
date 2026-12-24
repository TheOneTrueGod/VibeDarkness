/**
 * Pull a unit's own dropped weapons toward an aim point.
 *
 * Aim, with distances from the unit measured from its edge (centre + `Unit.radius`):
 * - an explicit `aimPoint` when the caller gives one (a swing's hitbox centre), with `aimScatter` error;
 * - while the unit walks, `aimAhead` along its walking direction (`Unit.lastMoveHeading`), with
 *   `aimScatter` error;
 * - while it stands still, the band `standingBand.min`–`standingBand.max` around it: a token outside the
 *   band is drawn in to its outer edge, one inside pushed out to its inner edge, and one in it stays.
 * Scatter uses the battle RNG, so every client agrees. A token moves at most `maxDistance`, stopping
 * short of impassable terrain. Its position changes on the frame of the pull; the slide is drawn from
 * `DroppedWeapon.slide` (see `FieldObjectRenderer`).
 *
 * Selection: the `nearest` tokens closest to the unit, then of those the `farthest` farthest away
 * (omitted = all of them). Ties break on id, so selection is deterministic.
 */
import type { Unit } from '../units/Unit';
import type { DroppedWeapon, FieldObjectHost, FieldObjectManager } from './FieldObjectManager';

/** Seconds a pulled token slides. Visual only: the token is at its new spot from the first frame. */
export const DROPPED_WEAPON_PULL_SLIDE_DURATION = 0.45;
/** Spacing of the passability samples along a pull, in pixels. */
const PULL_PASSABILITY_STEP = 4;
/** Resolution of the scatter rolls. */
const SCATTER_RNG_STEPS = 10000;

export interface DroppedWeaponPullSpec {
    /** Pixels past the edge of a walking unit that the pull aims at. Default 0. */
    aimAhead?: number;
    /**
     * Each token aims at its own random point within this many pixels of the aim point. Applies to a
     * walking unit and to an explicit aim point, not to the standing band.
     */
    aimScatter: number;
    /**
     * Distance band, in pixels past the unit's edge, that a standing unit pulls its tokens into.
     * Omitted = a ring at `aimAhead`.
     */
    standingBand?: { min: number; max: number };
    /** Most pixels a token moves. */
    maxDistance: number;
    /** How many of the unit's closest tokens are considered. */
    nearest: number;
    /** Of those, how many are pulled, farthest first. Omitted pulls all of them. */
    farthest?: number;
    /** Seconds the slide is drawn over. Default `DROPPED_WEAPON_PULL_SLIDE_DURATION`. */
    slideDuration?: number;
}

/** Where a token was before a pull, for drawing the slide. Serialized on the token. */
export interface DroppedWeaponSlide {
    fromX: number;
    fromY: number;
    startedAtGameTime: number;
    duration: number;
}

interface PullHost extends FieldObjectHost {
    state?: { fieldObjects?: FieldObjectManager };
}

/** Unit vector the unit is walking along right now, or null while it stands still. */
export function walkingHeading(
    unit: Pick<Unit, 'lastMoveHeading' | 'movement' | 'steer'>,
): { x: number; y: number } | null {
    const heading = unit.lastMoveHeading;
    if ((!unit.movement && !unit.steer) || !heading) return null;
    const len = Math.hypot(heading.x, heading.y);
    return len > 1e-6 ? { x: heading.x / len, y: heading.y / len } : null;
}

type PullUnit = Pick<Unit, 'x' | 'y' | 'radius' | 'lastMoveHeading' | 'movement' | 'steer'>;

/** Where `spec` aims a token at (x, y) when the caller gives no aim point, and the scatter to apply. */
function defaultAim(
    unit: PullUnit,
    spec: DroppedWeaponPullSpec,
    x: number,
    y: number,
): { x: number; y: number; scatter: number } {
    const heading = walkingHeading(unit);
    if (heading) {
        const reach = unit.radius + (spec.aimAhead ?? 0);
        return { x: unit.x + heading.x * reach, y: unit.y + heading.y * reach, scatter: spec.aimScatter };
    }
    // Standing still: the nearest point in the band. A token on the unit's centre goes along +x.
    const band = spec.standingBand ?? { min: spec.aimAhead ?? 0, max: spec.aimAhead ?? 0 };
    const dx = x - unit.x;
    const dy = y - unit.y;
    const len = Math.hypot(dx, dy);
    const ux = len > 1e-6 ? dx / len : 1;
    const uy = len > 1e-6 ? dy / len : 0;
    const reach = Math.min(Math.max(len, unit.radius + band.min), unit.radius + Math.max(band.min, band.max));
    return { x: unit.x + ux * reach, y: unit.y + uy * reach, scatter: 0 };
}

/** The tokens `spec` picks for `owner` at (x, y): nearest `spec.nearest`, then farthest `spec.farthest`. */
export function selectPulledWeapons(
    weapons: readonly DroppedWeapon[],
    ownerUnitId: string,
    x: number,
    y: number,
    spec: Pick<DroppedWeaponPullSpec, 'nearest' | 'farthest'>,
): DroppedWeapon[] {
    const ranked = weapons
        .filter((weapon) => weapon.ownerUnitId === ownerUnitId)
        .map((weapon) => ({ weapon, dist: Math.hypot(weapon.x - x, weapon.y - y) }))
        .sort((a, b) => a.dist - b.dist || (a.weapon.id < b.weapon.id ? -1 : a.weapon.id > b.weapon.id ? 1 : 0));
    const nearest = ranked.slice(0, Math.max(0, spec.nearest));
    if (spec.farthest === undefined) return nearest.map((entry) => entry.weapon);
    return nearest.slice(Math.max(0, nearest.length - spec.farthest)).reverse().map((entry) => entry.weapon);
}

/**
 * Pull `unit`'s dropped weapons per `spec`. Returns the tokens that moved.
 * `aimPoint`, when given, is every token's aim (before scatter) in place of the walking/ring aim.
 */
export function pullDroppedWeapons(
    engine: unknown,
    unit: Unit,
    spec: DroppedWeaponPullSpec,
    aimPoint?: { x: number; y: number },
): DroppedWeapon[] {
    const host = engine as PullHost;
    const manager = host.state?.fieldObjects;
    if (!manager) return [];
    const picked = selectPulledWeapons(manager.droppedWeapons, unit.id, unit.x, unit.y, spec);
    if (picked.length === 0) return [];
    const moved: DroppedWeapon[] = [];
    for (const weapon of picked) {
        const aim = aimPoint ? { ...aimPoint, scatter: spec.aimScatter } : defaultAim(unit, spec, weapon.x, weapon.y);
        const target = scatter(host, aim.x, aim.y, aim.scatter);
        const dest = pullDestination(host, weapon.x, weapon.y, target.x, target.y, spec.maxDistance);
        if (dest.x === weapon.x && dest.y === weapon.y) continue;
        manager.moveDroppedWeapon(host, weapon.id, dest.x, dest.y, spec.slideDuration ?? DROPPED_WEAPON_PULL_SLIDE_DURATION);
        moved.push(weapon);
    }
    return moved;
}

function scatter(host: FieldObjectHost, x: number, y: number, radius: number): { x: number; y: number } {
    if (!(radius > 0)) return { x, y };
    const angle = (host.generateRandomInteger(0, SCATTER_RNG_STEPS - 1) / SCATTER_RNG_STEPS) * Math.PI * 2;
    // sqrt spreads points evenly over the disc instead of bunching them at the centre.
    const r = radius * Math.sqrt(host.generateRandomInteger(0, SCATTER_RNG_STEPS) / SCATTER_RNG_STEPS);
    return { x: x + Math.cos(angle) * r, y: y + Math.sin(angle) * r };
}

/** Up to `maxDistance` from (x, y) toward the target, stopping at the last passable sample. */
function pullDestination(
    host: FieldObjectHost,
    x: number,
    y: number,
    targetX: number,
    targetY: number,
    maxDistance: number,
): { x: number; y: number } {
    const dx = targetX - x;
    const dy = targetY - y;
    const dist = Math.hypot(dx, dy);
    const travel = Math.min(dist, Math.max(0, maxDistance));
    if (travel <= 0) return { x, y };
    const ux = dx / dist;
    const uy = dy / dist;
    const terrain = host.terrainManager;
    if (!terrain) return { x: x + ux * travel, y: y + uy * travel };
    let reached = 0;
    for (let step = PULL_PASSABILITY_STEP; ; step += PULL_PASSABILITY_STEP) {
        const at = Math.min(step, travel);
        if (!terrain.isPassable(x + ux * at, y + uy * at)) break;
        reached = at;
        if (at >= travel) break;
    }
    return { x: x + ux * reached, y: y + uy * reached };
}
