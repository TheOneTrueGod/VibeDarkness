/** `departure` component hooks: fly each departing unit along its path and remove it when it arrives. */

import { removeUnitTag, UnitTag } from '../unitTag';
import { departureOf } from './departure';
import type { UnitComponentHooks } from './unitComponentHooks';

export const DEPARTURE_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        for (const unit of ctx.units) {
            const run = departureOf(unit);
            if (!run || !unit.isAlive()) continue;
            const { riseSec, flySec } = run.def;
            const flown = ctx.engine.tickTime - run.startedAtTickTime - riseSec;
            const t = flySec > 0 ? Math.min(1, Math.max(0, flown / flySec)) : flown >= 0 ? 1 : 0;
            // Picks up speed as it goes.
            const eased = t * t;
            unit.x = run.from.x + (run.to.x - run.from.x) * eased;
            unit.y = run.from.y + (run.to.y - run.from.y) * eased;
            if (t < 1) continue;
            for (const held of ctx.units) {
                if (run.heldUnitIds.includes(held.id)) removeUnitTag(held, UnitTag.Cutscene);
            }
            // Inactive with HP left: cleanup drops it without laying a corpse.
            unit.active = false;
            ctx.eventBus.emit('unit_departed', { unitId: unit.id });
        }
    },
};
