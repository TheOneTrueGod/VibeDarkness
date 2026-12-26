/** Where a straight line from a gaoler ends: at the bars of a closing area, or at the first solid tile. */

import type { Point } from '../../abilities/strikeShapes';
import { rayThroughRect } from '../../abilities/strikeShapes';
import { cellsAlongSegment } from '../../abilities/tileAreaHelpers';
import { getClosingArea } from '../../game/arenas/closingAreaView';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { TerrainManager } from '../../terrain/TerrainManager';
import { TERRAIN_PROPERTIES } from '../../terrain/TerrainType';
import { SCRIPT_REACH_PX } from './aim';

/** How far a line to the bars reaches where there are none to stop it. */
export const OPEN_GROUND_REACH_PX = 640;

/** The unit vector from `from` to `to`; due east when they are the same spot. */
function direction(from: Point, to: Point): { dx: number; dy: number } {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    return length > 1e-6 ? { dx: (to.x - from.x) / length, dy: (to.y - from.y) / length } : { dx: 1, dy: 0 };
}

/** Where a straight line from `from` through `to` leaves the live closing area. Without one, a long way along it. */
export function closingAreaEdge(engine: unknown, from: Point, to: Point): Point {
    const { dx, dy } = direction(from, to);
    const rect = getClosingArea(engine)?.rect;
    const reach = rect
        ? Math.max(0, Math.min(distanceOut(from.x, dx, rect.x, rect.x + rect.w), distanceOut(from.y, dy, rect.y, rect.y + rect.h)))
        : OPEN_GROUND_REACH_PX;
    return { x: from.x + dx * reach, y: from.y + dy * reach };
}

/** How far to go in steps of `step` until `at` has left [min, max]. */
function distanceOut(at: number, step: number, min: number, max: number): number {
    if (Math.abs(step) < 1e-9) return Infinity;
    return ((step > 0 ? max : min) - at) / step;
}

/**
 * Where a straight line from `from` through `to` meets the first solid tile (terrain that stops projectiles, or the
 * edge of the map), however far that is. What only bars the way, such as the sealed floor of a shut gate, does not stop
 * it. The tile `from` stands on does not count.
 */
export function firstSolidPoint(terrain: Pick<TerrainManager, 'getEffectiveTerrainType'> | null | undefined, from: Point, to: Point): Point {
    const { dx, dy } = direction(from, to);
    const along = (reach: number): Point => ({ x: from.x + dx * reach, y: from.y + dy * reach });
    if (!terrain) return along(OPEN_GROUND_REACH_PX);
    const [, ...ahead] = cellsAlongSegment(from, along(SCRIPT_REACH_PX));
    for (const { col, row } of ahead) {
        if (!TERRAIN_PROPERTIES[terrain.getEffectiveTerrainType(col, row)]?.blocksProjectiles) continue;
        const tile = { x: col * CELL_SIZE, y: row * CELL_SIZE, w: CELL_SIZE, h: CELL_SIZE };
        // Null when the line only brushes a corner of the tile: then it goes on.
        const hit = rayThroughRect(tile, from, dx, dy);
        if (hit) return along(hit.enter);
    }
    return along(SCRIPT_REACH_PX);
}
