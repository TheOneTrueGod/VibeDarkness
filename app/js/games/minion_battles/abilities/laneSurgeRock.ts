/** Stone in the way of a lane surge with `breaksRock`: worn down for as long as the surge lies against it, and gone by then. */

import type { AbilityEngineContext } from './AbilityEngineContext';
import { laneSurgeStay, type LaneSurgeNumbers, type SurgeLane } from './CastBehaviours/laneSurgeLive';
import { wallSpots } from './laneCover';
import { worldToTile } from './tileAreaHelpers';

const TIME_EPSILON = 1e-6;

/**
 * Wear the stone that stops these lanes down by what falls between two ages of the surge (seconds since it started).
 * Full stone breaks as the tail lets go of it; stone that was cracked already, or that several surges lie against,
 * sooner. The lane still ends where it was: what it was shown to spare stays spared. Brick and the like never wear down.
 */
export function wearRockInLanes(
    { terrainManager }: Pick<AbilityEngineContext, 'terrainManager'>,
    casterId: string,
    surge: LaneSurgeNumbers & { lanes: readonly SurgeLane[] },
    fromAge: number,
    toAge: number,
): void {
    if (!surge.breaksRock || !terrainManager || toAge <= fromAge) return;
    /** A tile that stops several strips or lanes is worn once. */
    const worn = new Set<string>();
    for (const lane of surge.lanes) {
        for (const { x, y, share } of wallSpots(lane, surge.widthPx)) {
            const { col, row } = worldToTile(x, y);
            const key = `${col},${row}`;
            if (worn.has(key)) continue;
            worn.add(key);
            const { from, to } = laneSurgeStay(surge, share);
            const stayed = (age: number): number => {
                const since = age - (lane.delaySec ?? 0);
                if (since <= from) return 0;
                return since >= to - TIME_EPSILON ? 1 : (since - from) / (to - from);
            };
            const [before, now] = [stayed(fromAge), stayed(toAge)];
            if (now <= before) continue;
            const maxHealth = terrainManager.getRockMaxHealth(col, row);
            // All of it at the end, so no rounding leaves a last crumb standing.
            if (maxHealth > 0) terrainManager.damageRock(col, row, now === 1 ? maxHealth : maxHealth * (now - before), casterId);
        }
    }
}
