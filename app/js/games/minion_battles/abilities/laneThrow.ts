/** The way out of a lane, sideways: is there one, and throwing a unit out of it the short way. */

import { resistsNudge } from '../crowdControl/ccArmourState';
import type { EngineContext } from '../game/EngineContext';
import type { Unit } from '../game/units/Unit';
import type { KnockbackSource } from '../game/units/unitTypes';
import type { TerrainManager } from '../terrain/TerrainManager';

/** A thrown unit lands with this much floor between its body and the lane. */
const CLEARANCE_PX = 6;
/** The way out is looked at this closely, so not even the corner of a wall is missed. */
const PROBE_PX = 2;

export interface ThrowLane {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    widthPx: number;
}

/** Something with a place and a body. */
type Body = Pick<Unit, 'x' | 'y' | 'radius'>;
/** What tells whether a spot can be walked on. Without it every spot can be. */
type Floor = Partial<Pick<TerrainManager, 'isPassable'>>;

export type ThrowEngine = Pick<EngineContext, 'gameTime' | 'eventBus'> & { terrainManager?: TerrainManager | null };

export interface ThrowOptions {
    /** A juggernaut stance does not hold it: for a push that goes through shields, some of which are one. */
    throughJuggernaut?: boolean;
}

/**
 * Throw `unit` out of `lane` over `seconds` (its own time): to the side it stands on, or to the other when that one is
 * walled, along open floor only. False when there is no room on either side, or nothing can push it (a structure, a
 * juggernaut, a boss with its armour up): it stays where it is.
 *
 * It is a knockback, so the unit cannot walk or act until it lands, but not an interrupt: what it is casting goes on, a
 * raised shield stays up, and it spends no crowd control armour. A walk it was on is taken up again from where it lands.
 */
export function throwOutOfLane(
    engine: ThrowEngine,
    unit: Unit,
    lane: ThrowLane,
    seconds: number,
    source: KnockbackSource,
    { throughJuggernaut = false }: ThrowOptions = {},
): boolean {
    if (resistsNudge(unit)) return false;
    if (!throughJuggernaut && unit.isInJuggernautWindow(engine.gameTime)) return false;
    const way = wayOutOfLane(engine.terrainManager, unit, lane);
    return (
        way !== null &&
        unit.applyKnockback(
            { knockbackVector: way, knockbackAirTime: seconds, knockbackSlideTime: 0, knockbackSource: { ...source } },
            engine.eventBus,
        )
    );
}

/**
 * The step that takes `body` out of `lane`: to the side it stands on, or to the other when that one is walled, along
 * open floor only. Null when there is no room on either side (a corridor no wider than the lane). Ask before such an
 * attack is cast, so that whoever it is aimed at can get out of it.
 */
export function wayOutOfLane(terrain: Floor | null | undefined, body: Body, lane: ThrowLane): { x: number; y: number } | null {
    const length = Math.hypot(lane.x1 - lane.x0, lane.y1 - lane.y0);
    if (length < 1e-6) return null;
    const across = { x: -(lane.y1 - lane.y0) / length, y: (lane.x1 - lane.x0) / length };
    // How far to that side of the lane's middle it stands (negative: on the other).
    const off = (body.x - lane.x0) * across.x + (body.y - lane.y0) * across.y;
    const near = off < 0 ? -1 : 1;
    for (const side of [near, -near]) {
        const go = side * (lane.widthPx / 2 + body.radius + CLEARANCE_PX) - off;
        const way = { x: across.x * go, y: across.y * go };
        if (isOpenFloor(terrain, body, way)) return way;
    }
    return null;
}

/** Can a unit walk on every spot between `from` and `from` + `way`, the last one included? */
function isOpenFloor(terrain: Floor | null | undefined, from: { x: number; y: number }, way: { x: number; y: number }): boolean {
    if (!terrain?.isPassable) return true;
    const steps = Math.max(1, Math.ceil(Math.hypot(way.x, way.y) / PROBE_PX));
    for (let i = 1; i <= steps; i++) {
        if (!terrain.isPassable(from.x + (way.x * i) / steps, from.y + (way.y * i) / steps)) return false;
    }
    return true;
}
