import { describe, expect, it } from 'vitest';
import { cellsToTiles, onlyFloor, quarterTurnTo, tilePattern, tilesToCells, type QuarterTurn, type TilePatternId } from './tilePatterns';
import { unlitFloorCells } from './unlitFloor';
import type { EngineContext } from '../game/EngineContext';
import type { GridCell } from '../terrain/playerMovePath';
import { CELL_SIZE } from '../terrain/TerrainGrid';

const PATTERNS: TilePatternId[] = ['rays', 'crown', 'crescent', 'maw', 'squares', 'spiral'];
const FACINGS: QuarterTurn[] = [0, 1, 2, 3];
const FROM = { col: 20, row: 20 };

const keys = (cells: readonly GridCell[]) => cells.map((c) => `${c.col},${c.row}`).sort();

/** `cells` turned `turns` quarter turns (east to south) round FROM. */
function turned(cells: readonly GridCell[], turns: number): GridCell[] {
    let out = [...cells];
    for (let i = 0; i < turns; i++) {
        out = out.map((c) => ({ col: FROM.col - (c.row - FROM.row), row: FROM.row + (c.col - FROM.col) }));
    }
    return out;
}

describe('tile patterns', () => {
    it('picks the quarter turn nearest an angle', () => {
        expect([0.1, Math.PI / 2, Math.PI, -Math.PI / 2, -0.7].map(quarterTurnTo)).toEqual([0, 1, 2, 3, 0]);
    });

    it.each(PATTERNS.filter((p) => p !== 'squares'))('turns %s to each of the four sides', (id) => {
        const east = tilePattern(id, FROM, 0);
        expect(east.length).toBeGreaterThan(10);
        for (const facing of FACINGS) expect(keys(tilePattern(id, FROM, facing))).toEqual(keys(turned(east, facing)));
    });

    it('lays the crown ahead of the way it faces', () => {
        expect(tilePattern('crown', FROM, 0).every((c) => c.col - FROM.col >= 3)).toBe(true);
        expect(tilePattern('crown', FROM, 3).every((c) => FROM.row - c.row >= 3)).toBe(true);
    });

    it.each(PATTERNS)('leaves a way out of %s near its middle', (id) => {
        for (const facing of FACINGS) {
            const hit = new Set(keys(tilePattern(id, FROM, facing)));
            const near = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => ({ col: FROM.col + dx, row: FROM.row + dy })));
            expect(keys(near).some((k) => !hit.has(k))).toBe(true);
        }
    });

    it('takes the other squares of the board for the other variant, from anywhere', () => {
        const first = new Set(keys(tilePattern('squares', FROM, 0, 0)));
        const second = keys(tilePattern('squares', FROM, 2, 1));
        expect(second.some((k) => first.has(k))).toBe(false);
        expect(first.has('0,0') || first.has('20,20')).toBe(true);
        expect(keys(tilePattern('squares', { col: 21, row: 20 }, 0, 0))).toContain('20,20');
    });

    it('makes the same shape from cells in any order', () => {
        const cells = tilePattern('spiral', FROM, 1);
        expect(cellsToTiles([...cells].reverse())).toEqual(cellsToTiles(cells));
        expect(keys(tilesToCells(cellsToTiles(cells)))).toEqual(keys(cells));
    });
});

describe('floor', () => {
    /** A floor whose column 2 is wall, with one lamp that lights the cells beside it. */
    function world() {
        const lamp = { col: 0, row: 0 };
        const engine = {
            terrainManager: { isPassable: (x: number) => Math.floor(x / CELL_SIZE) !== 2 },
            getLightAt: (col: number, row: number) => (Math.hypot(col - lamp.col, row - lamp.row) <= 1 ? 1 : 0),
        } as unknown as EngineContext;
        return { engine, lamp };
    }

    it('keeps the cells a unit can walk on', () => {
        expect(onlyFloor(world().engine, [{ col: 1, row: 0 }, { col: 2, row: 0 }])).toEqual([{ col: 1, row: 0 }]);
    });

    it('finds the floor a moved lamp no longer lights', () => {
        const { engine, lamp } = world();
        const area = { col: 0, row: 0, cols: 5, rows: 1 };
        expect(keys(unlitFloorCells(engine, area, 0.5))).toEqual(['3,0', '4,0']);
        lamp.col = 4;
        expect(keys(unlitFloorCells(engine, area, 0.5))).toEqual(['0,0', '1,0']);
    });
});
