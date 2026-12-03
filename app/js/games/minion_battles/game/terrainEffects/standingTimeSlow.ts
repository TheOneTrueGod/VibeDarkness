/**
 * Def-driven time slow. A ground/air effect whose `TerrainEffectDef` has a `standingTimeSlow` block
 * applies that tempo debuff to matching units standing in a cell it owns. The debuff counts down on
 * world time. The same source id does not stack: a longer duration already on the unit is kept.
 */

import type { EventBus } from '../EventBus';
import type { TerrainLayerManager } from '../TerrainLayerManager';
import type { Unit } from '../units/Unit';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { applyTimeSlow } from '../../buffs/TimeDilationBuff';
import { getTerrainEffectDef } from './terrainEffectDefs';
import { unitMatchesStandingTargets } from './standingDamage';
import { isUnitAirborne } from './tileTransitions';

const LAYERS = ['ground', 'air'] as const;

export interface StandingTimeSlowEngine {
    terrainLayers: TerrainLayerManager;
    eventBus: EventBus;
    gameTime: number;
    roundNumber: number;
}

/** Refresh this unit's standing time slows for the cell it occupies. */
export function tickStandingTimeSlow(unit: Unit, engine: StandingTimeSlowEngine): void {
    if (!unit.active || !unit.isAlive()) return;
    const col = Math.floor(unit.x / CELL_SIZE);
    const row = Math.floor(unit.y / CELL_SIZE);
    for (const layer of LAYERS) {
        const effect = engine.terrainLayers.getEffectAt(layer, col, row);
        if (!effect) continue;
        const slow = getTerrainEffectDef(effect.effectType)?.standingTimeSlow;
        if (!slow) continue;
        if (layer === 'ground' && isUnitAirborne(unit)) continue;
        if (!unitMatchesStandingTargets(slow.affects, effect, unit)) continue;
        applyTimeSlow(unit, slow, engine.gameTime, engine.roundNumber, engine.eventBus);
    }
}
