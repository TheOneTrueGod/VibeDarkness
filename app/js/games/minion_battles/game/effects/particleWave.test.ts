import { describe, expect, it } from 'vitest';
import {
    createParticleWave,
    particleWaveFrame,
    type ParticleWaveEffectData,
} from './particleWave';

function waveData(): ParticleWaveEffectData {
    return createParticleWave({
        x: 0,
        y: 0,
        startRadius: 20,
        endRadius: 60,
        seconds: 1,
        style: { primaryColor: 0x6d28d9, secondaryColor: 0xfde68a },
        seed: 42,
    }).effectData as unknown as ParticleWaveEffectData;
}

describe('particleWaveFrame', () => {
    it('rolls the ring from the start radius out to the end radius, then hides it', () => {
        const data = waveData();
        expect(particleWaveFrame(data, 0).ringRadius).toBeCloseTo(20);
        expect(particleWaveFrame(data, data.waveShare).ringRadius).toBeCloseTo(60);
        expect(particleWaveFrame(data, data.waveShare).ringAlpha).toBe(0);
    });

    it('drops each particle only once the ring has passed it', () => {
        const data = waveData();
        expect(particleWaveFrame(data, 0).particles).toHaveLength(0);
        const p = data.waveShare * 0.5;
        const frame = particleWaveFrame(data, p);
        expect(frame.particles.length).toBeGreaterThan(0);
        for (const q of frame.particles) {
            expect(Math.hypot(q.x, q.y)).toBeLessThanOrEqual(frame.ringRadius + data.driftPx + 1e-6);
        }
    });

    it('leaves particles in every tone behind the ring, all faded by the end', () => {
        const data = waveData();
        const after = particleWaveFrame(data, data.waveShare + 0.05).particles;
        expect(new Set(after.map((q) => q.tone))).toEqual(new Set(['primary', 'secondary', 'light']));
        expect(particleWaveFrame(data, 1).particles).toHaveLength(0);
    });

    it('draws the same wave for the same seed', () => {
        const data = waveData();
        expect(particleWaveFrame(data, 0.6)).toEqual(particleWaveFrame({ ...data }, 0.6));
    });
});
