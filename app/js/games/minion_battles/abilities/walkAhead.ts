/** Where a walking unit will be in a moment, for attacks that lead their target. */

import type { EngineContext } from '../game/EngineContext';
import type { Unit } from '../game/units/Unit';
import { getUnitWalkSpeedPx } from '../game/units/unitMovementTick';
import type { Point } from './strikeShapes';
import { pathCellPoint } from '../terrain/pathCell';

/** How closely the way of a steered unit is checked for walls. */
const PROBE_PX = 8;

/**
 * Where `unit` will be `seconds` from now if it keeps walking as it does: along its path and no further than its end,
 * or straight on when it is steered (real time), up to the first wall. Null when it is not walking.
 */
export function walkAheadSpot(engine: EngineContext, unit: Unit, seconds: number): Point | null {
    let left = getUnitWalkSpeedPx(unit, engine) * seconds;
    if (!(left > 0)) return null;
    let at: Point = { x: unit.x, y: unit.y };

    if (unit.steer) {
        const { x, y } = unit.steer;
        const length = Math.hypot(x, y);
        if (length === 0) return null;
        for (; left > 0; left -= PROBE_PX) {
            const go = Math.min(left, PROBE_PX) / length;
            const next = { x: at.x + x * go, y: at.y + y * go };
            if (engine.terrainManager && !engine.terrainManager.isPassable(next.x, next.y)) break;
            at = next;
        }
        return at;
    }

    const path = unit.movementPaused ? [] : (unit.movement?.path ?? []);
    if (path.length === 0) return null;
    for (const [i, cell] of path.entries()) {
        const to = (i === path.length - 1 && unit.movement?.targetPixel) || pathCellPoint(cell);
        const far = Math.hypot(to.x - at.x, to.y - at.y);
        if (far >= left) return { x: at.x + ((to.x - at.x) / far) * left, y: at.y + ((to.y - at.y) / far) * left };
        at = { x: to.x, y: to.y };
        left -= far;
    }
    return at;
}
