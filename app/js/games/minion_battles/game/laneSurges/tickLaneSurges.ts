/** Every tick: the surges that lie on the floor hit whoever stands in them, and those that have flowed away go. */

import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { hitWithLaneSurge } from '../../abilities/laneSurgeHits';
import { liveLanes, type LaneSurgeField } from './laneSurgeField';

export function tickLaneSurges(engine: AbilityEngineContext, field: LaneSurgeField): void {
    if (field.isEmpty()) return;
    const now = engine.gameTime;
    for (const surge of field.list()) {
        surge.live = liveLanes(surge, now - surge.startedAt);
        hitWithLaneSurge(engine, surge, surge, surge.live, {
            hasStruck: (unitId) => surge.struckIds.includes(unitId),
            lastHitAt: (unitId) => field.getLastHitAt(surge, unitId),
            record: (unitId) => field.recordHit(surge, unitId, now),
        });
    }
    field.expire(now);
}
