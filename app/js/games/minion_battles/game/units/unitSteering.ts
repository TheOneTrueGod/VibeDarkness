/**
 * Unit steering - walking by direction instead of along a path.
 *
 * `unit.steer` is a held direction: while it is set the unit walks that way every tick, at the same speed and
 * past the same walls, tethers and full cells as a unit on a path (`takeWalkStep`). It has no destination, so
 * nothing ends it but `setUnitSteer`: a dash, knockback or stun only interrupts it. See `Unit.steer`.
 */

import type { Unit } from './Unit';
import type { EngineContext } from '../EngineContext';
import type { SteerDirection } from '../realtime/realtimeTypes';
import { getUnitMaxPerTile, getUnitShovePriority } from './unit_defs/unitDef';
import { clearUnitMovement, getUnitWalkSpeedPx, takeWalkStep } from './unitMovementTick';

/**
 * Steer the unit in `dir`, or let go of it with null. A direction replaces any walk the unit had (path and
 * durable goal) and ends a paused one. Letting go only stops the unit. `{ x: 0, y: 0 }` counts as null.
 */
export function setUnitSteer(unit: Unit, dir: SteerDirection | null): void {
    if (!dir || (dir.x === 0 && dir.y === 0)) {
        unit.steer = null;
        return;
    }
    clearUnitMovement(unit);
    unit.movementPaused = false;
    unit.steer = { x: dir.x, y: dir.y };
}

/** Unit vector of a steer direction, so a diagonal is no faster than a straight line. */
export function getSteerVector(dir: SteerDirection): { x: number; y: number } {
    const scale = dir.x !== 0 && dir.y !== 0 ? Math.SQRT1_2 : 1;
    return { x: dir.x * scale, y: dir.y * scale };
}

/**
 * Walk a steered unit for `dt` local seconds. Called by the movement tick where path walking runs, once the
 * unit is known to be free to walk (`updateUnit`).
 */
export function stepUnitSteering(unit: Unit, dt: number, engine: EngineContext): void {
    if (!unit.steer) return;
    const distance = getUnitWalkSpeedPx(unit, engine) * dt;
    if (!(distance > 0)) return;

    const dir = getSteerVector(unit.steer);
    const nextX = unit.x + dir.x * distance;
    const nextY = unit.y + dir.y * distance;
    if (takeWalkStep(unit, nextX, nextY, engine, isCellFullFor) !== 'cell') return;

    // The cell ahead is full. A diagonal may still get past on one axis; otherwise hold until there is room.
    if (dir.x === 0 || dir.y === 0) return;
    if (takeWalkStep(unit, nextX, unit.y, engine, isCellFullFor) === 'moved') return;
    takeWalkStep(unit, unit.x, nextY, engine, isCellFullFor);
}

/**
 * Whether crowding keeps the unit out of a cell. Same rules as `checkCellCrossingOccupancy`: only units with a
 * per-tile limit are managed, and shovers push their way in.
 */
function isCellFullFor(unit: Unit, engine: EngineContext, col: number, row: number): boolean {
    const maxPerTile = getUnitMaxPerTile(unit.characterId);
    if (maxPerTile === undefined || getUnitShovePriority(unit.characterId) !== undefined) return false;
    return engine.cellOccupancyManager ? !engine.cellOccupancyManager.canEnter(col, row, maxPerTile) : false;
}
