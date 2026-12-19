/**
 * Behaviour hooks of the lanternite component (see `units/components/unitComponentHooks.ts`).
 * State and serialization live in `units/components/lanterniteComponent.ts`.
 */

import type { UnitComponentHooks } from '../units/components/unitComponentHooks';
import { isLanterniteCreature } from '../units/components/lanterniteComponent';
import { processLanterniteNests } from './lanterniteNestTick';
import { processLanternitePulseMilestone, removeLanterniteLightSources } from './lanternitePulse';

export const LANTERNITE_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        processLanterniteNests({
            gameTime: ctx.gameTime,
            dt: ctx.dt,
            units: ctx.units,
            eventBus: ctx.eventBus,
            addUnit: (u, src) => ctx.addUnit(u, src),
            idSource: ctx.engine,
            mapPOIs: ctx.mapPOIs,
            mapNetwork: ctx.mapNetwork,
            lightLevelEnabled: ctx.lightLevelEnabled,
            addLightSource: (ls) => ctx.addLightSource(ls),
            lightSources: ctx.lightSources,
            addEffectEmitter: (em) => ctx.addEffectEmitter(em),
            generateRandomInteger: (min, max) => ctx.generateRandomInteger(min, max),
        });
    },

    onRoundMilestone(milestone, ctx) {
        processLanternitePulseMilestone(milestone, {
            units: ctx.units,
            lightLevelEnabled: ctx.lightLevelEnabled,
            eventBus: ctx.eventBus,
            addLightSource: (ls) => ctx.addLightSource(ls),
            lightSources: ctx.lightSources,
        });
    },

    onDeath(unit, ctx) {
        // Nests carry the component too; only the creature drops a torch.
        if (!isLanterniteCreature(unit)) return;
        removeLanterniteLightSources(unit.id, ctx.lightSources);
    },
};
