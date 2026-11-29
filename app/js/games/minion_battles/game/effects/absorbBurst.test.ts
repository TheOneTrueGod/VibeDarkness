import { describe, expect, it } from 'vitest';
import {
    ABSORB_BURST_PRESETS,
    ABSORB_PARTICLE_EFFECT_TYPE,
    absorbParticlePose,
    createAbsorbBurst,
    type AbsorbParticleData,
} from './absorbBurst';
import { CELL_SIZE } from '../../terrain/TerrainGrid';

const TARGET = { id: 'caster', x: 400, y: 0 };

function burst(seed: number) {
    return createAbsorbBurst({ x: 0, y: 0, target: TARGET, style: ABSORB_BURST_PRESETS.rockChips(), seed });
}

describe('createAbsorbBurst', () => {
    it('spawns 3-6 rock chips per burst, aimed at the target, starting inside the tile', () => {
        const counts = new Set<number>();
        for (let seed = 1; seed <= 60; seed++) {
            const fx = burst(seed);
            counts.add(fx.length);
            for (const e of fx) {
                expect(e.effectType).toBe(ABSORB_PARTICLE_EFFECT_TYPE);
                const d = e.effectData as unknown as AbsorbParticleData;
                expect(d.targetUnitId).toBe('caster');
                expect(Math.abs(d.originX)).toBeLessThanOrEqual(CELL_SIZE / 2);
                expect(Math.abs(d.originY)).toBeLessThanOrEqual(CELL_SIZE / 2);
            }
        }
        expect(Math.min(...counts)).toBe(3);
        expect(Math.max(...counts)).toBe(6);
    });

    it('is the same burst for the same seed', () => {
        expect(burst(7).map((e) => e.effectData)).toEqual(burst(7).map((e) => e.effectData));
    });
});

describe('absorbParticlePose', () => {
    const d = burst(3)[0]!.effectData as unknown as AbsorbParticleData;

    it('travels about a tile outward, slowing as it goes', () => {
        const peakDist = Math.hypot(d.peakX - d.originX, d.peakY - d.originY);
        expect(peakDist).toBeGreaterThan(CELL_SIZE * 0.7);
        expect(peakDist).toBeLessThan(CELL_SIZE * 1.2);
        const step = d.burstSeconds / 4;
        const at = (t: number) => absorbParticlePose(d, t, TARGET);
        const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
        const early = dist(at(step), at(0));
        const late = dist(at(d.burstSeconds), at(d.burstSeconds - step));
        expect(early).toBeGreaterThan(late * 3);
    });

    it('holds at the peak, then flies into the target and is gone', () => {
        const hold = absorbParticlePose(d, d.burstSeconds + d.holdSeconds / 2, TARGET);
        expect(hold.phase).toBe('hold');
        expect(hold.x).toBeCloseTo(d.peakX);
        expect(hold.y).toBeCloseTo(d.peakY);

        const fly = absorbParticlePose(d, d.burstSeconds + d.holdSeconds + d.flySeconds * 0.9, TARGET);
        expect(fly.phase).toBe('fly');
        expect(Math.hypot(fly.x - TARGET.x, fly.y - TARGET.y)).toBeLessThan(Math.hypot(d.peakX - TARGET.x, d.peakY - TARGET.y) * 0.3);

        const done = absorbParticlePose(d, d.burstSeconds + d.holdSeconds + d.flySeconds, TARGET);
        expect(done.phase).toBe('done');
        expect(done.alpha).toBe(0);
    });

    it('follows a target that moves during the flight', () => {
        const t = d.burstSeconds + d.holdSeconds + d.flySeconds * 0.99;
        const moved = absorbParticlePose(d, t, { x: -400, y: 0 });
        expect(moved.x).toBeLessThan(-300);
    });
});
