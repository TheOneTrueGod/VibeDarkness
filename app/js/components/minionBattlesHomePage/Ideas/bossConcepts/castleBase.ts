/** The castle as it is painted today, for concept maps to redraw parts of. Segment addresses are world-grid ones. */
import { TerrainType } from '../../../../games/minion_battles/terrain/TerrainType';
import { stitchSegmentBlock, type TerrainArray } from '../../../../games/minion_battles/terrain/mapTools';
import { CASTLE_SEGMENTS } from '../../../../games/minion_battles/storylines/WorldOfDarkness/MapSegments/castle';
import { MAP_SEGMENT_61_48_CASTLE_COURTYARD } from '../../../../games/minion_battles/storylines/WorldOfDarkness/MapSegments/61_48_castle_courtyard';
import { MAP_SEGMENT_61_49_CASTLE_GATE } from '../../../../games/minion_battles/storylines/WorldOfDarkness/MapSegments/61_49_castle_gate';

export const SEGMENT = 22;

let byAddress: ReadonlyMap<string, TerrainArray> | null = null;

function segments(): ReadonlyMap<string, TerrainArray> {
    byAddress ??= new Map<string, TerrainArray>([
        ...CASTLE_SEGMENTS.map((s) => [`${s.gridCol}_${s.gridRow}`, s.terrain] as const),
        ['61_48', MAP_SEGMENT_61_48_CASTLE_COURTYARD],
        ['61_49', MAP_SEGMENT_61_49_CASTLE_GATE],
    ]);
    return byAddress;
}

/** `cols` x `rows` segments from (`col0`, `row0`), as one map. Addresses outside the castle are grass. */
export function castleBlock(col0: number, row0: number, cols: number, rows: number): TerrainArray {
    return stitchSegmentBlock(segments(), col0, row0, cols, rows, { segmentSize: SEGMENT, fill: TerrainType.Grass });
}

/** A copy of `base` with `patch` laid over it, its top-left cell at (`col`, `row`). */
export function overlay(base: TerrainArray, patch: TerrainArray, col: number, row: number): TerrainArray {
    const out = base.map((line) => [...line]);
    patch.forEach((line, r) => line.forEach((type, c) => {
        if (out[row + r]?.[col + c] !== undefined) out[row + r][col + c] = type;
    }));
    return out;
}

/** `terrain` inside a belt of `size` cells of `fill`. */
export function withBelt(terrain: TerrainArray, size: number, fill: TerrainType): TerrainArray {
    const cols = terrain[0].length + size * 2;
    const out: TerrainArray = Array.from({ length: terrain.length + size * 2 }, () => new Array<TerrainType>(cols).fill(fill));
    return overlay(out, terrain, size, size);
}
