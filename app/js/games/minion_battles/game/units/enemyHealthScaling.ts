/**
 * Player-count health scaling for one enemy character. Every place that scales an enemy's health goes
 * through here, so a def with `fixedHealth` is honoured everywhere. Kept apart from
 * `constants/enemyConstants.ts`, which `unitDef.ts` imports.
 */

import { getEnemyHealthMultiplier } from '../../constants/enemyConstants';
import { getUnitDefEntry, type UnitDefId } from './unit_defs/unitDef';

/** Health multiplier for an enemy `characterId`: 1 when its health is fixed, else the player-count multiplier. */
export function enemyHealthMultiplierFor(characterId: string, playerCount: number): number {
    if (getUnitDefEntry(characterId as UnitDefId)?.fixedHealth) return 1;
    return getEnemyHealthMultiplier(playerCount);
}
