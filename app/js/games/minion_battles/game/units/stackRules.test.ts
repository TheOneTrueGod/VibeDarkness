import { describe, it, expect } from 'vitest';
import { stackOutlineTier } from './stackRules';

describe('stackOutlineTier', () => {
    it('has no outline for a lone unit', () => {
        expect(stackOutlineTier(1)).toBeNull();
        expect(stackOutlineTier(0)).toBeNull();
    });
    it.each([
        [2, 'light gray'],
        [9, 'light gray'],
        [10, 'dark gray'],
        [24, 'dark gray'],
        [25, 'bronze'],
        [49, 'bronze'],
        [50, 'silver'],
        [74, 'silver'],
        [75, 'gold'],
        [500, 'gold'],
    ])('stack of %i is %s', (count, name) => {
        expect(stackOutlineTier(count)?.name).toBe(name);
    });
});
