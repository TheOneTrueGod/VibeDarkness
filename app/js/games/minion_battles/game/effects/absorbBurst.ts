/**
 * Absorb burst - a few particles burst out of a source (a broken rock tile), slow to a stop about a tile
 * away, hang there for a moment, then fly quickly into a unit: "the unit soaked up what came out of it".
 * Render-only. Painted by `AbsorbParticle` in `effect_defs/absorbBurstEffects.ts`, which reads the target's
 * live position each frame (`IEffectRenderContext.getUnitPosition`), so the particles chase a moving unit.
 *
 * The look is `AbsorbBurstStyle` data (presets in `ABSORB_BURST_PRESETS`); placement and timing are a pure
 * function of the style and `seed` (never engine RNG), so every client draws the same burst. The motion is
 * `absorbParticlePose`. Fire it from an ability event rule with the `absorbBurst` effect
 * (`abilities/events/AbilityEffect.ts`), or call `createAbsorbBurst` directly.
 */
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { Effect } from './Effect';

export const ABSORB_PARTICLE_EFFECT_TYPE = 'AbsorbParticle';

/** Look and timing of one burst. Plain data. */
export interface AbsorbBurstStyle {
    /** Facet colours of each chip (shadowed, body, lit), like the `rockChip` effect art. */
    colors: AbsorbChipColors;
    /** Particles per burst, inclusive range. */
    count: readonly [number, number];
    /** Half-width (px) of the square the particles start in, centred on the source. */
    spawnHalfPx: number;
    /** How far (px) a particle travels outward before stopping, as a range. */
    burstPx: readonly [number, number];
    /** Seconds the outward burst takes (it slows to a stop over this time). */
    burstSeconds: number;
    /** Seconds a particle hangs at its furthest point, as a range (a little stagger reads better). */
    holdSeconds: readonly [number, number];
    /** Seconds the flight into the unit takes. */
    flySeconds: number;
    /** Drawn size range in px. */
    sizePx: readonly [number, number];
    /** Most a particle turns per second, in radians (random sign). */
    spinPerSecond?: number;
}

export interface AbsorbChipColors {
    dark: number;
    mid: number;
    light: number;
}

export const ABSORB_BURST_PRESETS = {
    /** Rock chips off a broken stone tile, soaked up as the Rock resource. */
    rockChips: (): AbsorbBurstStyle => ({
        colors: { dark: 0x5a5248, mid: 0x7d7368, light: 0xa89e90 },
        count: [3, 6],
        spawnHalfPx: CELL_SIZE * 0.4,
        burstPx: [CELL_SIZE * 0.75, CELL_SIZE * 1.1],
        burstSeconds: 0.3,
        holdSeconds: [0.07, 0.13],
        flySeconds: 0.2,
        sizePx: [5, 8],
        spinPerSecond: 7,
    }),
} as const satisfies Record<string, () => AbsorbBurstStyle>;

export type AbsorbBurstPresetName = keyof typeof ABSORB_BURST_PRESETS;

/** Resolve a preset name or pass an explicit style through. */
export function resolveAbsorbBurstStyle(style: AbsorbBurstPresetName | AbsorbBurstStyle): AbsorbBurstStyle {
    return typeof style === 'string' ? ABSORB_BURST_PRESETS[style]() : style;
}

/** Per-particle data on the effect. */
export interface AbsorbParticleData {
    colors: AbsorbChipColors;
    originX: number;
    originY: number;
    peakX: number;
    peakY: number;
    /** Unit the particle flies into. */
    targetUnitId: string;
    /** Where it flies when the unit is gone (its position when the burst spawned). */
    fallbackX: number;
    fallbackY: number;
    burstSeconds: number;
    holdSeconds: number;
    flySeconds: number;
    size: number;
    /** Start rotation and turn rate (radians, radians per second). */
    angle: number;
    spin: number;
}

export interface AbsorbParticlePose {
    x: number;
    y: number;
    rotation: number;
    alpha: number;
    /** Size multiplier (shrinks into the unit at the end of the flight). */
    scale: number;
    phase: 'burst' | 'hold' | 'fly' | 'done';
}

/**
 * Where a particle is `elapsed` seconds in. Burst: ease-out cubic from origin to peak (fast, then slowing
 * to a stop). Hold: still at the peak. Fly: ease-in from the peak into `target`, shrinking at the end.
 */
export function absorbParticlePose(
    data: AbsorbParticleData,
    elapsed: number,
    target: { x: number; y: number },
): AbsorbParticlePose {
    const rotation = data.angle + data.spin * elapsed;
    const t = Math.max(0, elapsed);
    if (t < data.burstSeconds) {
        const u = data.burstSeconds > 0 ? t / data.burstSeconds : 1;
        const e = 1 - Math.pow(1 - u, 3);
        return {
            x: data.originX + (data.peakX - data.originX) * e,
            y: data.originY + (data.peakY - data.originY) * e,
            rotation,
            alpha: Math.min(1, u / 0.15),
            scale: 1,
            phase: 'burst',
        };
    }
    const afterBurst = t - data.burstSeconds;
    if (afterBurst < data.holdSeconds) {
        return { x: data.peakX, y: data.peakY, rotation, alpha: 1, scale: 1, phase: 'hold' };
    }
    const flyT = afterBurst - data.holdSeconds;
    if (flyT >= data.flySeconds - 1e-9) {
        return { x: target.x, y: target.y, rotation, alpha: 0, scale: 0, phase: 'done' };
    }
    const u = data.flySeconds > 0 ? flyT / data.flySeconds : 1;
    const e = u * u;
    return {
        x: data.peakX + (target.x - data.peakX) * e,
        y: data.peakY + (target.y - data.peakY) * e,
        rotation,
        alpha: u < 0.8 ? 1 : (1 - u) / 0.2,
        scale: 1 - 0.6 * e,
        phase: 'fly',
    };
}

/** Deterministic pseudo-random stream in [0, 1) from an integer seed (mulberry32). */
function seededRand(seed: number): () => number {
    let a = seed | 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Particles of one burst from (`x`, `y`) into `target`. `seed` fixes every particle's start, direction,
 * distance, hold, size and spin. Wall time, `pauseBehaviour: 'continue'`: the resource has already been
 * granted, so a burst caught by a pause plane finishes its flight rather than hanging in the air.
 */
export function createAbsorbBurst(params: {
    x: number;
    y: number;
    target: { id: string; x: number; y: number };
    style: AbsorbBurstStyle;
    seed: number;
}): Effect[] {
    const { x, y, target, style } = params;
    const rand = seededRand(params.seed);
    const [minCount, maxCount] = style.count;
    const count = minCount + Math.floor(rand() * (maxCount - minCount + 1));
    const effects: Effect[] = [];
    for (let i = 0; i < count; i++) {
        const originX = x + (rand() * 2 - 1) * style.spawnHalfPx;
        const originY = y + (rand() * 2 - 1) * style.spawnHalfPx;
        // Outward from the source centre, so a burst fans out; random when a particle starts on the centre.
        let dx = originX - x;
        let dy = originY - y;
        const len = Math.hypot(dx, dy);
        const jitter = (rand() - 0.5) * 1.2;
        const base = len > 0.5 ? Math.atan2(dy, dx) : rand() * Math.PI * 2;
        dx = Math.cos(base + jitter);
        dy = Math.sin(base + jitter);
        const dist = style.burstPx[0] + (style.burstPx[1] - style.burstPx[0]) * rand();
        const hold = style.holdSeconds[0] + (style.holdSeconds[1] - style.holdSeconds[0]) * rand();
        const spinMax = style.spinPerSecond ?? 0;
        const data: AbsorbParticleData = {
            colors: { ...style.colors },
            originX,
            originY,
            peakX: originX + dx * dist,
            peakY: originY + dy * dist,
            targetUnitId: target.id,
            fallbackX: target.x,
            fallbackY: target.y,
            burstSeconds: style.burstSeconds,
            holdSeconds: hold,
            flySeconds: style.flySeconds,
            size: style.sizePx[0] + (style.sizePx[1] - style.sizePx[0]) * rand(),
            angle: rand() * Math.PI * 2,
            spin: (rand() * 2 - 1) * spinMax,
        };
        effects.push(new Effect({
            x: originX,
            y: originY,
            duration: style.burstSeconds + hold + style.flySeconds,
            effectType: ABSORB_PARTICLE_EFFECT_TYPE,
            pauseBehaviour: 'continue',
            effectData: { ...data },
        }));
    }
    return effects;
}
