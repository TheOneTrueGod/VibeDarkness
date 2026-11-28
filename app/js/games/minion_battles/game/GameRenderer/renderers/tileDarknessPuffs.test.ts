import { describe, expect, it } from 'vitest';
import {
    MAX_PUFFS,
    PUFF_MAX_ALPHA,
    drawTileDarknessPuffs,
    getTileDarknessPuffCount,
    tileDarknessSeed,
    type PuffGraphics,
} from './tileDarknessPuffs';

function recorder(): { gr: PuffGraphics; calls: unknown[] } {
    const calls: unknown[] = [];
    return {
        calls,
        gr: {
            circle: (x, y, r) => calls.push(['circle', x, y, r]),
            fill: (style) => calls.push(['fill', style]),
        },
    };
}

describe('tile darkness puffs', () => {
    it('has no puffs at 0 darkness and more as darkness grows, up to a cap', () => {
        expect(getTileDarknessPuffCount(0)).toBe(0);
        expect(getTileDarknessPuffCount(-1)).toBe(0);
        const counts = [1, 2, 3, 4].map(getTileDarknessPuffCount);
        for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1]!);
        expect(getTileDarknessPuffCount(1000)).toBe(MAX_PUFFS);
    });

    it('paints nothing at 0 darkness', () => {
        const { gr, calls } = recorder();
        drawTileDarknessPuffs(gr, 0, 0, 0, 1, 7);
        expect(calls).toEqual([]);
    });

    it('is deterministic for a seed and time, and differs between seeds and times', () => {
        const paint = (seed: number, t: number) => {
            const { gr, calls } = recorder();
            drawTileDarknessPuffs(gr, 100, 100, 2, t, seed);
            return JSON.stringify(calls);
        };
        expect(paint(5, 1.5)).toBe(paint(5, 1.5));
        expect(paint(5, 1.5)).not.toBe(paint(6, 1.5));
        expect(paint(5, 1.5)).not.toBe(paint(5, 2.5));
        expect(tileDarknessSeed(3, 4)).toBe(tileDarknessSeed(3, 4));
        expect(tileDarknessSeed(3, 4)).not.toBe(tileDarknessSeed(4, 3));
    });

    it('stays subtle: every fill alpha is below the cap', () => {
        const { gr, calls } = recorder();
        drawTileDarknessPuffs(gr, 0, 0, 50, 3, 1);
        const alphas = (calls as Array<[string, { alpha: number }]>)
            .filter((c) => c[0] === 'fill')
            .map((c) => c[1].alpha);
        expect(alphas.length).toBeGreaterThan(0);
        for (const a of alphas) expect(a).toBeLessThanOrEqual(PUFF_MAX_ALPHA);
    });
});
