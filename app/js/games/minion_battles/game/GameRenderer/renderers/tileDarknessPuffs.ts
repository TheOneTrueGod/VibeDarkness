/**
 * Pure painter for the dark puffs that sit on a darkened tile (`engine.state.tileDarkness`).
 * Render-only: motion comes from wall time, the layout from a per-tile seed, and nothing here touches
 * game state. `TileDarknessRenderer` calls it once per visible tile; the Storybook Effects card reuses it.
 */
import { CELL_SIZE } from '../../../terrain/TerrainGrid';

// ---- Tuning (all the look lives here) ----
/** Puffs per point of darkness (rounded up per point), capped at `MAX_PUFFS`. */
export const PUFFS_PER_DARKNESS = 3;
export const MAX_PUFFS = 18;
/** Peak alpha of one puff's centre: clearly visible, but low enough that the ground still reads. */
export const PUFF_BASE_ALPHA = 0.26;
/** Extra alpha per point of darkness above 1, capped at `PUFF_MAX_ALPHA`. */
export const PUFF_ALPHA_PER_DARKNESS = 0.03;
export const PUFF_MAX_ALPHA = 0.38;
/** Puff radius range in px (a tile is `CELL_SIZE`). */
export const PUFF_MIN_RADIUS = CELL_SIZE * 0.16;
export const PUFF_MAX_RADIUS = CELL_SIZE * 0.3;
/** How far a puff wanders from its home spot, in px, and how fast the wander cycles (rad/s). */
export const PUFF_DRIFT = CELL_SIZE * 0.14;
export const PUFF_DRIFT_SPEED_MIN = 0.25;
export const PUFF_DRIFT_SPEED_MAX = 0.6;
/** Seconds for one breathe (alpha + size swell) cycle range. */
export const PUFF_BREATHE_SPEED_MIN = 0.4;
export const PUFF_BREATHE_SPEED_MAX = 0.9;
/** Dark purple-charcoal tones a puff picks from. */
export const PUFF_COLORS = [0x140f1c, 0x1c1324, 0x100d15] as const;
/** Soft edge: concentric discs, outermost first, as [radius scale, alpha scale]. */
const PUFF_LAYERS: ReadonlyArray<readonly [number, number]> = [
    [1, 0.35],
    [0.7, 0.4],
    [0.4, 0.5],
];

/** The painter's whole need from a Pixi `Graphics`. */
export interface PuffGraphics {
    circle(x: number, y: number, radius: number): unknown;
    fill(style: { color: number; alpha: number }): unknown;
}

/** How many puffs a tile with this much darkness shows. 0 at 0 and below. */
export function getTileDarknessPuffCount(darkness: number): number {
    if (!(darkness > 0)) return 0;
    return Math.min(MAX_PUFFS, PUFFS_PER_DARKNESS * Math.ceil(darkness));
}

/** Stable tile seed from grid coordinates (cheap integer hash). */
export function tileDarknessSeed(col: number, row: number): number {
    let h = (Math.imul(col | 0, 73856093) ^ Math.imul(row | 0, 19349663)) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    return (h ^ (h >>> 15)) >>> 0;
}

/** Small deterministic PRNG (mulberry32) returning a function of 0..1. */
function seededRandom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Draw one tile's puffs centred on (`tileCentreX`, `tileCentreY`). Puff `i` always has the same home spot,
 * size, tone and phase for a given `seed`, so the result depends only on the arguments (the tests rely on it).
 * Does not clear `gr`; the caller owns that.
 */
export function drawTileDarknessPuffs(
    gr: PuffGraphics,
    tileCentreX: number,
    tileCentreY: number,
    darkness: number,
    wallTimeSec: number,
    seed: number,
): void {
    const count = getTileDarknessPuffCount(darkness);
    if (count === 0) return;
    const rand = seededRandom(seed);
    // Below 1 they thin out, so a tile DayLight is clearing fades instead of vanishing at the end.
    const alphaCap = Math.min(1, darkness) * Math.min(PUFF_MAX_ALPHA, PUFF_BASE_ALPHA + PUFF_ALPHA_PER_DARKNESS * Math.max(0, darkness - 1));
    const homeSpan = CELL_SIZE * 0.5;

    for (let i = 0; i < count; i++) {
        const homeX = (rand() - 0.5) * homeSpan;
        const homeY = (rand() - 0.5) * homeSpan;
        const radius = lerp(PUFF_MIN_RADIUS, PUFF_MAX_RADIUS, rand());
        const color = PUFF_COLORS[Math.floor(rand() * PUFF_COLORS.length)]!;
        const driftSpeed = lerp(PUFF_DRIFT_SPEED_MIN, PUFF_DRIFT_SPEED_MAX, rand());
        const driftPhase = rand() * Math.PI * 2;
        const breatheSpeed = lerp(PUFF_BREATHE_SPEED_MIN, PUFF_BREATHE_SPEED_MAX, rand());
        const breathePhase = rand() * Math.PI * 2;

        const t = wallTimeSec * driftSpeed + driftPhase;
        const x = tileCentreX + homeX + Math.cos(t) * PUFF_DRIFT;
        const y = tileCentreY + homeY + Math.sin(t * 0.8) * PUFF_DRIFT * 0.7;
        const breathe = 0.5 + 0.5 * Math.sin(wallTimeSec * breatheSpeed + breathePhase);
        const size = radius * (0.85 + 0.3 * breathe);
        const alpha = alphaCap * (0.55 + 0.45 * breathe);

        for (const [rScale, aScale] of PUFF_LAYERS) {
            gr.circle(x, y, size * rScale);
            gr.fill({ color, alpha: alpha * aScale });
        }
    }
}
