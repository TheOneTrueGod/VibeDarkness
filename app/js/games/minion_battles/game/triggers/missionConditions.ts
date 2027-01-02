/**
 * Mission predicates shared by victory checks and triggers. `evaluateVictoryCondition` is the
 * leaf evaluator; `evaluateTriggerCondition` adds and / or / not and trigger-state checks on top.
 */

import { UnitTag } from '../units/unitTag';
import { isIntangibleCharacter } from '../units/unit_defs/unitDef';
import type { EngineContext } from '../EngineContext';
import type { VictoryCondition } from '../../storylines/types';
import { isTileInNearPositionArea } from '../../storylines/nearPositionArea';
import { getBattleVariable } from '../battleVariables';
import type { TriggerCondition } from './triggerTypes';
import type { SpecialTile } from '../specialTiles/SpecialTile';
import type { Unit } from '../units/Unit';
import { isUnitInPlay } from '../units/pendingDeath';

export type MissionConditionContext = Pick<
    EngineContext,
    'units' | 'terrainManager' | 'roundNumber' | 'isObjectiveCompleted' | 'battleVariables'
> &
    Partial<Pick<EngineContext, 'specialTiles' | 'gameTime' | 'getObjectiveProgress'>>;

/** Standing special tiles of `defId` (in `groupId` when given), and how many of them are awake (not dormant). */
export function countActiveSpecialTiles(
    tiles: readonly SpecialTile[] | undefined,
    defId: string,
    groupId?: string,
): { active: number; total: number } {
    let active = 0;
    let total = 0;
    for (const tile of tiles ?? []) {
        if (tile.defId !== defId || tile.hp <= 0) continue;
        if (groupId !== undefined && tile.groupId !== groupId) continue;
        total++;
        if (!tile.dormant) active++;
    }
    return { active, total };
}

/** Progress has reached `fraction` of its total (tolerant of float error, so 9/12 counts for 0.75). */
export function isProgressAtLeast(progress: { current: number; total: number } | null, fraction: number): boolean {
    if (!progress || progress.total <= 0) return false;
    return progress.current >= progress.total * fraction - 1e-9;
}

/**
 * A unit `eliminateAllEnemies` waits on: a living enemy that is not a clone, and that something can beat at some time.
 * Also what its "!" markers point at.
 */
export function isEliminationTarget(u: Unit): boolean {
    return (
        isUnitInPlay(u) && u.teamId === 'enemy' && !u.tags.includes(UnitTag.Clone) && !isIntangibleCharacter(u.characterId)
    );
}

export function evaluateVictoryCondition(ctx: MissionConditionContext, cond: VictoryCondition): boolean {
    if (cond.type === 'eliminateAllEnemies') {
        return !ctx.units.some(isEliminationTarget);
    }
    if (cond.type === 'allUnitsNearPosition') {
        const alivePlayers = ctx.units.filter((u) => u.isPlayerControlled() && u.isAlive());
        if (alivePlayers.length === 0) return false;
        const grid = ctx.terrainManager?.grid;
        if (!grid) return false;
        return alivePlayers.every((u) => {
            const { col: uc, row: ur } = grid.worldToGrid(u.x, u.y);
            return isTileInNearPositionArea(cond, uc, ur);
        });
    }
    if (cond.type === 'unitDead') {
        const hasTargetAlive = ctx.units.some(
            (u) => isUnitInPlay(u) && u.characterId === cond.unitCharacterId,
        );
        return !hasTargetAlive;
    }
    if (cond.type === 'noLivingUnitWithTag') {
        return !ctx.units.some((u) => isUnitInPlay(u) && u.tags.includes(cond.tag));
    }
    if (cond.type === 'allSpecialTilesActive') {
        const { active, total } = countActiveSpecialTiles(ctx.specialTiles, cond.defId);
        return total > 0 && active === total;
    }
    if (cond.type === 'specialTilesActiveAtLeast') {
        return countActiveSpecialTiles(ctx.specialTiles, cond.defId, cond.groupId).active >= cond.count;
    }
    if (cond.type === 'battleVariableAtLeast') {
        return getBattleVariable(ctx, cond.variable) >= cond.value;
    }
    if (cond.type === 'atLeastRound') {
        return ctx.roundNumber >= cond.round;
    }
    if (cond.type === 'objectiveCompleted') {
        return ctx.isObjectiveCompleted(cond.objectiveId);
    }
    if (cond.type === 'objectiveProgressAtLeast') {
        return isProgressAtLeast(ctx.getObjectiveProgress?.(cond.objectiveId) ?? null, cond.fraction);
    }
    if (cond.type === 'aliveUnitCount') {
        const count = ctx.units.filter(
            (u) => u.isAlive() && u.characterId === cond.characterId,
        ).length;
        return count >= cond.minCount;
    }
    return false;
}

export function evaluateTriggerCondition(
    ctx: MissionConditionContext,
    cond: TriggerCondition,
    /** Whether the trigger has fired (and, with `afterSeconds`, at least that long ago). */
    hasTriggerFired: (triggerId: string, afterSeconds?: number) => boolean,
): boolean {
    switch (cond.type) {
        case 'and':
            return cond.conditions.every((c) => evaluateTriggerCondition(ctx, c, hasTriggerFired));
        case 'or':
            return cond.conditions.some((c) => evaluateTriggerCondition(ctx, c, hasTriggerFired));
        case 'not':
            return !evaluateTriggerCondition(ctx, cond.condition, hasTriggerFired);
        case 'triggerFired':
            return hasTriggerFired(cond.triggerId, cond.afterSeconds);
        default:
            return evaluateVictoryCondition(ctx, cond);
    }
}
