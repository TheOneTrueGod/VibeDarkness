/**
 * Player-count health scaling for one enemy character. Every place that scales an enemy's health goes
 * through here, so a def with `fixedHealth` or `healthPerPlayer` is honoured everywhere. Kept apart from
 * `constants/enemyConstants.ts`, which `unitDef.ts` imports.
 */

import { getEnemyHealthMultiplier } from '../../constants/enemyConstants';
import { getUnitDefEntry, type UnitDefId } from './unit_defs/unitDef';

/**
 * Health multiplier for an enemy `characterId`: 1 when its health is fixed, `(hp + healthPerPlayer * players) / hp`
 * for a def that names what each player adds, else the shared player-count multiplier.
 */
export function enemyHealthMultiplierFor(characterId: string, playerCount: number): number {
    const def = getUnitDefEntry(characterId as UnitDefId);
    if (def?.fixedHealth) return 1;
    if (def?.healthPerPlayer !== undefined && def.hp) return (def.hp + def.healthPerPlayer * playerCount) / def.hp;
    return getEnemyHealthMultiplier(playerCount);
}
