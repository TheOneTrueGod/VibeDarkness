import { describe, expect, it } from 'vitest';
import { doodadAlphaAt } from './doodadDefs';

describe('doodadAlphaAt', () => {
    it('is steady without a pulse', () => {
        expect(doodadAlphaAt({}, 3)).toBe(1);
        expect(doodadAlphaAt({ alpha: 0.6 }, 3)).toBe(0.6);
    });

    it('fades from its own opacity to nothing and back over one pulse', () => {
        const def = { alpha: 0.6, pulseSeconds: 10 };
        expect(doodadAlphaAt(def, 0)).toBeCloseTo(0.6);
        expect(doodadAlphaAt(def, 5)).toBeCloseTo(0);
        expect(doodadAlphaAt(def, 10)).toBeCloseTo(0.6);
    });
});
