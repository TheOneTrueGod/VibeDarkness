import { describe, it, expect } from 'vitest';
import { DoodadManager } from './DoodadManager';
import { TerrainType } from '../../terrain/TerrainType';
import type { EngineContext } from '../EngineContext';

/** A 6x6 field of Grass with a 2x2 Brick hut at (2, 2); `set` changes a cell. */
function setup() {
    const cells = new Map<string, TerrainType>();
    for (const [c, r] of [[2, 2], [3, 2], [2, 3], [3, 3]]) cells.set(`${c},${r}`, TerrainType.Brick);
    const terrainManager = {
        getEffectiveTerrainType: (c: number, r: number) => cells.get(`${c},${r}`) ?? TerrainType.Grass,
    };
    const mgr = new DoodadManager({ terrainManager } as unknown as EngineContext);
    const set = (c: number, r: number, t: TerrainType) => cells.set(`${c},${r}`, t);
    return { mgr, set };
}

describe('DoodadManager', () => {
    it('a tied doodad stays while its tiles are unchanged and goes when any of them changes', () => {
        const { mgr, set } = setup();
        mgr.addDoodad({ defId: 'KennelCage', col: 2, row: 2 });
        mgr.tick();
        expect(mgr.doodads).toHaveLength(1);
        set(3, 3, TerrainType.Gravel); // one brick broken
        mgr.tick();
        expect(mgr.doodads).toEqual([]);
    });

    it('stays removed even if the terrain is put back', () => {
        const { mgr, set } = setup();
        mgr.addDoodad({ defId: 'KennelCage', col: 2, row: 2 });
        set(2, 2, TerrainType.Gravel);
        mgr.tick();
        set(2, 2, TerrainType.Brick);
        mgr.tick();
        expect(mgr.doodads).toEqual([]);
    });

    it('an untied placement ignores terrain changes', () => {
        const { mgr, set } = setup();
        mgr.addDoodad({ defId: 'KennelCage', col: 2, row: 2, tiedToTerrain: false });
        set(2, 2, TerrainType.Gravel);
        mgr.tick();
        expect(mgr.doodads).toHaveLength(1);
        expect(mgr.doodads[0]!.anchors).toBeUndefined();
    });

    it('ignores unknown defs, and round-trips through a checkpoint still watching its tiles', () => {
        const { mgr, set } = setup();
        expect(mgr.addDoodad({ defId: 'NoSuchDoodad', col: 0, row: 0 })).toBeNull();
        mgr.addDoodad({ defId: 'KennelCage', col: 2, row: 2 });
        const json = JSON.parse(JSON.stringify(mgr.toJSON()));
        const restored = setup();
        restored.mgr.restoreFromJSON(json);
        expect(restored.mgr.toJSON()).toEqual(json);
        restored.set(2, 3, TerrainType.Rock);
        restored.mgr.tick();
        expect(restored.mgr.doodads).toEqual([]);
        void set;
    });
});
