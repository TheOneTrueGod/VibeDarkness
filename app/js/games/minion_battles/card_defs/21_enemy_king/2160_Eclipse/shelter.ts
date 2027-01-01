/** Eclipse and the light: which floor is dark enough to be struck, and whether every hero can get to some that is not. */

import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import type { Point } from '../../../abilities/strikeShapes';
import { unlitFloorCells } from '../../../abilities/unlitFloor';
import { findNightfallState } from '../../../game/arenas/nightfallView';
import { cellCentre } from '../../../game/boardPieces/boardView';
import type { CellArea } from '../../../game/directors/gate/gateDirector';
import type { EngineContext } from '../../../game/EngineContext';
import { computeLightGrid, type LightObstacles } from '../../../game/LightGrid';
import type { AIContext, AILightSource } from '../../../game/units/unitAI/types';
import type { Unit } from '../../../game/units/Unit';
import { getNavProfileForUnit } from '../../../pathfinding/navProfile';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { TerrainManager } from '../../../terrain/TerrainManager';
import type { GridCell } from '../../../terrain/playerMovePath';
import { livingHeroes } from '../../gaolerAttacks/aim';
import { KING_ECLIPSE } from '../kingConstants';

/** How closely a hero's way is followed when it is measured. */
const WAY_STEP_PX = 10;

/** The floor round the heroes that is struck if it comes down `secondsLeft` from now. */
export function eclipsedFloor(engine: AbilityEngineContext, caster: Unit, secondsLeft: number): GridCell[] {
    const battle = engine as EngineContext;
    const area = floorRoundHeroes(battle, caster);
    if (!area || !battle.lightLevelEnabled) return [];
    return unlitFloorCells(lightAsItIs(battle, secondsLeft), area, KING_ECLIPSE.safeLight);
}

/** Whatever is behind the dark edge is in here too, or the dark would be a place to hide. */
function floorRoundHeroes({ units, terrainManager }: EngineContext, caster: Unit): CellArea | null {
    const heroes = livingHeroes({ units }, caster);
    const grid = terrainManager?.grid;
    if (!grid || heroes.length === 0) return null;
    const cols = heroes.map((h) => Math.floor(h.x / CELL_SIZE));
    const rows = heroes.map((h) => Math.floor(h.y / CELL_SIZE));
    const { aroundTiles } = KING_ECLIPSE;
    const col = Math.max(0, Math.min(...cols) - aroundTiles);
    const row = Math.max(0, Math.min(...rows) - aroundTiles);
    return {
        col,
        row,
        cols: Math.min(grid.width - 1, Math.max(...cols) + aroundTiles) - col + 1,
        rows: Math.min(grid.height - 1, Math.max(...rows) + aroundTiles) - row + 1,
    };
}

/**
 * The battle with its light worked out from where every source is now. `getLightAt` on the engine follows slowly, tiles
 * behind a light that swings, and it is where the light is that has to be safe. A crystal the dark will have drunk
 * before Eclipse comes down gives none any more.
 */
function lightAsItIs(engine: EngineContext, secondsLeft: number): EngineContext {
    const { terrainManager } = engine;
    const { width, height } = terrainManager!.grid;
    const night = findNightfallState(engine);
    const dying = night?.feeding && night.feeding.endsAt - night.clock <= secondsLeft ? night.feeding : null;
    const sources = engine.getAllLightSources().filter((s) => !dying || s.col !== dying.col || s.row !== dying.row);
    const occlusion = (engine as { getLightOcclusion?(): LightObstacles | undefined }).getLightOcclusion?.();
    const light = computeLightGrid(engine.globalLightLevel, width, height, sources, occlusion);
    // All that `unlitFloorCells` asks for.
    const asked: Pick<EngineContext, 'terrainManager' | 'getLightAt'> = {
        terrainManager,
        getLightAt: (col, row) => light[row]?.[col] ?? null,
    };
    return asked as EngineContext;
}

/** Can every living hero walk into the light of something, ahead of the dark edge, before it comes down? */
export function everyHeroCanReachLight(caster: Unit, context: AIContext): boolean {
    const edge = context.getDarkEdge?.() ?? null;
    const lights = context.getLightSources().filter((light) => {
        const { x, y } = cellCentre(light);
        return light.emission >= KING_ECLIPSE.safeLight && (!edge || (edge.axis === 'x' ? x : y) > edge.atPx);
    });
    const seconds = KING_ECLIPSE.windupSec - KING_ECLIPSE.spareSec;
    return livingHeroes({ units: context.getUnits() }, caster).every((hero) =>
        lights.some((light) => canWalkInto(hero, light, hero.speed * seconds, context)),
    );
}

/** How far from its middle a light still gives `safeLight` (px): full out to its radius, then one less with every tile. */
function shelterRadius({ radius, emission }: AILightSource): number {
    return (radius + emission - KING_ECLIPSE.safeLight) * CELL_SIZE;
}

function canWalkInto(hero: Unit, light: AILightSource, budgetPx: number, context: AIContext): boolean {
    const middle = cellCentre(light);
    const shelter = shelterRadius(light);
    const straight = Math.hypot(hero.x - middle.x, hero.y - middle.y) - shelter;
    if (straight <= 0) return true;
    if (straight > budgetPx) return false;
    const way = wayTo(hero, light, context);
    if (!way) return false;
    let walked = 0;
    let at: Point = hero;
    for (const next of way) {
        const length = Math.hypot(next.x - at.x, next.y - at.y);
        for (let on = 0; on < length; on += WAY_STEP_PX) {
            const share = on / length;
            const x = at.x + (next.x - at.x) * share;
            const y = at.y + (next.y - at.y) * share;
            if (Math.hypot(x - middle.x, y - middle.y) <= shelter) return walked + on <= budgetPx;
        }
        walked += length;
        if (walked > budgetPx) return false;
        at = next;
    }
    return Math.hypot(at.x - middle.x, at.y - middle.y) <= shelter;
}

/** The way a hero walks to a light, or to the open floor nearest to it: crystals stand in walls. */
function wayTo(hero: Unit, light: GridCell, context: AIContext): Point[] | null {
    // The engine hands over all of it, the AI's own type names only a part.
    const query = (context.terrainManager as TerrainManager | null)?.pathQuery;
    if (!query) return [cellCentre(light)];
    return query.findPath(hero.x, hero.y, light.col, light.row, getNavProfileForUnit(hero), 0)?.map(cellCentre) ?? null;
}
