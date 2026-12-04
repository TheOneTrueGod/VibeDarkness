import { computePassiveBonusesFromMaps } from '../../../../researchTrees/passiveBonuses';
import type { PassiveBonuses } from '../../../../researchTrees/types';
import { getItemDef } from './index';

/** Aggregate the `passiveBonus` of every equipped item into a passive bag (each item counted once). */
export function computeItemPassiveBonuses(equippedItemIds: readonly string[]): PassiveBonuses {
    const maps = [...new Set(equippedItemIds)]
        .map((id) => getItemDef(id)?.passiveBonus)
        .filter((m) => m != null);
    return computePassiveBonusesFromMaps(maps);
}
