/**
 * Units that come at their target in a curve (`UnitDef.approachArc`): on the last straight stretch of a chase they walk
 * some degrees off the line to it, always the same ones to the same side. A fixed angle off a line that keeps turning
 * is a spiral, so the way bends smoothly and still ends at the target. It works the same for a target that moves.
 *
 * Side and angle come from `moveJitter`, which is saved with the unit: a restored battle bends the same way.
 */

import { hasLineOfWalk } from '../../pathfinding/lineOfWalk';
import { getNavProfileForUnit } from '../../pathfinding/navProfile';
import type { TerrainManager } from '../../terrain/TerrainManager';
import type { Unit } from './Unit';
import { getUnitApproachArc } from './unit_defs/unitDef';

export interface ApproachArc {
    /** Degrees off the straight line. Each unit has its own between these. 40 makes the way about a third longer. */
    minDeg: number;
    maxDeg: number;
}

/** Nearer than this it straightens out, so nobody circles their target. */
const STRAIGHTENS_PX = 110;

/** Signed angle in radians off the line to a target this far away. 0 for a unit that walks straight. */
export function approachAngle(unit: Unit, distancePx: number): number {
    const arc = getUnitApproachArc(unit.characterId);
    if (!arc) return 0;
    const side = unit.moveJitter < 0.5 ? -1 : 1;
    const within = (unit.moveJitter * 2) % 1;
    const degrees = arc.minDeg + (arc.maxDeg - arc.minDeg) * within;
    return side * ((degrees * Math.PI) / 180) * Math.min(1, distancePx / STRAIGHTENS_PX);
}

/**
 * Where a step of `step` px towards (toX, toY) ends for a unit that comes in a curve. Null when it has to go straight:
 * it does not curve at all, or from there something would be in the way to the target.
 */
export function stepAlongArc(
    unit: Unit,
    toX: number,
    toY: number,
    step: number,
    terrain: TerrainManager | null | undefined,
): { x: number; y: number } | null {
    const dx = toX - unit.x;
    const dy = toY - unit.y;
    const angle = approachAngle(unit, Math.hypot(dx, dy));
    if (angle === 0) return null;
    const heading = Math.atan2(dy, dx) + angle;
    const x = unit.x + Math.cos(heading) * step;
    const y = unit.y + Math.sin(heading) * step;
    if (terrain && !hasLineOfWalk(terrain.nav, getNavProfileForUnit(unit), x, y, toX, toY)) return null;
    return { x, y };
}
