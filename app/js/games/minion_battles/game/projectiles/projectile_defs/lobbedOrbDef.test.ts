import { describe, expect, it } from 'vitest';
import { lobbedOrbPulseScale } from './lobbedOrbDef';

describe('lobbedOrbPulseScale', () => {
    it('is 1 with no pulse', () => {
        expect(lobbedOrbPulseScale(undefined, 12.3)).toBe(1);
    });

    it('swings by the amplitude either side of 1 over one period', () => {
        const pulse = { periodSec: 0.8, scaleAmplitude: 0.1 };
        expect(lobbedOrbPulseScale(pulse, 0)).toBeCloseTo(1);
        expect(lobbedOrbPulseScale(pulse, 0.2)).toBeCloseTo(1.1);
        expect(lobbedOrbPulseScale(pulse, 0.6)).toBeCloseTo(0.9);
        expect(lobbedOrbPulseScale(pulse, 0.8)).toBeCloseTo(1);
    });
});
