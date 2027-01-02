/**
 * DayLight eats tile darkness: a darkened tile that DayLight reaches is clear again after one round of it, however
 * dark it was. Same clock as the DayLight damage pulse and bleed (DoT milestones), so both battle modes agree.
 *
 * "Reaches" is measured at the tile's edge, before its own darkness: a tile can be too dark for any DayLight to show on
 * it and still be worn down. A tile behind other dark tiles waits until enough gets past them, so a deep patch is eaten
 * from the lit side inwards.
 */

import { DOT_TICKS_PER_ROUND } from '../dotTick';
import type { GameEngine } from '../GameEngine';
import { roundedEuclideanDistance, type LightSource } from '../LightGrid';

/** Rounds of DayLight that take a tile from its darkest back to clear. */
export const DAYLIGHT_CLEARS_DARKNESS_ROUNDS = 1;

type LitEngine = Pick<GameEngine, 'state' | 'lightLevelEnabled' | 'getAllLightSources' | 'getLightOcclusion' | 'removeTileDarkness'>;

/** Whether any of these DayLight sources gets as far as this tile, whatever the tile's own darkness then does to it. */
function reaches(engine: LitEngine, sources: readonly LightSource[], col: number, row: number): boolean {
    const occlusion = engine.getLightOcclusion();
    const own = engine.state.tileDarkness.dimmingAt(col, row);
    return sources.some((source) => {
        // Beyond its radius a source gives FireLight, unless it keeps its own type to the edge.
        const range = source.radius + source.emission;
        const d = roundedEuclideanDistance(col, row, source.col, source.row);
        const arriving = source.emission - Math.max(0, d - source.radius);
        if (d > (source.typedFalloff ? range : source.radius) || arriving <= 0) return false;
        if (!occlusion) return true;
        const at = row * occlusion.width + col;
        if (!occlusion.getMask(source.col, source.row, range)[at]) return false;
        const lost = occlusion.getAttenuation(source.col, source.row, range)?.[at] ?? 0;
        // The source's own tile is never part of its line, so it has no darkness of its own to add back.
        return arriving - Math.max(0, lost - own) > 0;
    });
}

/** Once per DoT milestone: wear down every darkened tile that DayLight reaches. */
export function tickDayLightOnDarkness(engine: LitEngine): void {
    const field = engine.state.tileDarkness;
    if (!engine.lightLevelEnabled || field.isEmpty()) return;
    const sources = engine.getAllLightSources().filter((s) => s.lightType === 'DayLight' && s.emission > 0);
    if (sources.length === 0) return;
    const share = 1 / (DOT_TICKS_PER_ROUND * DAYLIGHT_CLEARS_DARKNESS_ROUNDS);
    // Look at them all before changing any, so the order of the tiles makes no difference.
    const reached = field.entries().filter(({ col, row }) => !engine.state.pitchDark?.isDark(col, row) && reaches(engine, sources, col, row));
    for (const { col, row, amount, full = amount } of reached) engine.removeTileDarkness(col, row, full * share);
}
