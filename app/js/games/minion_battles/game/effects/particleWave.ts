/**
 * Particle wave - a ring that rolls outward from a point and leaves a scatter of particles behind it as it
 * passes, which drift on a little and fade. Render-only: a cast "going off" from the caster (Lift's push of
 * gravity out to the edge of its circle). Painted by `ParticleWave` in `effect_defs/particleWaveEffects.ts`.
 *
 * Colours are a primary/secondary pair, expanded by the painter into the same palette the Gravity vortex
 * uses (`vortexPalette`), so a core's wave matches its spell circle. Each particle's angle, drop radius,
 * size and tone is a pure function of the effect data and its `seed` (`particleWaveFrame`), so every client
 * draws the same wave. Runs on world time ('hold' at a pause plane).
 */
import { Effect } from './Effect';

export const PARTICLE_WAVE_EFFECT_TYPE = 'ParticleWave';

/** Palette slot a particle is painted with (the painter maps these through `vortexPalette`). */
export type ParticleWaveTone = 'primary' | 'secondary' | 'light';

/** Look of a wave. Placement and timing come from `createParticleWave`. */
export interface ParticleWaveStyle {
    primaryColor: number;
    secondaryColor: number;
    /** Particles left behind (default 30). */
    particleCount?: number;
    /** Particle radius range in px (default 0.9-1.9). */
    particleSizePx?: readonly [number, number];
    /** Ring stroke width in px (default 2). */
    ringWidthPx?: number;
    /** Share of the life the ring takes to reach its full radius; the rest is the particles fading (default 0.4). */
    waveShare?: number;
    /** How far a particle drifts outward after the ring drops it, in px (default 7). */
    driftPx?: number;
    /** Share of particles in the secondary colour (default 0.4). */
    secondaryShare?: number;
    /** Share of particles in the light colour (default 0.2). The rest are primary. */
    lightShare?: number;
}

export interface ParticleWaveEffectData extends Required<ParticleWaveStyle> {
    /** Ring radius at the start (px), usually the caster's body edge. */
    startRadius: number;
    /** Ring radius at the end (px). */
    endRadius: number;
    seed: number;
}

export const PARTICLE_WAVE_DEFAULTS = {
    particleCount: 30,
    particleSizePx: [0.9, 1.9] as const,
    ringWidthPx: 2,
    waveShare: 0.4,
    driftPx: 7,
    secondaryShare: 0.4,
    lightShare: 0.2,
} as const;

export interface ParticleWaveParticle {
    x: number;
    y: number;
    size: number;
    alpha: number;
    tone: ParticleWaveTone;
}

export interface ParticleWaveFrame {
    ringRadius: number;
    /** 0 once the ring has reached its full radius. */
    ringAlpha: number;
    particles: ParticleWaveParticle[];
}

const TAU = Math.PI * 2;

/** Small deterministic hash -> [0, 1). */
function hash01(n: number): number {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
}

function clamp01(v: number): number {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Ring travel share (0..1) at wave time share `u`: fast out of the caster, easing to the edge. */
function ringTravel(u: number): number {
    const t = clamp01(u);
    return 1 - (1 - t) * (1 - t) * (1 - t);
}

/** Inverse of {@link ringTravel}: the wave time share at which the ring reaches travel share `r`. */
function ringTimeAt(r: number): number {
    return 1 - Math.cbrt(1 - clamp01(r));
}

/** The wave at life share `p` (0..1). Positions are relative to the effect's centre. */
export function particleWaveFrame(data: ParticleWaveEffectData, p: number): ParticleWaveFrame {
    const span = data.endRadius - data.startRadius;
    const u = data.waveShare > 0 ? p / data.waveShare : 1;
    const ringRadius = data.startRadius + span * ringTravel(u);
    const ringAlpha = u >= 1 ? 0 : Math.pow(1 - u, 0.6);
    const [minSize, maxSize] = data.particleSizePx;
    const particles: ParticleWaveParticle[] = [];
    for (let i = 0; i < data.particleCount; i++) {
        const s = data.seed * 13.37 + i * 7.31;
        // Evenly round the ring with jitter, so no side is bare.
        const angle = ((i + hash01(s) * 0.8) / data.particleCount) * TAU;
        // Dropped somewhere along the ring's run, more of them out toward the edge.
        const travel = 0.2 + 0.8 * Math.sqrt(hash01(s + 1.7));
        const dropAt = ringTimeAt(travel) * data.waveShare;
        if (p < dropAt) continue;
        const age = dropAt < 1 ? clamp01((p - dropAt) / (1 - dropAt)) : 1;
        const drift = data.driftPx * (0.4 + 0.6 * hash01(s + 3.1)) * (1 - (1 - age) * (1 - age));
        const r = data.startRadius + span * travel + drift;
        const fadeIn = Math.min(1, age / 0.08);
        const alpha = fadeIn * Math.pow(1 - age, 1.4);
        if (alpha <= 0.01) continue;
        const roll = hash01(s + 5.9);
        const tone: ParticleWaveTone = roll < data.lightShare
            ? 'light'
            : roll < data.lightShare + data.secondaryShare ? 'secondary' : 'primary';
        particles.push({
            x: Math.cos(angle) * r,
            y: Math.sin(angle) * r,
            size: (minSize + (maxSize - minSize) * hash01(s + 8.3)) * (1 - 0.4 * age),
            alpha,
            tone,
        });
    }
    return { ringRadius, ringAlpha, particles };
}

/**
 * A wave rolling out from (`x`, `y`) between `startRadius` and `endRadius` over `seconds` (the ring takes
 * `style.waveShare` of that; the particles fade through the rest).
 */
export function createParticleWave(opts: {
    x: number;
    y: number;
    startRadius: number;
    endRadius: number;
    seconds: number;
    style: ParticleWaveStyle;
    seed: number;
}): Effect {
    const { style } = opts;
    const data: ParticleWaveEffectData = {
        primaryColor: style.primaryColor,
        secondaryColor: style.secondaryColor,
        particleCount: style.particleCount ?? PARTICLE_WAVE_DEFAULTS.particleCount,
        particleSizePx: style.particleSizePx ?? PARTICLE_WAVE_DEFAULTS.particleSizePx,
        ringWidthPx: style.ringWidthPx ?? PARTICLE_WAVE_DEFAULTS.ringWidthPx,
        waveShare: style.waveShare ?? PARTICLE_WAVE_DEFAULTS.waveShare,
        driftPx: style.driftPx ?? PARTICLE_WAVE_DEFAULTS.driftPx,
        secondaryShare: style.secondaryShare ?? PARTICLE_WAVE_DEFAULTS.secondaryShare,
        lightShare: style.lightShare ?? PARTICLE_WAVE_DEFAULTS.lightShare,
        startRadius: opts.startRadius,
        endRadius: opts.endRadius,
        seed: opts.seed,
    };
    return new Effect({
        x: opts.x,
        y: opts.y,
        duration: opts.seconds,
        effectType: PARTICLE_WAVE_EFFECT_TYPE,
        timeDomain: 'world',
        effectData: data as unknown as Record<string, unknown>,
    });
}
