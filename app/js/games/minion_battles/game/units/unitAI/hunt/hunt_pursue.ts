/**
 * hunt_pursue - Move toward and attack the current target.
 *
 * Takes its target from the unit's tactical plan, set by hunt_seek, and stays on it until it is dead or gone:
 * a closer enemy does not draw it off, and the plan running out does not either. Only a unit with
 * `prefersPrey` leaves its target early, for one it prefers (`prey.ts`).
 * Does not require line-of-sight to keep a target — pathfinds relentlessly.
 * Movement and the locked-target ability pool both use only the pursuit target; the full
 * `enemies` scan is passed through solely for `candidateScope: 'anyNearby'` abilities (e.g. a
 * reactive defensive AoE) so they can trigger off any nearby enemy, not just the one being chased.
 */

import type { Unit } from '../../Unit';
import type { AIContext, AINode } from '../types';
import type { HuntAITreeContext, HuntNodeId } from './context';
import { findEnemies, tryQueueAbilityOrder } from '../utils';
import { closeIn, pickBetterPrey, startChase } from './prey';

export const hunt_pursue: AINode<'hunt', HuntNodeId> = {
    nodeId: 'hunt_pursue',
    actions: {
        execute(unit: Unit, context: AIContext): void {
            const ctx = unit.aiContext as HuntAITreeContext;

            // Resolve the current target from the tactical plan (primary) or ctx fallback.
            const planTargetId = unit.tacticalPlan?.data.targetUnitId ?? null;
            const targetId = planTargetId ?? ctx.targetUnitId ?? null;
            const current = targetId ? context.getUnit(targetId) : null;

            if (!current?.isAlive()) {
                // Target gone — clear plan and return to seek for a fresh scan.
                unit.tacticalPlan = null;
                ctx.aiState = 'hunt_seek';
                ctx.targetUnitId = undefined;
                return;
            }

            // Keep ctx in sync with the plan so other callers see the right id.
            ctx.targetUnitId = current.id;

            const enemies = findEnemies(unit, context.getUnits());
            const better = pickBetterPrey(unit, current, enemies, context);
            if (better) startChase(unit, better, context);

            closeIn(unit, better ?? current, context);
            // A torn shadow is never among the enemies: nothing is cast at it.
            const targetInEnemies = enemies.filter((e) => e.id === ctx.targetUnitId);
            if (tryQueueAbilityOrder(unit, context, targetInEnemies, enemies)) return;

            context.emitTurnEnd(unit.id);
        },
    },
    edges: [
        {
            targetNodeId: 'hunt_seek',
            evaluate(unit: Unit, context: AIContext): boolean {
                const ctx = unit.aiContext as HuntAITreeContext;
                const target = ctx.targetUnitId ? context.getUnit(ctx.targetUnitId) : null;
                return !target?.isAlive();
            },
        },
    ],
};
