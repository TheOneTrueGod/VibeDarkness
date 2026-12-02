import type { TerrainManager } from '../terrain/TerrainManager';
import type { TerrainGrid } from '../terrain/TerrainGrid';

/**
 * BFS from a grid cell to find the nearest cell whose center is passable.
 * Uses effective terrain (floor overrides + bedrock) via TerrainManager.
 * Returns grid coords of the nearest passable cell, or null if none found.
 */
export function findNearestPassableCell(
    tm: TerrainManager,
    col: number,
    row: number,
): { col: number; row: number } | null {
    const { width: W, height: H, cellSize } = tm.getGridSize();
    const clampedCol = Math.max(0, Math.min(W - 1, col));
    const clampedRow = Math.max(0, Math.min(H - 1, row));

    const visited = new Set<number>();
    const queue: { col: number; row: number }[] = [{ col: clampedCol, row: clampedRow }];
    visited.add(clampedRow * W + clampedCol);

    while (queue.length > 0) {
        const current = queue.shift()!;
        const cx = current.col * cellSize + cellSize / 2;
        const cy = current.row * cellSize + cellSize / 2;
        if (tm.isPassable(cx, cy)) {
            return current;
        }
        for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
            const nc = current.col + dc;
            const nr = current.row + dr;
            const key = nr * W + nc;
            if (!visited.has(key) && nc >= 0 && nc < W && nr >= 0 && nr < H) {
                visited.add(key);
                queue.push({ col: nc, row: nr });
            }
        }
    }
    return null;
}

type PassableFn = (x: number, y: number) => boolean;

interface ForceMoveOptions {
    terrainManager?: TerrainManager | null;
    grid?: TerrainGrid | null;
    /** Step size in pixels when probing along the movement path. */
    step?: number;
    /**
     * True when the unit is moved against its will (knockback, lift): it may then be carried
     * onto `forcedMovementPassable` terrain such as Water. Self-movement (dash, lunge) leaves
     * this off and stops at anything it cannot walk on.
     */
    forced?: boolean;
    /**
     * Custom passability probe. When set it replaces the terrain lookups above, so a caller can
     * widen or narrow what counts as passable (for example a dash that bores through breakable rock).
     */
    passable?: PassableFn | null;
    /**
     * Travel `maxDistance` along the aim even when the aim point is closer. A zero-length aim still
     * moves nothing. Terrain can still stop the move short.
     */
    travelFullDistance?: boolean;
}

/** Passability probe for a forced/self move, or null when there is no terrain information. */
export function forcedMovePassableFn(options: ForceMoveOptions): PassableFn | null {
    const { terrainManager: tm, grid, forced } = options;
    if (options.passable) return options.passable;
    if (tm) return forced ? (x, y) => tm.isForcedMovementPassable(x, y) : (x, y) => tm.isPassable(x, y);
    if (grid) return forced ? (x, y) => grid.isForcedMovementPassable(x, y) : (x, y) => grid.isPassable(x, y);
    return null;
}

export interface ForcedDisplacement {
    /** X-axis delta to apply (world units). */
    dx: number;
    /** Y-axis delta to apply (world units). */
    dy: number;
    /** Total distance moved along the path. */
    distance: number;
}

/** Tolerance for caller vs internal distance mismatch (knockback tick float drift). */
export const FORCED_DISPLACEMENT_EPSILON = 1e-6;

/**
 * Compute how far a unit can be forcibly moved toward a target position without entering
 * an unpassable tile. Uses either TerrainManager or TerrainGrid for passability checks.
 *
 * The caller is responsible for actually applying the returned displacement to the unit.
 */
export function computeForcedDisplacement(
    startX: number,
    startY: number,
    towardX: number,
    towardY: number,
    maxDistance: number,
    options: ForceMoveOptions = {},
): ForcedDisplacement {
    const dxTotal = towardX - startX;
    const dyTotal = towardY - startY;
    const distToTarget = Math.sqrt(dxTotal * dxTotal + dyTotal * dyTotal);

    if (distToTarget === 0 || maxDistance <= 0) {
        return { dx: 0, dy: 0, distance: 0 };
    }

    const desired = options.travelFullDistance ? maxDistance : Math.min(maxDistance, distToTarget);
    const ux = dxTotal / distToTarget;
    const uy = dyTotal / distToTarget;

    const passable = forcedMovePassableFn(options);

    // If we have no passability information, just move the full desired distance.
    if (!passable) {
        const dx = ux * desired;
        const dy = uy * desired;
        return { dx, dy, distance: desired };
    }

    const step = Math.max(1, Math.min(options.step ?? 4, desired));

    let safeDistance = 0;

    let wallHit = false;
    if (desired < step) {
        // A full-distance move ends on the ray, not on a closer aim point.
        const probeX = options.travelFullDistance ? startX + ux * desired : towardX;
        const probeY = options.travelFullDistance ? startY + uy * desired : towardY;
        if (passable(probeX, probeY)) {
            safeDistance = desired;
        } else {
            wallHit = true;
            let lo = 0;
            let hi = desired;
            for (let i = 0; i < 10; i++) {
                const mid = (lo + hi) / 2;
                if (passable(startX + ux * mid, startY + uy * mid)) lo = mid;
                else hi = mid;
            }
            safeDistance = lo;
        }
    } else {
        for (let d = step; d <= desired; d += step) {
            const x = startX + ux * d;
            const y = startY + uy * d;
            if (!passable(x, y)) { wallHit = true; break; }
            safeDistance = d;
        }
        // The last partial step (desired is rarely a multiple of `step`): take it when its end is
        // clear, else treat it as a wall hit so the search below finds the edge inside it.
        if (!wallHit && safeDistance < desired) {
            if (passable(startX + ux * desired, startY + uy * desired)) safeDistance = desired;
            else wallHit = true;
        }
    }

    if (wallHit && desired >= step) {
        const upper = Math.min(desired, safeDistance + step);
        if (upper > safeDistance) {
            let lo = safeDistance;
            let hi = upper;
            for (let i = 0; i < 10; i++) {
                const mid = (lo + hi) / 2;
                if (passable(startX + ux * mid, startY + uy * mid)) lo = mid;
                else hi = mid;
            }
            safeDistance = lo;
        }
    } else if (
        passable(towardX, towardY)
        && maxDistance - safeDistance <= FORCED_DISPLACEMENT_EPSILON
        && safeDistance >= desired - FORCED_DISPLACEMENT_EPSILON
    ) {
        safeDistance = maxDistance;
    }

    if (safeDistance <= 0) {
        return { dx: 0, dy: 0, distance: 0 };
    }

    const dx = ux * safeDistance;
    const dy = uy * safeDistance;
    return { dx, dy, distance: safeDistance };
}

