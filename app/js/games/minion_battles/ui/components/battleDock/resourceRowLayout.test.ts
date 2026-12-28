import { describe, expect, it } from 'vitest';
import { RESOURCE_CELL_GAP_PX, resourceBarWidth, resourceCellWidth } from './resourceRowLayout';

const ROW_W = 362;

describe('resourceCellWidth', () => {
    it('gives one or two resources a half each', () => {
        expect(resourceCellWidth(1, ROW_W)).toBe(178);
        expect(resourceCellWidth(2, ROW_W)).toBe(178);
    });

    it('shares the row between three', () => {
        expect(resourceCellWidth(3, ROW_W)).toBe(116);
    });

    it('never overflows the row', () => {
        for (let width = 200; width <= 600; width++) {
            for (let count = 1; count <= 6; count++) {
                const cells = Math.max(2, count);
                const used = cells * resourceCellWidth(count, width) + (cells - 1) * RESOURCE_CELL_GAP_PX;
                expect(used).toBeLessThanOrEqual(width);
            }
        }
    });

    it('leaves the bar less than the cell, and never a negative width', () => {
        expect(resourceBarWidth(116)).toBeLessThan(116);
        expect(resourceBarWidth(0)).toBe(0);
    });
});
