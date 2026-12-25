/**
 * hunt_seek - Find the nearest enemy (or its preferred prey) and begin pursuit.
 *
 * First checks the unit's tactical plan: if there is already an active
 * chase_target plan pointing to a living enemy, reuses that target directly
 * without scanning. Otherwise scans for the nearest living enemy, writes a new
 * tactical plan, and transitions to hunt_pursue. Waits if no enemies exist.
 *
 * A def with `prefersPrey: 'chained'` goes for enemies with a chain on them first, the nearest of those,
 * and for the nearest of the rest when nobody is chained.
 */

import type { Unit } from '../../Unit';
import type { AIContext, AINode } from '../types';
import type { HuntAITreeContext, HuntNodeId } from './context';
import { chainOn } from '../../components/chainBind';
import { getUnitDefEntry, type UnitDefId } from '../../unit_defs/unitDef';
import { distance, findEnemies, queueWaitAndEndTurn } from '../utils';
import { createPlan, shouldReplan } from '../plans/planUtils';

/** Base ticks to hold a chase_target plan before reconsidering the target. */
const CHASE_PLAN_BASE_TICKS = 15;
/** Extra jitter ticks added proportionally to unit.moveJitter. */
const CHASE_PLAN_JITTER_TICKS = 10;

const CHASE_INVALIDATE_ON = new Set(['target_died', 'took_significant_damage'] as const);

/** The enemy to go for: the unit's preferred prey first (`UnitDefEntry.prefersPrey`), the nearest of them. */
function pickPrey(unit: Unit, enemies: readonly Unit[]): Unit | undefined {
    const prefersChained = getUnitDefEntry(unit.characterId as UnitDefId)?.prefersPrey === 'chained';
    const chained = prefersChained ? enemies.filter((e) => chainOn(e) !== null) : [];
    const pool = chained.length > 0 ? chained : [...enemies];
    pool.sort((a, b) => distance(unit.x, unit.y, a.x, a.y) - distance(unit.x, unit.y, b.x, b.y));
    return pool[0];
}

export const hunt_seek: AINode<'hunt', HuntNodeId> = {
    nodeId: 'hunt_seek',
    actions: {
        execute(unit: Unit, context: AIContext): void {
            const ctx = unit.aiContext as HuntAITreeContext;

            // Reuse an existing valid chase_target plan if the target is still alive.
            const plan = unit.tacticalPlan;
            if (
                plan !== null &&
                plan.data.type === 'chase_target' &&
                plan.data.targetUnitId != null &&
                !shouldReplan(plan, context.gameTick, unit.pendingInterrupts)
            ) {
                const existingTarget = context.getUnit(plan.data.targetUnitId);
                if (existingTarget?.isAlive()) {
                    ctx.targetUnitId = plan.data.targetUnitId;
                    ctx.aiState = 'hunt_pursue';
                    return;
                }
            }

            // No valid plan — scan for prey and create one.
            const prey = pickPrey(unit, findEnemies(unit, context.getUnits()));
            if (prey) {
                const targetId = prey.id;
                ctx.targetUnitId = targetId;
                ctx.aiState = 'hunt_pursue';
                unit.tacticalPlan = createPlan(
                    { type: 'chase_target', targetUnitId: targetId },
                    {
                        baseTicks: CHASE_PLAN_BASE_TICKS,
                        moveJitter: unit.moveJitter,
                        maxJitterTicks: CHASE_PLAN_JITTER_TICKS,
                        invalidateOn: CHASE_INVALIDATE_ON,
                        currentTick: context.gameTick,
                    },
                );
                return;
            }
            queueWaitAndEndTurn(unit, context);
        },
    },
    edges: [],
};
