import { describe, expect, it } from 'vitest';
import { TerrainType } from '../../terrain/TerrainType';
import { DoodadManager, doodadCells, normalizeDoodadRotation } from '../managers/DoodadManager';
import { DOODAD_DEFS, HALL_RUNNER_DOODAD_ID } from './doodadDefs';

function makeManager(): DoodadManager {
    const terrainManager = { getEffectiveTerrainType: () => TerrainType.Grass };
    return new DoodadManager({ terrainManager } as never);
}

describe('doodad placement rotation and offset', () => {
    it('swaps the footprint of a 2x1 runner at 90 and 270, and keeps it at 0 and 180', () => {
        const def = DOODAD_DEFS[HALL_RUNNER_DOODAD_ID];
        expect(doodadCells({ col: 3, row: 4, rotation: 0 }, def)).toEqual([[3, 4], [4, 4]]);
        expect(doodadCells({ col: 3, row: 4, rotation: 180 }, def)).toEqual([[3, 4], [4, 4]]);
        expect(doodadCells({ col: 3, row: 4, rotation: 90 }, def)).toEqual([[3, 4], [3, 5]]);
        expect(doodadCells({ col: 3, row: 4, rotation: 270 }, def)).toEqual([[3, 4], [3, 5]]);
    });

    it('records one anchor per rotated cell', () => {
        const m = makeManager();
        const d = m.addDoodad({ defId: HALL_RUNNER_DOODAD_ID, col: 3, row: 4, rotation: 90 });
        expect(d?.rotation).toBe(90);
        expect(d?.anchors).toHaveLength(2);
    });

    it('leaves tied cells unchanged by an offset', () => {
        const m = makeManager();
        const plain = m.addDoodad({ defId: HALL_RUNNER_DOODAD_ID, col: 3, row: 4, rotation: 90 })!;
        const shifted = m.addDoodad({ defId: HALL_RUNNER_DOODAD_ID, col: 3, row: 4, rotation: 90, offset: { cols: 0.5, rows: 0 } })!;
        const def = DOODAD_DEFS[HALL_RUNNER_DOODAD_ID];
        expect(doodadCells(shifted, def)).toEqual(doodadCells(plain, def));
        expect(shifted.anchors).toEqual(plain.anchors);
        expect(shifted.offset).toEqual({ cols: 0.5, rows: 0 });
    });

    it('normalises wrapped rotations and rejects the rest', () => {
        expect(normalizeDoodadRotation(-90)).toBe(270);
        expect(normalizeDoodadRotation(360)).toBe(0);
        expect(normalizeDoodadRotation(45)).toBe(0);
        expect(normalizeDoodadRotation('90')).toBe(0);
        expect(normalizeDoodadRotation(undefined)).toBe(0);
    });

    it('round-trips rotation and offset through a checkpoint', () => {
        const m = makeManager();
        m.addDoodad({ defId: HALL_RUNNER_DOODAD_ID, col: 1, row: 1, rotation: 270, offset: { cols: 0, rows: 0.5 } });
        const copy = makeManager();
        copy.restoreFromJSON(m.toJSON());
        expect(copy.doodads[0].rotation).toBe(270);
        expect(copy.doodads[0].offset).toEqual({ cols: 0, rows: 0.5 });
    });
});
