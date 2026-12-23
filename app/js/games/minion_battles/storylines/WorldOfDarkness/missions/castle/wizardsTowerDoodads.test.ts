/**
 * The Wizard's Tower furnishings never mislead: what looks solid stands on blocked ground, what lies on open
 * floor is flat, and loose clutter stays off the tiles the player has to read.
 */

import { describe, expect, it } from 'vitest';
import { doodadCells } from '../../../../game/managers/DoodadManager';
import { getDoodadDef } from '../../../../game/doodads/doodadDefs';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../../terrain/TerrainType';
import { registerWorldOfDarknessSegments } from '../../registerSegments';
import { WIZARDS_TOWER } from '../023_wizards_tower';
import { WIZARDS_TOWER_WEST } from '../029_wizards_tower_west';
import {
    WT_BINDING_NOVA_CRYSTAL_CELLS,
    WT_BINDING_SEAL_CELL,
    WT_CRUCIBLE_BRACE_CELLS,
    WT_LAB_RAM_CRYSTAL_CELLS,
    WT_LAB_SEAL_CELL,
    WT_LIBRARY_GAP,
    WT_LIBRARY_SEAL_CELL,
    WT_RUNE_CELLS,
    WT_STUDY_SEAL_CELL,
} from './wizardsTowerLayout';

registerWorldOfDarknessSegments();

/** Markings, rugs and litter: fine to walk over. Everything else looks solid. */
const FLAT = new Set([
    'GreatCircle', 'BindingCircle', 'ChalkCircle', 'OrreryInlay', 'ScryingRim', 'CrucibleRim', 'GreenVat', 'AmberVat', 'ArcaneRug',
    'ScorchMark', 'ClawMarks', 'BrokenGlass', 'LoosePages', 'FallenBooks', 'CandleCluster', 'CopperPipe',
]);
const LITTER = new Set(['BrokenGlass', 'LoosePages', 'FallenBooks', 'CandleCluster', 'CopperPipe']);

/** Would float or wash away. */
const DRY_ONLY = new Set([...LITTER, 'ScorchMark', 'ClawMarks', 'ChalkCircle', 'OrreryInlay', 'ArcaneRug']);

const READABLE = {
    east: [WT_LAB_SEAL_CELL, WT_BINDING_SEAL_CELL, ...WT_CRUCIBLE_BRACE_CELLS, ...WT_LAB_RAM_CRYSTAL_CELLS, ...WT_BINDING_NOVA_CRYSTAL_CELLS],
    west: [WT_LIBRARY_SEAL_CELL, WT_STUDY_SEAL_CELL, ...WT_RUNE_CELLS],
};

describe.each([
    ['east', WIZARDS_TOWER],
    ['west', WIZARDS_TOWER_WEST],
] as const)("wizard's tower doodads, %s half", (half, mission) => {
    const grid = mission.createTerrain();
    const placed = (mission.doodads ?? []).map((d) => {
        const def = getDoodadDef(d.defId);
        expect(def, d.defId).toBeDefined();
        return { ...d, cells: doodadCells(d, def!) };
    });
    const passable = (col: number, row: number) => TERRAIN_PROPERTIES[grid.get(col, row)].passable;

    it('solid-looking pieces stand on blocked cells and litter on open floor', () => {
        const wrong = placed.filter(
            (d) =>
                (!FLAT.has(d.defId) && d.cells.some(([c, r]) => passable(c, r))) ||
                (LITTER.has(d.defId) && d.cells.some(([c, r]) => !passable(c, r))),
        );
        expect(wrong.map((d) => `${d.defId} ${d.col},${d.row}`)).toEqual([]);
    });

    it('nothing lies in the water that would float or wash away', () => {
        const wet = placed.filter((d) => DRY_ONLY.has(d.defId) && d.cells.some(([c, r]) => grid.get(c, r) === TerrainType.ShallowWater));
        expect(wet.map((d) => `${d.defId} ${d.col},${d.row}`)).toEqual([]);
    });

    it('litter stays off seals, braces, runes and crystal squares', () => {
        const { col, row, width, height } = WT_LIBRARY_GAP;
        const wrong = placed.filter(
            (d) =>
                LITTER.has(d.defId) &&
                (READABLE[half].some((c) => c.col === d.col && c.row === d.row) ||
                    (half === 'west' && d.col >= col && d.col < col + width && d.row >= row && d.row < row + height)),
        );
        expect(wrong.map((d) => `${d.defId} ${d.col},${d.row}`)).toEqual([]);
    });
});
