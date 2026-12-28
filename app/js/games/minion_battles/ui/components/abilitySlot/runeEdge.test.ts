import { describe, expect, it } from 'vitest';
import { getUseDiamondStates } from '../abilityUseDiamondStates';
import { buildUseEdge, spanDash } from './runeEdge';

const GAP = 0.04;
const COUNTS = [1, 2, 3, 4, 5, 6];

const edgeOf = (live: number, max: number, opts: { rewind?: number; recovery?: number } = {}) =>
    buildUseEdge(getUseDiamondStates(live, max, opts.rewind ?? null), opts.recovery ?? null, GAP);

describe('buildUseEdge', () => {
    it.each(COUNTS)('draws %i equal stretches in order, clear of each other and inside the outline', (max) => {
        const { stretches } = edgeOf(max, max);
        expect(stretches).toHaveLength(max);
        const length = stretches[0]!.to - stretches[0]!.from;
        stretches.forEach((s, i) => {
            expect(s.to - s.from).toBeCloseTo(length);
            expect(s.from).toBeGreaterThanOrEqual(0);
            expect(s.to).toBeLessThanOrEqual(1);
            if (i > 0) expect(s.from - stretches[i - 1]!.to).toBeCloseTo(GAP);
        });
    });

    it('gives a single use the whole outline', () => {
        expect(edgeOf(1, 1).stretches).toEqual([{ state: 'filled', from: 0, to: 1 }]);
    });

    it('keeps every stretch visible when there are more uses than the gap allows for', () => {
        for (const s of edgeOf(40, 40).stretches) expect(s.to - s.from).toBeGreaterThanOrEqual(0.5 / 40 - 1e-9);
    });

    it.each(COUNTS)('fills the first spent stretch of %i by the recovery fraction', (max) => {
        for (let live = 0; live < max; live++) {
            const { stretches, recovering } = edgeOf(live, max, { recovery: 0.25 });
            const spent = stretches[live]!;
            expect(spent.state).toBe('empty');
            expect(recovering!.from).toBeCloseTo(spent.from);
            expect(recovering!.to - recovering!.from).toBeCloseTo((spent.to - spent.from) * 0.25);
        }
    });

    it('never fills past the stretch, and fills nothing at zero, at full uses or with no recovery', () => {
        const over = edgeOf(1, 3, { recovery: 1.7 });
        expect(over.recovering!.to).toBeCloseTo(over.stretches[1]!.to);
        expect(edgeOf(1, 3, { recovery: 0 }).recovering).toBeNull();
        expect(edgeOf(3, 3, { recovery: 0.5 }).recovering).toBeNull();
        expect(edgeOf(1, 3).recovering).toBeNull();
    });

    it.each(COUNTS)('marks the live uses a rewind removes from %i, and recovers past them', (max) => {
        for (let rewind = 0; rewind <= max; rewind++) {
            for (let live = rewind; live <= max; live++) {
                const { stretches, recovering } = edgeOf(live, max, { rewind, recovery: 0.5 });
                expect(stretches.filter((s) => s.state === 'filled')).toHaveLength(rewind);
                expect(stretches.filter((s) => s.state === 'goneAtRewind')).toHaveLength(live - rewind);
                expect(recovering?.from ?? null).toEqual(live < max ? stretches[live]!.from : null);
            }
        }
    });
});

describe('spanDash', () => {
    it('dashes one stretch, and leaves the whole outline undashed', () => {
        expect(spanDash({ from: 0.25, to: 0.5 })).toEqual({ strokeDasharray: '0.25 1', strokeDashoffset: -0.25 });
        expect(spanDash({ from: 0, to: 1 })).toEqual({});
    });
});
