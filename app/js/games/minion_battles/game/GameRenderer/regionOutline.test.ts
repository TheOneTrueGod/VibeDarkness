import { describe, expect, it } from 'vitest';
import { chainEdgesIntoLoops, computeBoundaryEdges, computeRegionOutlineLoops } from './regionOutline';

const block = (c0: number, r0: number, w: number, h: number) =>
    Array.from({ length: w * h }, (_, i) => ({ col: c0 + (i % w), row: r0 + Math.floor(i / w) }));

describe('regionOutline', () => {
    it('a single tile has 4 edges', () => {
        expect(computeBoundaryEdges([{ col: 3, row: 4 }])).toHaveLength(4);
    });

    it('a 2x2 block yields 8 outer edges and no inner edges', () => {
        const edges = computeBoundaryEdges(block(0, 0, 2, 2));
        expect(edges).toHaveLength(8);
        for (const e of edges) {
            const onBorder = (v: number) => v === 0 || v === 2;
            // Every edge lies on the block's outer rectangle, never on the inner cross at 1.
            const horizontalOnBorder = e.y1 === e.y2 && onBorder(e.y1);
            const verticalOnBorder = e.x1 === e.x2 && onBorder(e.x1);
            expect(horizontalOnBorder || verticalOnBorder).toBe(true);
        }
    });

    it('merges a 2x2 block into one 4-corner loop', () => {
        const loops = computeRegionOutlineLoops(block(0, 0, 2, 2));
        expect(loops).toHaveLength(1);
        expect(loops[0]).toHaveLength(4);
    });

    it('ignores duplicate tiles', () => {
        expect(computeBoundaryEdges([...block(0, 0, 2, 2), ...block(0, 0, 2, 2)])).toHaveLength(8);
    });

    it('an L shape has 8 edges merged into a 6-corner loop', () => {
        const tiles = [
            { col: 0, row: 0 },
            { col: 0, row: 1 },
            { col: 1, row: 1 },
        ];
        expect(computeBoundaryEdges(tiles)).toHaveLength(8);
        const loops = computeRegionOutlineLoops(tiles);
        expect(loops).toHaveLength(1);
        expect(loops[0]).toHaveLength(6);
    });

    it('a ring of tiles gives an outer loop and a hole loop', () => {
        const ring = block(0, 0, 3, 3).filter((t) => !(t.col === 1 && t.row === 1));
        const loops = computeRegionOutlineLoops(ring);
        expect(loops).toHaveLength(2);
        expect(loops.map((l) => l.length).sort()).toEqual([4, 4]);
    });

    it('separate regions give separate loops', () => {
        const loops = computeRegionOutlineLoops([...block(0, 0, 2, 1), ...block(10, 10, 1, 1)]);
        expect(loops).toHaveLength(2);
    });

    it('empty input gives nothing', () => {
        expect(chainEdgesIntoLoops(computeBoundaryEdges([]))).toEqual([]);
    });
});
