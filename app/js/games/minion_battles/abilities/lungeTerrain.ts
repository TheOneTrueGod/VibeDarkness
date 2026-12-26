/**
 * Terrain clamp for self-propelled lunges (windup lunge, step lunge, and their previews).
 *
 * A lunge is the caster's own movement, so it stops at anything the caster cannot walk on
 * (rock, walls) instead of carrying them into it. One helper keeps the committed travel, the
 * live windup advance and the targeting indicator in agreement.
 */

import { computeForcedDisplacement } from '../game/forceMove';
import type { TerrainManager } from '../terrain/TerrainManager';

/** The slice of the engine a lunge needs to read terrain. */
export interface LungeTerrainEngine {
    terrainManager?: TerrainManager | null;
}

/**
 * Shorten a lunge of `distance` px from (`x`,`y`) along the unit vector (`dirX`,`dirY`) so the
 * caster stops before impassable terrain. A caster of `radius` is stopped by its leading edge, not
 * only its centre. Returns `distance` unchanged when there is no terrain information.
 */
export function clampLungeToTerrain(
    caster: { x: number; y: number; radius?: number },
    engine: unknown,
    dirX: number,
    dirY: number,
    distance: number,
): number {
    if (distance <= 0) return 0;
    const tm = (engine as LungeTerrainEngine | null | undefined)?.terrainManager;
    if (!tm) return distance;
    const radius = caster.radius ?? 0;
    const { distance: safe } = computeForcedDisplacement(
        caster.x,
        caster.y,
        caster.x + dirX * distance,
        caster.y + dirY * distance,
        distance,
        {
            // Every pixel: a wall's corner is easily thinner than the usual step.
            step: 1,
            passable: (x, y) => tm.isPassable(x, y) && (radius <= 0 || tm.isPassable(x + dirX * radius, y + dirY * radius)),
        },
    );
    return safe;
}

/**
 * Put a lunging caster on a point of its path. It stays where it is for a point inside a wall: the clamp looks at every
 * pixel, and the very tip of a corner can lie between two of them.
 */
export function moveLungerTo(caster: { x: number; y: number }, engine: unknown, x: number, y: number): void {
    const tm = (engine as LungeTerrainEngine | null | undefined)?.terrainManager;
    if (tm && !tm.isPassable(x, y)) return;
    caster.x = x;
    caster.y = y;
}
