/**
 * ClearHostileTerrain - the cast destroys ground and air effects that are hostile to its caster
 * (`isTerrainEffectHostileTo`) as it passes over them. Friendly and harmless effects, `clearResistant`
 * effects and the floor layer are left alone.
 *
 * `cells` picks the tiles each tick from the caster and where it stood last tick:
 *  - `hostileClearAround(radiusFn)`: tiles whose centre is within the radius, plus the caster's own.
 *  - `hostileClearAheadOfMovement(opts)`: tiles the caster's centre crossed this tick and will cross over
 *    the next `aheadBodyLengths`, plus the tiles under its two wings (`dashWingRects`). A tick without
 *    movement clears nothing.
 *
 * Put a movement-following one on the same window as the movement, listed after it (like `DashWings`).
 * Ability behaviours run before the tick's tile transitions, so a tile is cleared before the mover
 * is judged to have entered it.
 */

import type { Unit } from '../../game/units/Unit';
import { rasterizeArea } from '../../game/TerrainLayerManager';
import { isTerrainEffectHostileTo } from '../../game/terrainEffects/hostileEffects';
import { TERRAIN_CLEARS, clearTerrainEffects } from '../../game/terrainEffects/terrainClearing';
import { cellsInOrientedRect } from '../../hitboxes/OrientedRectHitbox';
import { worldToTile, type TileCoord } from '../tileAreaHelpers';
import type { CastBehaviour, CastBehaviourSetupContext, CastBehaviourTickContext } from '../castBehaviourTypes';
import { dashWingRects, type DashWingsOptions } from './DashWingsBehaviour';

type Point = { x: number; y: number };

export type HostileClearCells = (caster: Unit, from: Point) => TileCoord[];

/** Spacing (px) of the samples along the movement line; fine enough not to skip a clipped corner. */
const PATH_SAMPLE_PX = 1;
/** Caster movement (px) below which a tick counts as standing still. */
const MIN_CASTER_MOVE_PX = 1e-3;

export function hostileClearAround(radiusPx: (caster: Unit) => number): HostileClearCells {
    return (caster) => [
        worldToTile(caster.x, caster.y),
        ...rasterizeArea({ type: 'circle', x: caster.x, y: caster.y, radiusPx: radiusPx(caster) }),
    ];
}

export interface HostileClearAheadOptions extends Pick<DashWingsOptions, 'lengthBodyLengths' | 'widthBodyLengths'> {
    /** How far beyond the caster's centre the path is cleared, in caster body lengths (diameters). */
    aheadBodyLengths: number;
}

export function hostileClearAheadOfMovement(opts: HostileClearAheadOptions): HostileClearCells {
    return (caster, from) => {
        const dx = caster.x - from.x;
        const dy = caster.y - from.y;
        const moved = Math.hypot(dx, dy);
        if (moved <= MIN_CASTER_MOVE_PX) return [];
        const headingX = dx / moved;
        const headingY = dy / moved;
        const length = moved + opts.aheadBodyLengths * 2 * caster.radius;
        const cells: TileCoord[] = [];
        for (let along = 0; along < length; along += PATH_SAMPLE_PX) {
            cells.push(worldToTile(from.x + headingX * along, from.y + headingY * along));
        }
        cells.push(worldToTile(from.x + headingX * length, from.y + headingY * length));
        for (const wing of dashWingRects(caster, headingX, headingY, opts)) cells.push(...cellsInOrientedRect(wing));
        return cells;
    };
}

export class ClearHostileTerrainBehaviour implements CastBehaviour {
    constructor(readonly cells: HostileClearCells) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        ctx.setBehaviourPayload({ x: ctx.caster.x, y: ctx.caster.y } satisfies Point);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const { caster, engine } = ctx;
        const from = (ctx.behaviourPayload as Point | undefined) ?? { x: caster.x, y: caster.y };
        ctx.setBehaviourPayload({ x: caster.x, y: caster.y } satisfies Point);
        const terrainLayers = engine.terrainLayers;
        if (!terrainLayers) return;
        const cells = this.cells(caster, from);
        if (cells.length === 0) return;
        clearTerrainEffects(
            { terrainLayers, eventBus: engine.eventBus },
            cells,
            TERRAIN_CLEARS.blast,
            { unitId: caster.id, abilityId: ctx.abilityId },
            (record) => isTerrainEffectHostileTo(record, caster),
        );
    }
}
