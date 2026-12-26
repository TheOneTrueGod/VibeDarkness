/**
 * Who a hunting unit chases. It takes the nearest enemy and stays on it until that one is gone. A def with
 * `prefersPrey` takes the nearest of those it prefers, and leaves anybody else as soon as there is one.
 */

import type { Unit } from '../../Unit';
import type { AIContext } from '../types';
import type { HuntAITreeContext } from './context';
import { chainOn } from '../../components/chainBind';
import { getUnitDefEntry, type UnitDefId } from '../../unit_defs/unitDef';
import { distance } from '../utils';
import { createPlan } from '../plans/planUtils';

/** Base ticks to hold a chase_target plan before reconsidering the target. */
const CHASE_PLAN_BASE_TICKS = 15;
/** Extra jitter ticks added proportionally to unit.moveJitter. */
const CHASE_PLAN_JITTER_TICKS = 10;

const CHASE_INVALIDATE_ON = new Set(['target_died', 'took_significant_damage'] as const);

function nearest(unit: Unit, enemies: readonly Unit[]): Unit | undefined {
    return [...enemies].sort((a, b) => distance(unit.x, unit.y, a.x, a.y) - distance(unit.x, unit.y, b.x, b.y))[0];
}

/** Those of `enemies` the unit goes for first (`UnitDefEntry.prefersPrey`). None for most units. */
function preferredOf(unit: Unit, enemies: readonly Unit[]): Unit[] {
    const { prefersPrey } = getUnitDefEntry(unit.characterId as UnitDefId) ?? {};
    return prefersPrey === 'chained' ? enemies.filter((e) => chainOn(e) !== null) : [];
}

/** The enemy to start chasing: the nearest preferred one, else the nearest. */
export function pickPrey(unit: Unit, enemies: readonly Unit[]): Unit | undefined {
    return nearest(unit, preferredOf(unit, enemies)) ?? nearest(unit, enemies);
}

/** A preferred enemy to leave `target` for. Undefined while `target` is one itself. */
export function pickBetterPrey(unit: Unit, target: Unit, enemies: readonly Unit[]): Unit | undefined {
    const preferred = preferredOf(unit, enemies);
    return preferred.includes(target) ? undefined : nearest(unit, preferred);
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
