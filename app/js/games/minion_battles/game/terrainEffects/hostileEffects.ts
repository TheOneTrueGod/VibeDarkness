/**
 * Whether a lingering ground/air effect works against a given unit. Read from the effect type's gameplay
 * def, so it follows the same targeting as the hazard itself: dark thorns are hostile to everyone but dark
 * creatures, brambles only to dark creatures, owner-team hazards (Miasma, Frozen Field) to the owner's
 * enemies. Effects with no harmful block are hostile to nobody.
 */

import type { TerrainEffectRecord } from '../TerrainLayerManager';
import type { Unit } from '../units/Unit';
import { unitMatchesStandingTargets } from './standingDamage';
import { getTerrainEffectDef } from './terrainEffectDefs';
import { unitIsHurtByThorns } from './thorns';

export function isTerrainEffectHostileTo(record: TerrainEffectRecord, unit: Unit): boolean {
    const def = getTerrainEffectDef(record.effectType);
    if (!def) return false;
    if (def.thorns && unitIsHurtByThorns(def.thorns, unit)) return true;
    if (def.standingDamage && unitMatchesStandingTargets(def.standingDamage.hurts, record, unit)) return true;
    return !!def.standingTimeSlow && unitMatchesStandingTargets(def.standingTimeSlow.affects, record, unit);
}
