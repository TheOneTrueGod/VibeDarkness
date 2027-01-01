/**
 * hunt_seek - Find the nearest enemy (or its preferred prey) and begin pursuit.
 *
 * First checks the unit's tactical plan: if there is already an active
 * chase_target plan pointing to a living enemy, reuses that target directly
 * without scanning. Otherwise scans for the nearest living enemy, writes a new
 * tactical plan, and transitions to hunt_pursue. Waits if no enemies exist.
 *
 * Who that is, preferences included, is in `prey.ts`.
 */

import type { Unit } from '../../Unit';
import type { AIContext, AINode } from '../types';
import type { HuntAITreeContext, HuntNodeId } from './context';
import { findEnemies, queueWaitAndEndTurn } from '../utils';
import { shouldReplan } from '../plans/planUtils';
import { pickPrey, startChase } from './prey';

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
            const prey = pickPrey(unit, findEnemies(unit, context.getUnits()), context);
            if (prey) {
                startChase(unit, prey, context);
                ctx.aiState = 'hunt_pursue';
                return;
            }
            queueWaitAndEndTurn(unit, context);
        },
    },
    edges: [],
};
