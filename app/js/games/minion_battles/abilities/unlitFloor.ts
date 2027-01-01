/** Floor without light, for attacks that hit everybody who is not standing in some. */

import type { CellArea } from '../game/directors/gate/gateDirector';
import type { EngineContext } from '../game/EngineContext';
import type { GridCell } from '../terrain/playerMovePath';
import { onlyFloor } from './tilePatterns';

/**
 * Walkable cells of `area` whose light is below `belowLight` right now. Pitch dark counts as no light (the light
 * system already answers 0 there). None in a battle without light.
 */
export function unlitFloorCells(engine: EngineContext, area: CellArea, belowLight: number): GridCell[] {
    const cells: GridCell[] = [];
    for (let row = area.row; row < area.row + area.rows; row++) {
        for (let col = area.col; col < area.col + area.cols; col++) cells.push({ col, row });
    }
    return onlyFloor(engine, cells).filter(({ col, row }) => {
        const light = engine.getLightAt(col, row);
        return light !== null && light < belowLight;
    });
}
