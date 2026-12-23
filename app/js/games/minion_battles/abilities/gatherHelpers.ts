/**
 * Reusable "gather" building blocks: pick enemies in a cone nearest a cursor, and compute an arc
 * formation in front of the caster for them to land in. Pure geometry + selection (no ability state).
 */

import type { Unit } from '../game/units/Unit';
import { compareHitPriority } from '../game/units/hitPriority';
import { areEnemies } from '../game/teams';
import { circleOverlapsCone } from './coneGeometry';
import { filterCombatHitTargets } from './combatTargetFilter';
import { getDirectionFromTo } from './targetHelpers';
import { priorityFillHits } from './priorityFillHits';
import { isImmuneToForcedMovement } from '../game/units/unitTag';

export interface SelectNearestToPointInConeOptions {
    caster: Pick<Unit, 'x' | 'y' | 'teamId'>;
    /** All units to consider (typically `engine.units`). */
    units: readonly Unit[];
    /** Point the cone is aimed toward (cone axis = caster -> aim). */
    aim: { x: number; y: number };
    /** Point candidates are ranked against (usually the cursor; often equal to `aim`). */
    cursor: { x: number; y: number };
    /** Cone length in px (from caster centre). */
    length: number;
    /** Total cone width in degrees. */
    widthDeg: number;
    /** Inner cut-off in px from caster centre: units nearer than this are skipped. Default 0. */
    minRadius?: number;
    maxTargets: number;
    /**
     * Units the player committed to (select lock-ons, in commit order). Those still in the cone take the
     * first slots; the rest fill nearest the cursor. A committed unit outside the cone is ignored.
     */
    priorityUnitIds?: readonly string[];
    /** Extra predicate applied after the default enemy/alive filter. */
    filter?: (unit: Unit) => boolean;
    /** When set, units with active iFrames (and dead/inactive/spawning units) are excluded. */
    gameTime?: number;
}

/**
 * Enemies whose body (collision circle) overlaps the cone, the same test TruncatedConeHitboxSpec previews
 * with, sorted by distance to `cursor` (ties broken by unit id), capped at maxTargets. `priorityUnitIds`
 * still in the cone go first (priority fill, as strict-hitbox lock-ons do).
 */
export function selectNearestToPointInCone(options: SelectNearestToPointInConeOptions): Unit[] {
    const { caster, units, aim, cursor, length, widthDeg, minRadius = 0, maxTargets, priorityUnitIds = [], filter, gameTime } = options;
    const { dirX, dirY } = getDirectionFromTo(caster.x, caster.y, aim.x, aim.y);
    const half = ((widthDeg / 2) * Math.PI) / 180;
    let candidates = units.filter(
        (u) =>
            u.isAlive() &&
            !u.isUntargetable() &&
            areEnemies(caster.teamId, u.teamId) &&
            circleOverlapsCone(caster.x, caster.y, u.x, u.y, u.radius ?? 0, dirX, dirY, minRadius, length, half) &&
            (!filter || filter(u)),
    );
    if (gameTime != null) candidates = filterCombatHitTargets(candidates, gameTime);
    const byCursor = candidates
        .map((unit) => ({ unit, d: (unit.x - cursor.x) ** 2 + (unit.y - cursor.y) ** 2 }))
        .sort((a, b) => compareHitPriority(a.unit, b.unit) || a.d - b.d || (a.unit.id < b.unit.id ? -1 : a.unit.id > b.unit.id ? 1 : 0))
        .map((e) => e.unit);
    return priorityFillHits(priorityUnitIds, byCursor, maxTargets);
}

export interface ConeMovedAndDamageOnly {
    /** Units the gather moves (priority fill, nearest the cursor), at most `maxTargets`. */
    moved: Unit[];
    /** Units the gather cannot move (structures, forced-movement immune) that it still hits, at most `maxTargets`. */
    damageOnly: Unit[];
}

/**
 * Cone selection that splits targets by whether forced movement can move them. Movable units fill the
 * gather's target cap, so an unmovable structure never wastes a slot or a landing spot; structures in the
 * cone are returned separately, nearest the cursor, for damage only.
 */
export function selectConeMovedAndDamageOnly(options: SelectNearestToPointInConeOptions): ConeMovedAndDamageOnly {
    const userFilter = options.filter;
    const moved = selectNearestToPointInCone({
        ...options,
        filter: (u) => !isImmuneToForcedMovement(u) && (!userFilter || userFilter(u)),
    });
    const damageOnly = selectNearestToPointInCone({
        ...options,
        priorityUnitIds: [],
        filter: (u) => isImmuneToForcedMovement(u) && (!userFilter || userFilter(u)),
    });
    return { moved, damageOnly };
}

export interface ComputeArcLandingSlotsOptions {
    caster: { x: number; y: number; radius: number };
    /** Direction reference: slots are centred on caster -> aim. */
    aim: { x: number; y: number };
    count: number;
    /** Gap between the caster's edge and the slot centre (add target radius via `targetRadius`). */
    radiusFromEdge: number;
    /** Angular offset (degrees) of the outermost slots from the aim line. */
    spreadDeg: number;
    /** Added to the arc radius so units touch-but-don't-overlap the caster. Default 0. */
    targetRadius?: number;
}

/**
 * Ordered slot points on an arc in front of the caster: index 0 is the centre slot (for the
 * highest-priority target), then alternating +side / -side moving outward. The outermost ring sits at
 * +/- spreadDeg; intermediate rings are evenly spaced.
 */
export function computeArcLandingSlots(options: ComputeArcLandingSlotsOptions): { x: number; y: number }[] {
    const { caster, aim, count, radiusFromEdge, spreadDeg, targetRadius = 0 } = options;
    if (count <= 0) return [];
    const { dirX, dirY } = getDirectionFromTo(caster.x, caster.y, aim.x, aim.y);
    const baseAngle = Math.atan2(dirY, dirX);
    const radius = caster.radius + targetRadius + radiusFromEdge;
    const maxRing = Math.ceil((count - 1) / 2);
    const slots: { x: number; y: number }[] = [];
    for (let k = 0; k < count; k++) {
        const ring = Math.ceil(k / 2);
        const side = k % 2 === 1 ? 1 : -1;
        const offsetDeg = k === 0 || maxRing === 0 ? 0 : side * (ring / maxRing) * spreadDeg;
        const a = baseAngle + (offsetDeg * Math.PI) / 180;
        slots.push({ x: caster.x + Math.cos(a) * radius, y: caster.y + Math.sin(a) * radius });
    }
    return slots;
}
