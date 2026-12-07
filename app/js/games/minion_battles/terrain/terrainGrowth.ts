/**
 * Terrain growth as content data: a `TerrainGrowSpec` on any def that has a place and a moment (a burrow eruption, a
 * fused body's burst, a ground trail's tiles) makes the ground around it grow along the `growsInto` chain
 * (`TerrainType.ts`). The rules and the event live on `TerrainManager.growTerrainInRadius`; this file only turns a
 * spec plus its caller's area into that call, so every caller grows the same way.
 */

import type { GrowTerrainOptions, TerrainGrownTransition, TerrainManager } from './TerrainManager';

/** Grow the ground around an event. Every field is optional: `{}` grows the caller's own area by one tier. */
export interface TerrainGrowSpec {
    /** Reach in world px. Omit to use the caller's own area (the blast radius, the laid tile). */
    radiusPx?: number;
    /** Reach as a multiple of the caller's own area instead (0.5 = the inner half of a blast). Ignored with `radiusPx`. */
    radiusScale?: number;
    /** Tiers each chosen tile grows. Default 1. */
    steps?: number;
    /** Fraction (0-1) of the tiles in reach that grow, so growth spreads in patches. Default 1. */
    chance?: number;
}

/** Who grew it and what varies the `chance` pick between bursts (pass the game tick). */
export interface TerrainGrowContext {
    sourceUnitId?: string | null;
    seed?: number;
}

/** The reach a spec resolves to, given the caller's own area. */
export function terrainGrowRadiusPx(spec: TerrainGrowSpec, ownRadiusPx: number): number {
    return spec.radiusPx ?? ownRadiusPx * (spec.radiusScale ?? 1);
}

/**
 * Apply `spec` at (x, y), where the caller's own area is `ownRadiusPx`. No-op (null) without a terrain manager or
 * spec. Salts the seed with the point, so two bursts on one tick still pick different tiles.
 */
export function applyTerrainGrow(
    tm: TerrainManager | null | undefined,
    spec: TerrainGrowSpec | undefined,
    x: number,
    y: number,
    ownRadiusPx: number,
    context: TerrainGrowContext = {},
): TerrainGrownTransition | null {
    if (!tm || !spec) return null;
    const options: GrowTerrainOptions = {
        steps: spec.steps ?? 1,
        chance: spec.chance ?? 1,
        seed: ((context.seed ?? 0) * 31 + Math.round(x) * 7 + Math.round(y)) | 0,
        sourceUnitId: context.sourceUnitId ?? null,
    };
    return tm.growTerrainInRadius(x, y, terrainGrowRadiusPx(spec, ownRadiusPx), options);
}
