/**
 * Light occlusion: which tiles a light source can reach past walls.
 *
 * A source at (col, row) reaches a tile when the tile is within `range` (rounded Euclidean, the same
 * rings `computeLightChannelGrid` uses) and the tile line between them is clear of blocking tiles
 * (`isTileLineClear`, endpoints ignored). So a blocking tile is itself reachable — wall faces get
 * lit — while the tiles behind it are not. A source sitting on a blocking tile still lights outward.
 *
 * Masks are a pure function of the blocking predicate, so occluded light is deterministic in preview
 * and committed runs. The cache is owned per engine (`LightingSystem`), never module-level, so
 * concurrent simulations stay independent. Call `invalidate()` whenever blocking terrain changes
 * (the owner does this when `TerrainManager.navEpoch` moves).
 */

import { forEachTileOnLine, isTileLineClear, type TileBlocksFn } from '../../terrain/tileLine';
import { roundedEuclideanDistance } from '../LightGrid';
import { PERF_LIGHT_OCCLUSION, tickPerformanceTracker } from '../performance/tickPerformanceTracker';

/**
 * Masks are keyed by source tile and range, so a source that keeps moving (a carried lantern)
 * would grow the cache without bound. Past this many masks the cache is dropped and rebuilt lazily.
 */
const MAX_CACHED_MASKS = 512;

/** Read-only view of the tile darkness field (`TileDarknessField`), supplied by the lighting owner. */
export interface TileDarknessReader {
    darknessAt(col: number, row: number): number;
    /** Changes whenever any tile's darkness changes. */
    darknessEpoch(): number;
    hasDarkness(): boolean;
}

export class LightOcclusionCache {
    private masks = new Map<string, Uint8Array>();
    private attenuations = new Map<string, Float32Array>();
    private attenuationEpoch = -1;

    constructor(
        readonly width: number,
        readonly height: number,
        private readonly blocksLight: TileBlocksFn,
        private readonly darkness?: TileDarknessReader,
    ) {}

    /** Darkness on one tile (0 when there is no darkness reader). */
    darknessAt(col: number, row: number): number {
        return this.darkness?.darknessAt(col, row) ?? 0;
    }

    /**
     * Row-major `width * height` light lost on the way from a source at (col, row) to each tile: the
     * sum of tile darkness on the tile line, source tile excluded, destination tile included. Only
     * tiles inside the source's range are filled. Null when there is no darkness anywhere (fast
     * path). Shared array; do not mutate. Dropped whenever the darkness epoch moves (masks stay valid).
     */
    getAttenuation(col: number, row: number, range: number): Float32Array | null {
        const darkness = this.darkness;
        if (!darkness || !darkness.hasDarkness()) return null;
        const epoch = darkness.darknessEpoch();
        if (epoch !== this.attenuationEpoch) {
            this.attenuations.clear();
            this.attenuationEpoch = epoch;
        }
        const c0 = Math.round(col);
        const r0 = Math.round(row);
        const key = `${c0},${r0},${range}`;
        const cached = this.attenuations.get(key);
        if (cached) return cached;
        if (this.attenuations.size >= MAX_CACHED_MASKS) this.attenuations.clear();
        const atten = tickPerformanceTracker.measure(
            [PERF_LIGHT_OCCLUSION],
            () => this.buildAttenuation(c0, r0, range, darkness),
            { level: 'verbose' },
        );
        this.attenuations.set(key, atten);
        return atten;
    }

    /**
     * Row-major `width * height` mask for a source at (col, row) reaching `range` tiles:
     * 1 = the source's light can reach this tile, 0 = out of range or behind a blocking tile.
     * Source coordinates are rounded to whole tiles. The returned array is shared; do not mutate it.
     */
    getMask(col: number, row: number, range: number): Uint8Array {
        const c0 = Math.round(col);
        const r0 = Math.round(row);
        const key = `${c0},${r0},${range}`;
        const cached = this.masks.get(key);
        if (cached) return cached;
        if (this.masks.size >= MAX_CACHED_MASKS) this.masks.clear();
        const mask = tickPerformanceTracker.measure(
            [PERF_LIGHT_OCCLUSION],
            () => this.buildMask(c0, r0, range),
            { level: 'verbose' },
        );
        this.masks.set(key, mask);
        return mask;
    }

    /** Drop every cached mask (blocking terrain changed). */
    invalidate(): void {
        this.masks.clear();
        this.attenuations.clear();
    }

    private buildAttenuation(c0: number, r0: number, range: number, darkness: TileDarknessReader): Float32Array {
        const { width, height } = this;
        const atten = new Float32Array(width * height);
        const reach = Math.ceil(range) + 1;
        const minRow = Math.max(0, r0 - reach);
        const maxRow = Math.min(height - 1, r0 + reach);
        const minCol = Math.max(0, c0 - reach);
        const maxCol = Math.min(width - 1, c0 + reach);
        for (let row = minRow; row <= maxRow; row++) {
            for (let col = minCol; col <= maxCol; col++) {
                if (roundedEuclideanDistance(col, row, c0, r0) > range) continue;
                let sum = 0;
                forEachTileOnLine(c0, r0, col, row, (c, r) => {
                    if (c === c0 && r === r0) return true;
                    sum += darkness.darknessAt(c, r);
                    return true;
                });
                atten[row * width + col] = sum;
            }
        }
        return atten;
    }

    private buildMask(c0: number, r0: number, range: number): Uint8Array {
        const { width, height } = this;
        const mask = new Uint8Array(width * height);
        const reach = Math.ceil(range) + 1;
        const minRow = Math.max(0, r0 - reach);
        const maxRow = Math.min(height - 1, r0 + reach);
        const minCol = Math.max(0, c0 - reach);
        const maxCol = Math.min(width - 1, c0 + reach);
        for (let row = minRow; row <= maxRow; row++) {
            for (let col = minCol; col <= maxCol; col++) {
                if (roundedEuclideanDistance(col, row, c0, r0) > range) continue;
                if (isTileLineClear(c0, r0, col, row, this.blocksLight)) mask[row * width + col] = 1;
            }
        }
        return mask;
    }
}
