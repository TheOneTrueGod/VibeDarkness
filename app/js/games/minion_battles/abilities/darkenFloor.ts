/** Floor that a strike leaves dark behind it: pitch dark for a while, and a thin dark that stays until DayLight. */

import type { EngineContext } from '../game/EngineContext';
import { CELL_SIZE } from '../terrain/TerrainGrid';
import type { GridCell } from '../terrain/playerMovePath';
import { isInStrikeShape, strikeShapeOutlines, type StrikeShape } from './strikeShapes';
import { tileCentre } from './tileAreaHelpers';
import { onlyFloor, tilesToCells } from './tilePatterns';

export interface DarkFloor {
    /** No light at all for this long (world seconds, `engine.addPitchDark`). */
    pitchDarkSec: number;
    /**
     * Tile darkness that stays (`engine.addTileDarkness`). A tile is topped up to this, so taking the same floor again
     * and again does not bury it.
     */
    tileDarkness: number;
    /** Only tiles whose middle is this far inside the shape. Default 0. Tile shapes take all of their tiles. */
    rimPx?: number;
}

/** The tiles whose middle lies in the shape, `rimPx` or more inside its edge. */
export function cellsUnderShape(shape: StrikeShape, rimPx = 0): GridCell[] {
    if (shape.kind === 'tiles') return tilesToCells(shape);
    const points = strikeShapeOutlines(shape).flat();
    const cell = (values: number[], pick: (...v: number[]) => number): number => Math.floor(pick(...values) / CELL_SIZE);
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const cells: GridCell[] = [];
    for (let row = cell(ys, Math.min); row <= cell(ys, Math.max); row++) {
        for (let col = cell(xs, Math.min); col <= cell(xs, Math.max); col++) {
            const { x, y } = tileCentre({ col, row });
            if (isInStrikeShape(shape, x, y, -rimPx)) cells.push({ col, row });
        }
    }
    return cells;
}

/** Leave the floor under `shapes` dark. Walls stay as they are. */
export function darkenFloor(
    engine: EngineContext,
    shapes: readonly StrikeShape[],
    { pitchDarkSec, tileDarkness, rimPx }: DarkFloor,
    source?: { unitId?: string; abilityId?: string },
): void {
    const byKey = new Map(shapes.flatMap((s) => cellsUnderShape(s, rimPx)).map((c) => [`${c.col},${c.row}`, c]));
    const cells = onlyFloor(engine, [...byKey.values()]);
    engine.addPitchDark(cells, pitchDarkSec);
    for (const { col, row } of cells) {
        // Zero or less is ignored: the tile is as dark as that already.
        engine.addTileDarkness(col, row, tileDarkness - engine.getTileDarkness(col, row), source);
    }
}
