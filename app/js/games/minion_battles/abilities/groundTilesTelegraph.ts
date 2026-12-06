/**
 * The `groundTiles` ability telegraph (`GroundTilesTelegraph` in `Ability.ts`): a Rootbreak tell
 * (`drawRootbreakTile`) on every ground tile a cast is about to act on, each ending exactly when its tile's moment
 * comes. Drawn by `PreviewRenderer` for any ability that declares it; display only.
 *
 * Where the tiles and times come from: the cast's own behaviours. Any behaviour with `getTileSchedule` (the
 * `GroundTrail` layer) reports its planned tiles with the cast-elapsed second each is laid, from the same rule that
 * lays them. `collectPlannedTiles` gathers them; `drawGroundTilesTelegraph` paints the ones whose tell is running.
 */

import type { GroundTilesTelegraph, IAbilityPreviewGraphics } from './Ability';
import { getEffectiveCastBehaviours, type AbilityTimingInterval } from './abilityTimings';
import { resolveBehaviourTimingRef, type PlannedTile } from './castBehaviourTypes';
import { drawRootbreakTile, rootbreakSeed, ROOTBREAK_LEAD_SEC } from './rootbreakTelegraph';
import { CELL_SIZE } from '../terrain/TerrainGrid';

/**
 * Every planned tile of a cast, from each behaviour entry that can report them. `behaviourPayloads` is the cast's
 * `castBehaviourPayloads` (keyed `${interval.id}_${index}`).
 */
export function collectPlannedTiles(
    intervals: readonly AbilityTimingInterval[],
    castPayload: unknown,
    behaviourPayloads: Readonly<Record<string, unknown>> | undefined,
): PlannedTile[] {
    const out: PlannedTile[] = [];
    for (const interval of intervals) {
        const entries = getEffectiveCastBehaviours(interval);
        if (!entries) continue;
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i]!;
            if (!entry.behaviour.getTileSchedule) continue;
            const windowStart = resolveBehaviourTimingRef(entry.timingStart, interval.start, interval.end);
            const windowEnd = entry.timingEnd !== undefined
                ? resolveBehaviourTimingRef(entry.timingEnd, interval.start, interval.end)
                : windowStart;
            const planned = entry.behaviour.getTileSchedule({
                castPayload,
                behaviourPayload: behaviourPayloads?.[`${interval.id}_${i}`],
                windowStart,
                windowEnd,
            });
            if (planned) out.push(...planned);
        }
    }
    return out;
}

/**
 * Seconds into its tell a tile is at `elapsed`, as 0-1 progress, or null when its tell is not running (it has not
 * begun, or the tile's moment has come).
 */
export function groundTileTellProgress(layAt: number, elapsed: number, leadSec: number): number | null {
    if (!(leadSec > 0)) return null;
    const start = layAt - leadSec;
    if (elapsed < start || elapsed >= layAt) return null;
    return (elapsed - start) / leadSec;
}

/** Paint the running tells of `tiles` at cast-elapsed `elapsed`; `timeSec` is any running clock for the motion. */
export function drawGroundTilesTelegraph(
    gr: IAbilityPreviewGraphics,
    telegraph: GroundTilesTelegraph,
    tiles: readonly PlannedTile[],
    elapsed: number,
    timeSec: number,
): void {
    const lead = telegraph.leadSec ?? ROOTBREAK_LEAD_SEC;
    for (const { tile, layAt } of tiles) {
        const progress = groundTileTellProgress(layAt, elapsed, lead);
        if (progress === null) continue;
        drawRootbreakTile(
            gr,
            (tile.col + 0.5) * CELL_SIZE,
            (tile.row + 0.5) * CELL_SIZE,
            CELL_SIZE,
            progress,
            timeSec,
            rootbreakSeed(tile.col, tile.row),
            telegraph.style,
        );
    }
}
