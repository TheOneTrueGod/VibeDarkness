import { describe, expect, it } from 'vitest';
import { FLOWER_PETAL_COLORS, FLOWER_PIXEL_PX, flowerCellPixels } from './flowerPattern';

const CS = 40;
const key = (col: number, row: number): string =>
    flowerCellPixels(col, row, CS)
        .map((p) => `${p.x},${p.y},${p.color}`)
        .join('|');

describe('flower pattern', () => {
    it('is deterministic per world cell', () => {
        expect(key(3, 7)).toBe(key(3, 7));
    });

    it('gives every cell in a block its own layout (no repeating tile)', () => {
        const layouts = new Set<string>();
        for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) layouts.add(key(col, row));
        expect(layouts.size).toBe(64);
    });

    it('every cell has bright flowers, on the pixel grid, spilling at most a few pixels past the cell', () => {
        for (let i = 0; i < 50; i++) {
            const pixels = flowerCellPixels(i, i * 3, CS);
            expect(pixels.some((p) => FLOWER_PETAL_COLORS.includes(p.color))).toBe(true);
            for (const p of pixels) {
                expect(p.x % FLOWER_PIXEL_PX).toBe(0);
                expect(p.y % FLOWER_PIXEL_PX).toBe(0);
                expect(p.x).toBeGreaterThanOrEqual(-3 * FLOWER_PIXEL_PX);
                expect(p.y).toBeGreaterThanOrEqual(-3 * FLOWER_PIXEL_PX);
                expect(p.x).toBeLessThan(CS + 3 * FLOWER_PIXEL_PX);
                expect(p.y).toBeLessThan(CS + 3 * FLOWER_PIXEL_PX);
            }
        }
    });
});
