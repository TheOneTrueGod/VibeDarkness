import { describe, expect, it } from 'vitest';
import { getDoodadDef, PEW_DOODAD_ID, PEW_END_NORTH_DOODAD_ID, PEW_END_SOUTH_DOODAD_ID } from './doodadDefs';
import { pewDoodads } from './pew';

describe('pewDoodads', () => {
    it('lays one slice per row down the column, open at both ends by default', () => {
        const pew = pewDoodads(4, 6, 8);
        expect(pew.map((d) => [d.col, d.row])).toEqual([[4, 6], [4, 7], [4, 8]]);
        expect(pew.every((d) => d.defId === PEW_DOODAD_ID)).toBe(true);
    });

    it('caps only the ends asked for', () => {
        expect(pewDoodads(4, 6, 8, { south: true }).map((d) => d.defId)).toEqual([PEW_DOODAD_ID, PEW_DOODAD_ID, PEW_END_SOUTH_DOODAD_ID]);
        expect(pewDoodads(4, 12, 14, { north: true }).map((d) => d.defId)).toEqual([PEW_END_NORTH_DOODAD_ID, PEW_DOODAD_ID, PEW_DOODAD_ID]);
    });

    it('uses known doodad defs', () => {
        for (const id of [PEW_DOODAD_ID, PEW_END_NORTH_DOODAD_ID, PEW_END_SOUTH_DOODAD_ID]) expect(getDoodadDef(id), id).toBeDefined();
    });
});
