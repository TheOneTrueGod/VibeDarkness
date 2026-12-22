/**
 * The Wizard's Tower geometry: each half is one connected floor with the other half closed off, and
 * every named cell stands where the missions need it.
 */

import { describe, it, expect } from 'vitest';
import type { TerrainGrid } from '../../../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../../terrain/TerrainType';
import { registerWorldOfDarknessSegments } from '../../registerSegments';
import { WIZARDS_TOWER } from '../023_wizards_tower';
import { WIZARDS_TOWER_WEST } from '../029_wizards_tower_west';
import {
    channelCells,
    sealedHeartCells,
    WT_BINDING_NOVA_CRYSTAL_CELLS,
    WT_BINDING_SEAL_CELL,
    WT_CRUCIBLE_BRACE_CELLS,
    WT_FAMILIAR_CELLS,
    WT_LAB_RAM_CRYSTAL_CELLS,
    WT_LAB_SEAL_CELL,
    WT_LIBRARY_GAP,
    WT_LIBRARY_SEAL_CELL,
    WT_RUNE_CELLS,
    WT_STUDY_SEAL_CELL,
    type WizardsTowerHalf,
    type WizardsTowerSeal,
} from './wizardsTowerLayout';

registerWorldOfDarknessSegments();

type Cell = { col: number; row: number };

const MISSIONS = { east: WIZARDS_TOWER, west: WIZARDS_TOWER_WEST };
const HALVES: readonly WizardsTowerHalf[] = ['east', 'west'];

const key = (c: Cell) => `${c.col},${c.row}`;
const isOpen = (grid: TerrainGrid, c: Cell) =>
    c.col >= 0 && c.row >= 0 && c.col < grid.width && c.row < grid.height && TERRAIN_PROPERTIES[grid.get(c.col, c.row)].passable;

function allCells(grid: TerrainGrid): Cell[] {
    return Array.from({ length: grid.width * grid.height }, (_, i) => ({ col: i % grid.width, row: Math.floor(i / grid.width) }));
}

/** Cells walkable from `from` (4-neighbour). */
function reachable(grid: TerrainGrid, from: Cell): Set<string> {
    const seen = new Set<string>([key(from)]);
    const queue: Cell[] = [from];
    for (let i = 0; i < queue.length; i++) {
        const { col, row } = queue[i]!;
        for (const next of [{ col: col + 1, row }, { col: col - 1, row }, { col, row: row + 1 }, { col, row: row - 1 }]) {
            if (!isOpen(grid, next) || seen.has(key(next))) continue;
            seen.add(key(next));
            queue.push(next);
        }
    }
    return seen;
}

describe("wizard's tower layout", () => {
    it.each(HALVES)('%s half: every open cell is reachable from the entry and none is in the far half', (half) => {
        const mission = MISSIONS[half];
        const grid = mission.createTerrain();
        const open = allCells(grid).filter((c) => isOpen(grid, c));
        const walk = reachable(grid, mission.entryCell);
        expect(open.filter((c) => !walk.has(key(c)))).toEqual([]);
        const middle = grid.width / 2;
        expect(open.filter((c) => (half === 'east' ? c.col < middle : c.col >= middle))).toEqual([]);
    });

    it.each([
        ['east', [WT_FAMILIAR_CELLS.east, WT_BINDING_SEAL_CELL, ...WT_CRUCIBLE_BRACE_CELLS, ...WT_LAB_RAM_CRYSTAL_CELLS, ...WT_BINDING_NOVA_CRYSTAL_CELLS]],
        ['west', [WT_FAMILIAR_CELLS.west, WT_LIBRARY_SEAL_CELL, ...WT_RUNE_CELLS]],
    ] as const)('%s half: named cells stand on open ground', (half, cells) => {
        const grid = MISSIONS[half].createTerrain();
        expect(cells.filter((c) => !isOpen(grid, c))).toEqual([]);
    });

    it('the whole library gap is open, and the pool seals stand in water', () => {
        const west = WIZARDS_TOWER_WEST.createTerrain();
        for (let row = WT_LIBRARY_GAP.row; row < WT_LIBRARY_GAP.row + WT_LIBRARY_GAP.height; row++) {
            for (let col = WT_LIBRARY_GAP.col; col < WT_LIBRARY_GAP.col + WT_LIBRARY_GAP.width; col++) {
                expect(isOpen(west, { col, row }), `${col},${row}`).toBe(true);
            }
        }
        expect(west.get(WT_STUDY_SEAL_CELL.col, WT_STUDY_SEAL_CELL.row)).toBe(TerrainType.Water);
        const east = WIZARDS_TOWER.createTerrain();
        expect(east.get(WT_LAB_SEAL_CELL.col, WT_LAB_SEAL_CELL.row)).toBe(TerrainType.Water);
    });

    it('runes are at least 4 tiles apart', () => {
        for (let i = 0; i < WT_RUNE_CELLS.length; i++) {
            for (let j = i + 1; j < WT_RUNE_CELLS.length; j++) {
                const a = WT_RUNE_CELLS[i]!;
                const b = WT_RUNE_CELLS[j]!;
                expect(Math.hypot(a.col - b.col, a.row - b.row), `${i} / ${j}`).toBeGreaterThanOrEqual(4);
            }
        }
    });

    it.each(HALVES)('%s half: the heart of the circle is sealed floor', (half) => {
        const grid = MISSIONS[half].createTerrain();
        const cells = sealedHeartCells(half);
        expect(cells.length).toBeGreaterThan(0);
        for (const c of cells) expect(grid.get(c.col, c.row), key(c)).toBe(TerrainType.SealedFloor);
    });

    it.each([
        ['lab', 'east'],
        ['binding', 'east'],
        ['library', 'west'],
        ['study', 'west'],
    ] as const satisfies readonly (readonly [WizardsTowerSeal, WizardsTowerHalf])[])(
        'the %s channel is shallow water on the %s mission map',
        (seal, half) => {
            const grid = MISSIONS[half].createTerrain();
            const cells = channelCells(seal);
            expect(cells.length).toBeGreaterThan(0);
            for (const c of cells) expect(grid.get(c.col, c.row), key(c)).toBe(TerrainType.ShallowWater);
        },
    );
});
