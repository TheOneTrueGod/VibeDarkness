/**
 * `forceCast`: make a unit cast an ability now, whether or not it is on its ability list (a use is granted). While the
 * unit burrows the cast waits (`forcedCast.ts`) and the `tick` hook fires it once the unit has risen.
 */

import type { EngineContext } from '../../EngineContext';
import type { Unit } from '../Unit';
import type { UnitComponentHooks } from './unitComponentHooks';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import { executeUnitAbility } from '../unitAbilityLifecycle';
import { isUnitBurrowing } from './burrowingNow';
import { FORCED_CAST_COMPONENT, peekForcedCastState } from './forcedCast';
import { getComponentState } from './unitComponent';

export function forceCast(unit: Unit, abilityId: string | undefined, engine: EngineContext): void {
    const ability = abilityId ? getAbility(abilityId) : undefined;
    if (!ability) return;
    if (isUnitBurrowing(unit)) {
        const { pending } = getComponentState(unit, FORCED_CAST_COMPONENT);
        if (!pending.includes(ability.id)) pending.push(ability.id);
        return;
    }
    grantAbilityUses(unit, ability.id, 1);
    executeUnitAbility(unit, ability, [], engine);
}

export const FORCED_CAST_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        for (const unit of [...ctx.units]) {
            const state = peekForcedCastState(unit);
            if (!state || state.pending.length === 0 || !unit.isAlive() || isUnitBurrowing(unit)) continue;
            const due = state.pending;
            state.pending = [];
            for (const id of due) forceCast(unit, id, ctx.engine);
        }
    },
};
