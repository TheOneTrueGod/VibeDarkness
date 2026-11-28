/**
 * Carried lights: item-granted lights (`ItemDef.carriedLight`) that follow the wearer for the whole battle.
 *
 * Spawned once when a player unit is created (not on checkpoint load: the light source is serialized).
 * They are ownerless (no owner/team fields), so `findDeployables` / Devour Light never consume them,
 * and they go out when the wearer dies (`LightSource.extinguishWithFollowedUnit`).
 */

import { getItemDef } from '../../character_defs/items';
import type { Unit } from '../units/Unit';
import { LightSource } from './LightSource';

/** Rounds a carried light lasts; `noDecay` keeps it at full strength until then (effectively a whole battle). */
const CARRIED_LIGHT_ROUNDS_TOTAL = 9999;

export function spawnCarriedLightsFromEquipment(
    engine: { addLightSource(ls: LightSource): void; roundNumber?: number },
    unit: Unit,
    equippedIds: string[],
): LightSource[] {
    const spawned: LightSource[] = [];
    for (const itemId of equippedIds) {
        const carried = getItemDef(itemId)?.carriedLight;
        if (!carried) continue;
        const ls = new LightSource({
            x: unit.x,
            y: unit.y,
            lightAmount: carried.lightAmount,
            radius: carried.radius,
            lightType: carried.lightType,
            followUnitId: unit.id,
            extinguishWithFollowedUnit: true,
            decay: {
                roundCreated: engine.roundNumber ?? 1,
                initialLightAmount: carried.lightAmount,
                initialRadius: carried.radius,
                roundsTotal: CARRIED_LIGHT_ROUNDS_TOTAL,
                noDecay: true,
            },
        });
        engine.addLightSource(ls);
        spawned.push(ls);
    }
    return spawned;
}
