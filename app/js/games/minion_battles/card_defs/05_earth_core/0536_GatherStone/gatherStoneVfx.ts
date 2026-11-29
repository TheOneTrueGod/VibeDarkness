/**
 * Gather Stone (0536) visual effects. Co-located with the ability; imports nothing
 * from `0536Ability.ts`. Deterministic geometry only (no Math.random).
 */

import { Effect } from '../../../game/effects/Effect';
import type { Unit } from '../../../game/units/Unit';
import type { TileCoord } from '../../../abilities/tileAreaHelpers';
import {
    GATHER_STONE_PREFIRE,
    GATHER_STONE_RING_RADIUS,
} from '../earthCoreConstants';

/** Rock resource palette (see `resources/Rock.ts`). */
const STONE_COLOR = 0x92400e;
/** Loose rubble / debris grey. */
const RUBBLE_COLOR = 0x9ca3af;

export interface GatherStoneVfxEngine {
    addEffect(effect: Effect): void;
    terrainManager?: {
        grid: { gridToWorld(col: number, row: number): { x: number; y: number } };
    } | null;
}

/** Windup "pull inward" ring at the caster. Mirrors `spawnGatherLightWindupRing`. */
export function spawnGatherStonePullRing(engine: GatherStoneVfxEngine, caster: Unit): void {
    engine.addEffect(new Effect({
        x: caster.x,
        y: caster.y,
        duration: GATHER_STONE_PREFIRE,
        effectType: 'Explosion',
        effectProperties: {
            direction: 'contract',
            shape: 'ring',
            color: STONE_COLOR,
            radius: GATHER_STONE_RING_RADIUS + caster.radius,
        },
    }));
}

/**
 * Per damaged rock tile: a dust/crack impact and a contracting stone ring. The chips flying into the caster
 * are the ability's `absorbBurst` rule (`game/effects/absorbBurst.ts`).
 */
export function spawnGatherStoneRockImpacts(
    engine: GatherStoneVfxEngine,
    _caster: Unit,
    damagedCells: readonly TileCoord[],
): void {
    const grid = engine.terrainManager?.grid;
    if (!grid) return;

    for (const cell of damagedCells) {
        const { x, y } = grid.gridToWorld(cell.col, cell.row);

        engine.addEffect(new Effect({
            x,
            y,
            duration: 0.3,
            effectType: 'TerrainImpact',
        }));
        engine.addEffect(new Effect({
            x,
            y,
            duration: 0.25,
            effectType: 'Explosion',
            effectProperties: {
                direction: 'contract',
                shape: 'ring',
                color: STONE_COLOR,
                radius: 18,
            },
        }));
    }
}

/** Grey debris burst on an enemy hit by the Grinding Debris research strike. */
export function spawnGatherStoneRubbleClash(
    engine: GatherStoneVfxEngine,
    x: number,
    y: number,
): void {
    engine.addEffect(new Effect({
        x,
        y,
        duration: 0.25,
        effectType: 'Explosion',
        effectProperties: {
            direction: 'contract',
            shape: 'ring',
            color: RUBBLE_COLOR,
            radius: 14,
        },
    }));
}
