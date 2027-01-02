/** Every tick: the surges that lie on the floor hit whoever stands in them and wear down stone in their way, and those that have flowed away go. */

import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { hitWithLaneSurge } from '../../abilities/laneSurgeHits';
import { wearRockInLanes } from '../../abilities/laneSurgeRock';
import { liveLanes, type LaneSurgeField } from './laneSurgeField';

export function tickLaneSurges(engine: AbilityEngineContext, field: LaneSurgeField): void {
    if (field.isEmpty()) return;
    const now = engine.gameTime;
    for (const surge of field.list()) {
        const age = now - surge.startedAt;
        surge.live = liveLanes(surge, age);
        hitWithLaneSurge(engine, surge, surge, surge.live, {
            hasStruck: (unitId) => surge.struckIds.includes(unitId),
            lastHitAt: (unitId) => field.getLastHitAt(surge, unitId),
            record: (unitId) => field.recordHit(surge, unitId, now),
        });
        if (!surge.breaksRock) continue;
        wearRockInLanes(engine, surge.casterId, surge, surge.wornSec ?? 0, age);
        surge.wornSec = age;
    }
    field.expire(now);
}
