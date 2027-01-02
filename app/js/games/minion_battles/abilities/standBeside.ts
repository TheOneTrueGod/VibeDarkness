/** Where to stand to strike at somebody from a given distance, for attacks that dash up to their target first. */

import type { TerrainManager } from '../terrain/TerrainManager';
import type { Point } from './strikeShapes';

/** Sides that are tried, nearest to where he comes from first (radians). */
const TURNS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1, 2.6, -2.6, Math.PI];
/** How closely the way from there to the target is checked for walls. */
const PROBE_PX = 8;

/**
 * A spot `distancePx` from `target`, on the side `body` is on, or as near to that side as there is open floor for the
 * whole body and no wall between there and the target. With room nowhere it is the side `body` is on all the same.
 */
export function spotBeside(
    terrain: Pick<TerrainManager, 'isPassable'> | null | undefined,
    body: Point & { radius: number },
    target: Point,
    distancePx: number,
): Point {
    const side = Math.atan2(body.y - target.y, body.x - target.x);
    const at = (turn: number): Point => ({
        x: target.x + Math.cos(side + turn) * distancePx,
        y: target.y + Math.sin(side + turn) * distancePx,
    });
    const turn = terrain ? TURNS.find((t) => hasRoom(terrain, at(t), body.radius) && isClear(terrain, at(t), target)) : 0;
    return at(turn ?? 0);
}

/** Open floor for a whole body of that radius. */
export function hasRoom(terrain: Pick<TerrainManager, 'isPassable'>, { x, y }: Point, radius: number): boolean {
    if (!terrain.isPassable(x, y)) return false;
    for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        if (!terrain.isPassable(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius)) return false;
    }
    return true;
}

/** No wall between the two. */
export function isClear(terrain: Pick<TerrainManager, 'isPassable'>, from: Point, to: Point): boolean {
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / PROBE_PX);
    for (let i = 1; i < steps; i++) {
        if (!terrain.isPassable(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)) return false;
    }
    return true;
}
