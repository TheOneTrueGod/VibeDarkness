/**
 * DoodadManager - the map doodads in play (see `game/doodads/doodadDefs.ts`).
 *
 * A doodad tied to its tiles keeps the terrain it was placed on (`anchors`, one per covered cell,
 * row-major). Every tick `tick()` compares those cells with the live terrain and drops any doodad
 * whose ground has changed, for good (it does not come back if the terrain is later restored).
 * Doodads are serialized in checkpoints, so a removed one stays removed after a restore.
 */

import type { EngineContext } from '../EngineContext';
import type { TerrainType } from '../../terrain/TerrainType';
import { getDoodadDef } from '../doodads/doodadDefs';

export interface Doodad {
    id: string;
    defId: string;
    /** Top-left covered cell (mission grid). */
    col: number;
    row: number;
    /** Terrain of each covered cell at placement (row-major); absent when not tied to its tiles. */
    anchors?: TerrainType[];
}

/** Where a doodad goes: its def, top-left cell and, optionally, whether it is tied to its tiles. */
export interface DoodadPlacement {
    defId: string;
    col: number;
    row: number;
    /** Override the def's `tiedToTerrain`. */
    tiedToTerrain?: boolean;
}

type TerrainAt = (col: number, row: number) => TerrainType;

export class DoodadManager {
    doodads: Doodad[] = [];

    constructor(private readonly ctx: Pick<EngineContext, 'terrainManager'>) {}

    private terrainAt(): TerrainAt | null {
        const tm = this.ctx.terrainManager;
        return tm ? (col, row) => tm.getEffectiveTerrainType(col, row) : null;
    }

    /** Places a doodad; a tied one records the terrain now under its cells. Unknown defs are ignored. */
    addDoodad(placement: DoodadPlacement): Doodad | null {
        const def = getDoodadDef(placement.defId);
        if (!def) return null;
        const doodad: Doodad = {
            id: `doodad_${placement.defId}_${placement.col}_${placement.row}`,
            defId: placement.defId,
            col: placement.col,
            row: placement.row,
        };
        const terrainAt = this.terrainAt();
        if ((placement.tiedToTerrain ?? def.tiedToTerrain) && terrainAt) {
            doodad.anchors = footprint(doodad, def.cols, def.rows).map(([c, r]) => terrainAt(c, r));
        }
        this.doodads.push(doodad);
        return doodad;
    }

    /** Drops every tied doodad whose ground has changed since it was placed. */
    tick(): void {
        const terrainAt = this.terrainAt();
        if (!terrainAt || this.doodads.length === 0) return;
        this.doodads = this.doodads.filter((d) => {
            if (!d.anchors) return true;
            const def = getDoodadDef(d.defId);
            if (!def) return false;
            return footprint(d, def.cols, def.rows).every(([c, r], i) => terrainAt(c, r) === d.anchors![i]);
        });
    }

    toJSON(): Doodad[] {
        return this.doodads.map((d) => ({ ...d, ...(d.anchors ? { anchors: [...d.anchors] } : {}) }));
    }

    restoreFromJSON(data: readonly Doodad[]): void {
        this.doodads = data.map((d) => ({ ...d, ...(d.anchors ? { anchors: [...d.anchors] } : {}) }));
    }
}

/** Covered cells of a doodad, row-major. */
function footprint(d: { col: number; row: number }, cols: number, rows: number): [number, number][] {
    const cells: [number, number][] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([d.col + c, d.row + r]);
    return cells;
}
