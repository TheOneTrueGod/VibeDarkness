import type { Unit } from './Unit';
import { isGridBound, isImmuneToForcedMovement } from './unitTag';
import { resistsNudge } from '../../crowdControl/ccArmourState';
import type { TerrainGrid } from '../../terrain/TerrainGrid';
import type { TerrainManager } from '../../terrain/TerrainManager';
import { computeForcedDisplacement } from '../forceMove';

/**
 * Clamp a nudge vector so its displacement respects terrain passability.
 * Returns a (possibly shorter) vector; zero when movement is blocked.
 */
export function clampNudgeVectorToTerrain(
    unit: Unit,
    vector: { x: number; y: number },
    terrainManager: TerrainManager | null | undefined,
    grid: TerrainGrid | null | undefined,
): { x: number; y: number } {
    const mag = Math.hypot(vector.x, vector.y);
    if (mag <= 0) return { x: 0, y: 0 };
    if (!terrainManager && !grid) return vector;

    const towardX = unit.x + vector.x;
    const towardY = unit.y + vector.y;
    const { distance } = computeForcedDisplacement(
        unit.x,
        unit.y,
        towardX,
        towardY,
        mag,
        terrainManager ? { terrainManager } : { grid: grid! },
    );
    if (distance <= 0) return { x: 0, y: 0 };
    const scale = distance / mag;
    return { x: vector.x * scale, y: vector.y * scale };
}

/**
 * Apply a non-interrupting nudge to a unit. Does not clear movement path or active abilities;
 * no tier gate and no armour spent. Units immune to forced movement, grid-bound units, units inside a juggernaut window at
 * `gameTime`, and bosses whose CC armour is up (or CcImmune; `resistsNudge`) are not nudged; an Exposed boss is.
 * Returns true if the nudge was applied.
 */
export function applyNudgeToUnit(
    unit: Unit,
    vector: { x: number; y: number },
    durationSeconds: number,
    gameTime: number,
): boolean {
    if (isImmuneToForcedMovement(unit) || isGridBound(unit) || unit.isInJuggernautWindow(gameTime) || resistsNudge(unit)) {
        return false;
    }
    unit.nudge = {
        nudgeVector: { ...vector },
        nudgeDuration: durationSeconds,
        nudgeElapsed: 0,
    };
    unit.pushedSinceAiPhase = true;
    return true;
}

/**
 * Nudge `unit` `distance` px straight away from `origin` over `durationSeconds`, clamped to terrain
 * (e.g. the edge of a blast). A unit standing on `origin` is nudged away from `fallbackFrom` instead.
 * Non-interrupting, like {@link applyNudgeToUnit}. Returns true if the nudge was applied.
 */
export function nudgeUnitAwayFrom(
    unit: Unit,
    origin: { x: number; y: number },
    distance: number,
    durationSeconds: number,
    engine: { gameTime: number; terrainManager?: TerrainManager | null },
    fallbackFrom?: { x: number; y: number },
): boolean {
    let dx = unit.x - origin.x;
    let dy = unit.y - origin.y;
    if (Math.hypot(dx, dy) < 1e-6 && fallbackFrom) {
        dx = unit.x - fallbackFrom.x;
        dy = unit.y - fallbackFrom.y;
    }
    const len = Math.hypot(dx, dy);
    if (len < 1e-6 || distance <= 0) return false;
    const clamped = clampNudgeVectorToTerrain(
        unit,
        { x: (dx / len) * distance, y: (dy / len) * distance },
        engine.terrainManager,
        engine.terrainManager?.grid ?? null,
    );
    if (Math.hypot(clamped.x, clamped.y) < 0.01) return false;
    return applyNudgeToUnit(unit, clamped, durationSeconds, engine.gameTime);
}

/**
 * Advance nudge state: apply linear displacement over nudgeDuration with terrain clamping.
 * Does not block normal movement path following (caller should not return early after this).
 */
export function updateUnitNudge(
    unit: Unit,
    dt: number,
    grid: TerrainGrid | null,
    terrainManager?: TerrainManager | null,
): void {
    const n = unit.nudge!;
    const prevElapsed = n.nudgeElapsed;
    n.nudgeElapsed = Math.min(n.nudgeElapsed + dt, n.nudgeDuration);

    const displacementAt = (t: number): { x: number; y: number } => {
        if (t <= 0 || n.nudgeDuration <= 0) return { x: 0, y: 0 };
        const f = Math.min(t / n.nudgeDuration, 1);
        return { x: n.nudgeVector.x * f, y: n.nudgeVector.y * f };
    };

    const prevD = displacementAt(prevElapsed);
    const newD = displacementAt(n.nudgeElapsed);
    const pushX = newD.x - prevD.x;
    const pushY = newD.y - prevD.y;

    const newX = unit.x + pushX;
    const newY = unit.y + pushY;

    const segmentLength = Math.sqrt(pushX * pushX + pushY * pushY);
    if (segmentLength > 0 && (terrainManager || grid)) {
        const { distance } = computeForcedDisplacement(
            unit.x,
            unit.y,
            newX,
            newY,
            segmentLength,
            terrainManager ? { terrainManager } : { grid: grid! },
        );
        if (distance <= 0) {
            unit.nudge = null;
            return;
        }

        const scale = distance / segmentLength;
        unit.x += pushX * scale;
        unit.y += pushY * scale;
    } else if (segmentLength > 0) {
        unit.x += pushX;
        unit.y += pushY;
    }

    if (n.nudgeElapsed >= n.nudgeDuration) {
        unit.nudge = null;
    }
}
