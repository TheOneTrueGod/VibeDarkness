import { describe, expect, it } from 'vitest';
import { DOODAD_RUNS, getDoodadDef } from './doodadDefs';
import { doodadRun, type DoodadRunPieces } from './doodadRun';

const PIECES: DoodadRunPieces = { centers: ['A', 'B'], capStart: 'Start', capEnd: 'End' };

describe('doodadRun', () => {
    it('caps both ends and cycles the centers between them', () => {
        expect(doodadRun(PIECES, { col: 1, row: 5 }, { col: 4, row: 5 })).toEqual([
            { defId: 'Start', col: 1, row: 5 },
            { defId: 'B', col: 2, row: 5 },
            { defId: 'A', col: 3, row: 5 },
            { defId: 'End', col: 4, row: 5 },
        ]);
    });

    it('turns a run down a column and leaves an end open when asked', () => {
        const run = doodadRun(PIECES, { col: 1, row: 5 }, { col: 1, row: 7 }, { start: false });
        expect(run.map((d) => d.defId)).toEqual(['A', 'B', 'End']);
        expect(run.every((d) => d.rotation === 90)).toBe(true);
    });

    it('lays north-south art as drawn down a column and turns it along a row', () => {
        const pieces: DoodadRunPieces = { ...PIECES, drawn: 'northSouth' };
        const column = doodadRun(pieces, { col: 1, row: 5 }, { col: 1, row: 7 });
        expect(column.map((d) => [d.defId, d.rotation])).toEqual([['Start', undefined], ['B', undefined], ['End', undefined]]);
        const row = doodadRun(pieces, { col: 1, row: 5 }, { col: 3, row: 5 });
        expect(row.map((d) => [d.defId, d.rotation])).toEqual([['Start', 270], ['B', 270], ['End', 270]]);
    });

    it('refuses a run that is crooked, backwards or too short for two caps', () => {
        for (const to of [{ col: 3, row: 6 }, { col: 0, row: 5 }, { col: 1, row: 5 }]) {
            expect(() => doodadRun(PIECES, { col: 1, row: 5 }, to)).toThrow();
        }
    });

    it('every registered run is made of known 1x1 pieces', () => {
        for (const { centers, capStart, capEnd } of Object.values(DOODAD_RUNS)) {
            for (const id of [...centers, capStart, capEnd]) expect(getDoodadDef(id), id).toMatchObject({ cols: 1, rows: 1 });
        }
    });
});
