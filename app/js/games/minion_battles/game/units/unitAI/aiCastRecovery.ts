/**
 * AI cast recovery: the AI tree only thinks between casts, but a cast's recovery (its Cooldown phase)
 * can be long, and the unit may already walk then. This is the AI's counterpart to the player's final
 * move (`interaction/finalMovePause.ts`): while every running cast is winding down, an AI unit keeps
 * the back-off half of its range band against its combat target, so a lunge that leaves it pressed
 * into its target does not keep it there for the whole recovery.
 *
 * Back off only, never chase: the tree decides whether to close in again once the cast ends, and a
 * unit that never walks (`maxRange: 0`) must not start walking mid-cast. Runs from the AI phase for
 * units that cannot act only because they are casting.
 */

import type { Unit } from '../Unit';
import type { AIContext } from './types';
import type { UnitAIContextBase } from './contextBase';
import { unitHasCastInAction } from '../castPriority';
import { applyAIStepBackFromUnit } from './utils';

/** Step an AI unit back from its combat target while all its casts are in recovery. */
export function keepAIRangeDuringCastRecovery(unit: Unit, context: AIContext): void {
    if (!unit.aiSettings || unit.activeAbilities.length === 0) return;
    if (!unit.isFreeToAct() || unit.abilityOwnsMovementThisTick) return;
    const targetId = (unit.aiContext as UnitAIContextBase | undefined)?.targetUnitId;
    const target = targetId ? context.getUnit(targetId) : undefined;
    if (!target?.isAlive()) return;
    if (unitHasCastInAction(unit, context)) return;
    applyAIStepBackFromUnit(unit, target, context);
}
