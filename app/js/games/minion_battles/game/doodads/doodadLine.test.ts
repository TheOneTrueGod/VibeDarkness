import { describe, expect, it } from 'vitest';
import { doodadLine } from './doodadLine';

describe('doodadLine', () => {
    it('cycles through several defs and turns every piece', () => {
        expect(doodadLine(['A', 'B'], { col: 2, row: 5 }, { col: 2, row: 7 }, 1, 90)).toEqual([
            { defId: 'A', col: 2, row: 5, rotation: 90 },
            { defId: 'B', col: 2, row: 6, rotation: 90 },
            { defId: 'A', col: 2, row: 7, rotation: 90 },
        ]);
    });

    it('lays one def every `step` cells and refuses a crooked line', () => {
        expect(doodadLine('A', { col: 0, row: 0 }, { col: 4, row: 0 }, 2).map((d) => d.col)).toEqual([0, 2, 4]);
        expect(() => doodadLine('A', { col: 0, row: 0 }, { col: 4, row: 1 })).toThrow();
    });
});
