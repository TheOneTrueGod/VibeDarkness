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
    /** Clockwise turn of the drawing (and footprint); absent = 0. */
    rotation?: DoodadRotation;
    /** Fractional shift of the drawing, in cells (render only; tied cells stay whole). */
    offset?: DoodadOffset;
}

export type DoodadRotation = 0 | 90 | 180 | 270;
export interface DoodadOffset {
    cols: number;
    rows: number;
}

/** Accepts only 0/90/180/270 (also wrapped, e.g. -90 or 360); anything else is 0. */
export function normalizeDoodadRotation(value: unknown): DoodadRotation {
    if (typeof value !== 'number' || !Number.isFinite(value) || value % 90 !== 0) return 0;
    return (((value % 360) + 360) % 360) as DoodadRotation;
}

/** Where a doodad goes: its def, top-left cell and, optionally, whether it is tied to its tiles. */
export interface DoodadPlacement {
    defId: string;
    col: number;
    row: number;
    /** Override the def's `tiedToTerrain`. */
    tiedToTerrain?: boolean;
    /** Clockwise turn: 90 and 270 swap the footprint's cols and rows. */
    rotation?: DoodadRotation;
    /** Draw shifted by a fraction of a cell (e.g. a 2-wide runner centred on a 3-wide aisle). Tied cells are unchanged. */
    offset?: DoodadOffset;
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
        const rotation = normalizeDoodadRotation(placement.rotation);
        if (rotation !== 0) doodad.rotation = rotation;
        if (placement.offset && (placement.offset.cols !== 0 || placement.offset.rows !== 0)) {
            doodad.offset = { cols: placement.offset.cols, rows: placement.offset.rows };
        }
        const terrainAt = this.terrainAt();
        if ((placement.tiedToTerrain ?? def.tiedToTerrain) && terrainAt) {
            doodad.anchors = doodadCells(doodad, def).map(([c, r]) => terrainAt(c, r));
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
            return doodadCells(d, def).every(([c, r], i) => terrainAt(c, r) === d.anchors![i]);
        });
    }

    toJSON(): Doodad[] {
        return this.doodads.map(cloneDoodad);
    }

    restoreFromJSON(data: readonly Doodad[]): void {
        this.doodads = data.map(cloneDoodad);
    }
}

function cloneDoodad(d: Doodad): Doodad {
    return {
        ...d,
        ...(d.anchors ? { anchors: [...d.anchors] } : {}),
        ...(d.offset ? { offset: { ...d.offset } } : {}),
    };
}

/** Cells a doodad covers after rotation (cols and rows swap at 90 and 270). */
export function doodadFootprintSize(d: Pick<Doodad, 'rotation'>, def: { cols: number; rows: number }): { cols: number; rows: number } {
    const turned = d.rotation === 90 || d.rotation === 270;
    return turned ? { cols: def.rows, rows: def.cols } : { cols: def.cols, rows: def.rows };
}

/** Covered cells of a doodad (rotation applied), row-major from its top-left cell. */
export function doodadCells(
    d: Pick<Doodad, 'col' | 'row' | 'rotation'>,
    def: { cols: number; rows: number },
): [number, number][] {
    const size = doodadFootprintSize(d, def);
    const cells: [number, number][] = [];
    for (let r = 0; r < size.rows; r++) for (let c = 0; c < size.cols; c++) cells.push([d.col + c, d.row + r]);
    return cells;
}
