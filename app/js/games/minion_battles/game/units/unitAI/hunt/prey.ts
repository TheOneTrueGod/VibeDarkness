/**
 * Who a hunting unit chases. It takes the nearest enemy and stays on it until that one is gone. A def with
 * `prefersPrey` takes the nearest of those it prefers, and leaves anybody else as soon as there is one.
 *
 * Torn shadows are nobody's enemy in the usual sense: nothing can target them. So they are looked up on their own, and a
 * hunter walks right up to one instead of fighting it. The bite itself is the shadow's rule (`tornShadowHooks.ts`).
 */

import type { Unit } from '../../Unit';
import type { AIContext } from '../types';
import type { HuntAITreeContext } from './context';
import { chainOn } from '../../components/chainBind';
import {
    isShadowPrey,
    listTornShadows,
    TORN_SHADOW_BITE_REACH_PX,
    tornShadowOf,
} from '../../components/tornShadow';
import { getUnitDefEntry, type UnitDefId } from '../../unit_defs/unitDef';
import { applyAIMovementToUnit, distance } from '../utils';
import { createPlan } from '../plans/planUtils';

/** Base ticks to hold a chase_target plan before reconsidering the target. */
const CHASE_PLAN_BASE_TICKS = 15;
/** Extra jitter ticks added proportionally to unit.moveJitter. */
const CHASE_PLAN_JITTER_TICKS = 10;

/** How near a hunter walks to a shadow: well inside the reach of its bite, so it gets there while the shadow drifts. */
const SHADOW_STOP_PX = TORN_SHADOW_BITE_REACH_PX / 2;

const CHASE_INVALIDATE_ON = new Set(['target_died', 'took_significant_damage'] as const);

function nearest(unit: Unit, enemies: readonly Unit[]): Unit | undefined {
    return [...enemies].sort((a, b) => distance(unit.x, unit.y, a.x, a.y) - distance(unit.x, unit.y, b.x, b.y))[0];
}

/** Whom the unit goes for first (`UnitDefEntry.prefersPrey`): some of `enemies`, or torn shadows. Nobody for most units. */
function preferredOf(unit: Unit, enemies: readonly Unit[], context: AIContext): Unit[] {
    switch (getUnitDefEntry(unit.characterId as UnitDefId)?.prefersPrey) {
        case 'chained':
            return enemies.filter((e) => chainOn(e) !== null);
        case 'tornShadow':
            return listTornShadows({ units: context.getUnits() })
                .filter((shadow) => isShadowPrey(unit, shadow))
                .map((shadow) => shadow.unit);
        default:
            return [];
    }
}

/** Whom to start chasing: the nearest preferred one, else the nearest enemy. */
export function pickPrey(unit: Unit, enemies: readonly Unit[], context: AIContext): Unit | undefined {
    return nearest(unit, preferredOf(unit, enemies, context)) ?? nearest(unit, enemies);
}

/** Somebody it prefers, to leave `target` for. Undefined while `target` is one itself. */
export function pickBetterPrey(
    unit: Unit,
    target: Unit,
    enemies: readonly Unit[],
    context: AIContext,
): Unit | undefined {
    const preferred = preferredOf(unit, enemies, context);
    return preferred.includes(target) ? undefined : nearest(unit, preferred);
}

/** Walk to where the unit fights `target` from, or right up to it when it is a shadow. */
export function closeIn(unit: Unit, target: Unit, context: AIContext): void {
    if (tornShadowOf(target)) context.nav.chaseUnit(unit, target, { stopRange: SHADOW_STOP_PX });
    else applyAIMovementToUnit(unit, target, context);
}

/** Lock the unit onto `target`, with a fresh plan. */
export function startChase(unit: Unit, target: Unit, context: AIContext): void {
    (unit.aiContext as HuntAITreeContext).targetUnitId = target.id;
    unit.tacticalPlan = createPlan(
        { type: 'chase_target', targetUnitId: target.id },
        {
            baseTicks: CHASE_PLAN_BASE_TICKS,
            moveJitter: unit.moveJitter,
            maxJitterTicks: CHASE_PLAN_JITTER_TICKS,
            invalidateOn: CHASE_INVALIDATE_ON,
            currentTick: context.gameTick,
        },
    );
}
