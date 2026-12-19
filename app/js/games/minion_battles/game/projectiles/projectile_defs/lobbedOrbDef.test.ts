import { describe, expect, it } from 'vitest';
import { lobbedOrbPulseScale } from './lobbedOrbDef';

describe('lobbedOrbPulseScale', () => {
    it('is 1 with no pulse', () => {
        expect(lobbedOrbPulseScale(undefined, 12.3, 5)).toBe(1);
    });

    it('swings the drawn radius by the pulse px either side of rest over one period', () => {
        const pulse = { periodSec: 0.8, radiusPx: 1 };
        const radiusAt = (sec: number) => 3 * lobbedOrbPulseScale(pulse, sec, 3);
        expect(radiusAt(0)).toBeCloseTo(3);
        expect(radiusAt(0.2)).toBeCloseTo(4);
        expect(radiusAt(0.6)).toBeCloseTo(2);
        expect(radiusAt(0.8)).toBeCloseTo(3);
    });
});
