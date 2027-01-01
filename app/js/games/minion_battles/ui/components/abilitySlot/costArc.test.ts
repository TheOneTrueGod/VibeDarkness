import { describe, expect, it } from 'vitest';
import { costDiscs, MAX_COST_DISCS } from './costArc';

const cost = (resourceId: string, amount: number) => ({ resourceId, amount, missing: false });

describe('costDiscs', () => {
    it('runs along the top from right to left, each disc on the arc', () => {
        const discs = costDiscs([cost('gravity', 3), cost('hp', 1)], 33, 13)!;
        expect(discs.map((d) => d.resourceId)).toEqual(['gravity', 'gravity', 'gravity', 'hp']);
        discs.forEach((disc, i) => {
            expect(Math.hypot(disc.x, disc.y)).toBeCloseTo(33);
            expect(disc.y).toBeLessThan(0);
            if (i > 0) expect(disc.x).toBeLessThan(discs[i - 1]!.x);
        });
    });

    it('gives way to pills when the costs add up to more than fit', () => {
        expect(costDiscs([cost('gravity', MAX_COST_DISCS)], 33, 13)).toHaveLength(MAX_COST_DISCS);
        expect(costDiscs([cost('gravity', MAX_COST_DISCS + 1)], 33, 13)).toBeNull();
        expect(costDiscs([cost('gravity', MAX_COST_DISCS), cost('hp', 1)], 33, 13)).toBeNull();
    });
});
