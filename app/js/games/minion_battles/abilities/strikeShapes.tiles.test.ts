import { describe, expect, it } from 'vitest';
import type { IAbilityPreviewGraphics } from './Ability';
import {
    drawStrikeShapes,
    isInStrikeShape,
    strikeShapeAt,
    strikeShapeCentre,
    strikeShapeOutlines,
    type StrikeShape,
} from './strikeShapes';
import { cellsToTiles, tilesToCells } from './tilePatterns';
import { CELL_SIZE as S } from '../terrain/TerrainGrid';

/** A block of cells with its corner at (col, row). */
function block(col: number, row: number, cols: number, rows: number): { col: number; row: number }[] {
    return Array.from({ length: cols * rows }, (_, i) => ({ col: col + (i % cols), row: row + Math.floor(i / cols) }));
}

/** Keeps what was drawn: the subpaths of every fill and stroke. */
function recorder() {
    const drawn: { kind: 'fill' | 'stroke'; paths: { x: number; y: number }[][] }[] = [];
    let paths: { x: number; y: number }[][] = [];
    const flush = (kind: 'fill' | 'stroke') => {
        drawn.push({ kind, paths });
        paths = [];
    };
    const gr: IAbilityPreviewGraphics = {
        clear: () => {},
        moveTo: (x, y) => void paths.push([{ x, y }]),
        lineTo: (x, y) => void paths[paths.length - 1]!.push({ x, y }),
        circle: () => {},
        fill: () => flush('fill'),
        stroke: () => flush('stroke'),
    };
    return { gr, drawn };
}

describe('tile strike shapes', () => {
    const one = cellsToTiles([{ col: 2, row: 3 }]);

    it('hits on the edges and corners of a cell, and reaches by the body radius', () => {
        expect(isInStrikeShape(one, 2 * S, 3 * S)).toBe(true);
        expect(isInStrikeShape(one, 3 * S, 4 * S)).toBe(true);
        expect(isInStrikeShape(one, 3 * S + 1, 3.5 * S)).toBe(false);
        expect(isInStrikeShape(one, 3 * S + 10, 3.5 * S, 10)).toBe(true);
        // Past a corner the distance is the diagonal one.
        expect(isInStrikeShape(one, 3 * S + 8, 4 * S + 8, 11)).toBe(false);
        expect(isInStrikeShape(one, 3 * S + 8, 4 * S + 8, 12)).toBe(true);
    });

    it('has its centre in the middle of its cells', () => {
        expect(strikeShapeCentre(cellsToTiles(block(1, 1, 3, 3)))).toEqual({ x: 2.5 * S, y: 2.5 * S });
    });

    it('edges a block once, with no grid inside', () => {
        const loops = strikeShapeOutlines(cellsToTiles(block(1, 2, 3, 2)));
        expect(loops).toHaveLength(1);
        expect(loops[0]).toHaveLength(4);
        expect(loops[0]).toEqual(
            expect.arrayContaining([{ x: S, y: 2 * S }, { x: 4 * S, y: 2 * S }, { x: 4 * S, y: 4 * S }, { x: S, y: 4 * S }]),
        );
    });

    it('gives a hole its own edge', () => {
        const ring = block(0, 0, 3, 3).filter((c) => c.col !== 1 || c.row !== 1);
        const loops = strikeShapeOutlines(cellsToTiles(ring));
        expect(loops.map((l) => l.length)).toEqual([4, 4]);
    });

    it('keeps cells that only touch at a corner apart', () => {
        const loops = strikeShapeOutlines(cellsToTiles([{ col: 0, row: 0 }, { col: 1, row: 1 }]));
        expect(loops.map((l) => l.length)).toEqual([4, 4]);
    });

    it('fills in from the middle outwards', () => {
        const shape = cellsToTiles(block(0, 0, 5, 5));
        expect(strikeShapeAt(shape, 1)).toBe(shape);
        expect(tilesToCells(strikeShapeAt(shape, 0.5))).toEqual(block(1, 1, 3, 3));
    });

    it('draws 500 cells as one rectangle and one edge', () => {
        const { gr, drawn } = recorder();
        drawStrikeShapes(gr, [cellsToTiles(block(0, 0, 25, 20))], { progress: 0.5, color: 0xff0000 });
        expect(drawn.map((d) => [d.kind, d.paths.length])).toEqual([['fill', 1], ['fill', 1], ['stroke', 1]]);
    });

    it('trims the drawing to a rectangle', () => {
        const { gr, drawn } = recorder();
        const clip = { x: S, y: 0, w: 2 * S, h: 10 * S };
        const shape: StrikeShape = cellsToTiles(block(0, 0, 6, 2));
        drawStrikeShapes(gr, [shape], { progress: 1, color: 0xff0000, clip });
        const xs = drawn.flatMap((d) => d.paths.flat()).map((p) => p.x);
        expect([Math.min(...xs), Math.max(...xs)]).toEqual([S, 3 * S]);
    });
});
