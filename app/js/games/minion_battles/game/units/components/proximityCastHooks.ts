/**
 * `proximityCast` component hooks (rules in `proximityCast.ts`). `tick` runs once per simulation tick in the nest
 * phase, after the AI: a trigger that has filled up casts at once.
 *
 * The cast starts beside whatever else the unit is casting: a new cast only ever replaces a running one of the same
 * ability, and a trigger waits for that one to end. It does not touch the unit's walk either.
 */

import type { Unit } from '../Unit';
import type { UnitComponentContext, UnitComponentHooks } from './unitComponentHooks';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import { distance, findEnemies } from '../unitAI/utils';
import { executeUnitAbility } from '../unitAbilityLifecycle';
import {
    peekProximityCastState,
    proximityCastTriggersOf,
    type ProximityCastState,
    type ProximityCastTrigger,
} from './proximityCast';

/** Slack for world times built up from many small steps. */
const TIME_EPSILON = 1e-6;

const isCasting = (unit: Unit, abilityId: string): boolean => unit.activeAbilities.some((a) => a.abilityId === abilityId);

/** Stunned, exposed, thrown about, burrowing, frozen in time, not here yet, or not allowed to cast. */
function isHeld(unit: Unit): boolean {
    return !unit.isFreeToAct() || !unit.canStartAbilities() || unit.isSpawning() || unit.localFrozen;
}

function tickTrigger(
    unit: Unit,
    trigger: ProximityCastTrigger,
    state: ProximityCastState,
    enemies: readonly Unit[],
    ctx: UnitComponentContext,
): void {
    if (!enemies.some((u) => distance(unit.x, unit.y, u.x, u.y) < trigger.radiusPx)) {
        delete state.lingered[trigger.id];
        return;
    }
    if (isHeld(unit) || trigger.notDuring?.some((id) => isCasting(unit, id))) return;

    const lingered = (state.lingered[trigger.id] ?? 0) + ctx.dt;
    state.lingered[trigger.id] = lingered;
    if (lingered < trigger.lingerSec - TIME_EPSILON) return;
    if (ctx.gameTime < (state.readyAt[trigger.id] ?? 0) - TIME_EPSILON) return;
    const ability = getAbility(trigger.abilityId);
    if (!ability || isCasting(unit, ability.id)) return;

    delete state.lingered[trigger.id];
    state.readyAt[trigger.id] = ctx.gameTime + trigger.everySec;
    grantAbilityUses(unit, ability.id, 1);
    executeUnitAbility(unit, ability, [], ctx.engine);
}

export const PROXIMITY_CAST_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        if (ctx.dt <= 0) return;
        for (const unit of [...ctx.units]) {
            const state = peekProximityCastState(unit);
            if (!state || !unit.isAlive() || ctx.engine.storyPauseActive) continue;
            const enemies = findEnemies(unit, ctx.units);
            for (const trigger of proximityCastTriggersOf(unit)) tickTrigger(unit, trigger, state, enemies, ctx);
        }
    },
};
