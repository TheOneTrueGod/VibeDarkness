/** Where something thrown over somebody's head comes down: on their far side, a few tiles behind them. */

import type { TerrainManager } from '../terrain/TerrainManager';
import { hasRoom, isClear } from './standBeside';
import type { Point } from './strikeShapes';

export interface BeyondSpec {
    /** No nearer to the target than this, and no farther. */
    nearPx: number;
    farPx: number;
    /** Open floor there for a body this big. */
    roomPx: number;
    /** At least this far from every spot in `others`. */
    apartPx: number;
}

/** How far a side is tried away from the wanted one, nearest first (radians). */
const TURNS = [0, 0.2, -0.2, 0.4, -0.4, 0.7, -0.7, 1, -1, 1.4, -1.4, 1.8, -1.8, 2.3, -2.3, Math.PI];
/** Steps between the nearest and the farthest distance. */
const DISTANCES = 7;

/**
 * A spot behind `target` as `from` sees it, turned by `turn` (radians) and `distancePx` away, or as near to that as there
 * is open floor the target can be seen from. First another distance is tried, then another side. Without a spot apart
 * from `others` the nearest good one will do, and with none at all it is the wanted one.
 */
export function spotBeyond(
    terrain: Pick<TerrainManager, 'isPassable'> | null | undefined,
    from: Point,
    target: Point,
    want: { turn: number; distancePx: number },
    { nearPx, farPx, roomPx, apartPx }: BeyondSpec,
    others: readonly Point[] = [],
): Point {
    const side = Math.atan2(target.y - from.y, target.x - from.x) + want.turn;
    const at = (turn: number, distancePx: number): Point => ({
        x: target.x + Math.cos(side + turn) * distancePx,
        y: target.y + Math.sin(side + turn) * distancePx,
    });
    const distances = Array.from({ length: DISTANCES }, (_, i) => nearPx + ((farPx - nearPx) * i) / (DISTANCES - 1));
    distances.sort((a, b) => Math.abs(a - want.distancePx) - Math.abs(b - want.distancePx));
    const isApart = (spot: Point): boolean => others.every((o) => Math.hypot(o.x - spot.x, o.y - spot.y) >= apartPx);

    let close: Point | null = null;
    for (const turn of TURNS) {
        for (const distancePx of [want.distancePx, ...distances]) {
            const spot = at(turn, distancePx);
            if (terrain && !(hasRoom(terrain, spot, roomPx) && isClear(terrain, spot, target))) continue;
            if (isApart(spot)) return spot;
            close ??= spot;
        }
    }
    return close ?? at(0, want.distancePx);
}
