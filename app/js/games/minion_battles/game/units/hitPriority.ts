/**
 * Who a hit or a lock-on may pick, and in what order.
 *
 * - **Intangible** units (`Unit.isUntargetable()`: `UnitTag.Intangible`, `UnitDefEntry.intangible`, or for a
 *   moment while spawning or drowning) are never candidates: not aimed at, not hit, not moved.
 * - **Invincible** units (`Unit.isInvincible()`) are candidates and count as hit, but take no damage, so they
 *   come after every unit that can be hurt, whatever the ability's own order is (nearest, most marked, ...).
 *
 * Any code that ranks units and keeps only some of them ranks through this file.
 */
import type { Unit } from './Unit';

type Hittable = Pick<Unit, 'isInvincible'>;

/** Comparator: units that can be hurt before Invincible ones; 0 when they are alike. */
export function compareHitPriority(a: Hittable, b: Hittable): number {
    return Number(a.isInvincible()) - Number(b.isInvincible());
}

/** `compare`, with Invincible units moved behind everyone else. For `sort` calls that pick targets. */
export function byHitPriority<T extends Hittable>(compare: (a: T, b: T) => number): (a: T, b: T) => number {
    return (a, b) => compareHitPriority(a, b) || compare(a, b);
}

/**
 * For "nearest unit" loops: whether `unit` at `dist` replaces the current `best` at `bestDist`. Ties keep the
 * earlier unit. The caller applies any range limit first.
 */
export function isBetterHitPick(
    unit: Hittable,
    dist: number,
    best: Hittable | null | undefined,
    bestDist: number,
): boolean {
    if (!best) return true;
    const priority = compareHitPriority(unit, best);
    return priority !== 0 ? priority < 0 : dist < bestDist;
}

/** The same units with Invincible ones last; the order is otherwise kept. */
export function invincibleLast<T extends Hittable>(units: readonly T[]): T[] {
    return [...units].sort(compareHitPriority);
}
