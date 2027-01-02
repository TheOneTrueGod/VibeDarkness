/**
 * scriptedBoss_run - play the next step of the unit's attack script (rules in `attackScript.ts`).
 *
 * The tree only thinks while the unit can act, so "wait until the cast is over" needs no state: the turn after a cast
 * goes straight to the next step. Every turn ends at once, whatever the script is waiting for, so the round and the
 * order pauses go on as with any other AI.
 */

import type { Unit } from '../../Unit';
import type { AIContext, AINode } from '../types';
import type { ScriptedBossAITreeContext, ScriptedBossNodeId } from './context';
import type { BattleOrder } from '../../../types';
import type { AbilityStatic } from '../../../../abilities/Ability';
import type { AheadOfDark, AttackScriptCondition, AttackScriptDef, AttackScriptPhase, AttackScriptStep, AttackScriptTarget } from './attackScript';
import { canAffordAbility } from '../../../../abilities/Ability';
import { getAbility } from '../../../../abilities/AbilityRegistry';
import { hasCastTimeline } from '../../../../abilities/abilityTimings';
import { grantAbilityUses, meetsTagRequirements } from '../../../../abilities/abilityUses';
import { buildAiSelectTargets, getSelectTargetDefsFromTimings } from '../../../../abilities/targeting';
import { getBattleVariable } from '../../../battleVariables';
import { chainOn } from '../../components/chainBind';
import { peekPetState } from '../../components/petComponent';
import { peekPhaseState } from '../../components/phaseComponent';
import { areEnemies } from '../../../teams';
import { UnitTag, hasUnitTag, isCloneUnit } from '../../unitTag';
import { getUnitDefEntry, type UnitDefId } from '../../unit_defs/unitDef';
import { buildResolvedTargets, distance, findEnemies } from '../utils';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { lastCastOf, placeAheadOfDark, scriptPhaseAt, shuffleAttackGroup } from './attackScript';

type CastStep = Extract<AttackScriptStep, { cast: string }>;

/** World seconds a cast may stay impossible before the script moves on. */
const STEP_PATIENCE_SEC = 2;
/** World seconds a cast waits at most for him to walk out of the dark. */
const OUT_OF_DARK_PATIENCE_SEC = 4;
/** His place in front of the dark moves all the time: he walks to a new spot once it is this far from the last one. */
const PLACE_SLACK_PX = 12;
/** Slack for world times built up from many small steps. */
const TIME_EPSILON = 1e-6;

/**
 * Who the script fights: living enemies, without what only stands in for one (pets, illusions) or stands around. Also
 * who stands on a crystal: nobody can turn a boss off that way.
 */
function scriptEnemies(unit: Unit, context: AIContext): Unit[] {
    return findEnemies(unit, context.getUnits(), { seesProtected: true }).filter(
        (u) =>
            !isCloneUnit(u) &&
            !hasUnitTag(u, UnitTag.Structure) &&
            u.unitAITreeId !== 'boundFixture' &&
            peekPetState(u)?.ownerUnitId === undefined &&
            getUnitDefEntry(u.characterId as UnitDefId)?.standsInFor === undefined,
    );
}

/** Whether one of `enemies` is within `px` (centre to centre), with line of sight. */
function seesOneWithin(unit: Unit, enemies: readonly Unit[], px: number, context: AIContext): boolean {
    return enemies.some(
        (e) => distance(unit.x, unit.y, e.x, e.y) <= px && context.hasLineOfSight(unit.x, unit.y, e.x, e.y),
    );
}

/**
 * Whether a unit that stands guard (`AttackScriptDef.guard`) has something to wake for: it has lost health, an enemy
 * has a chain on it, or one of `enemies` is within `noticePx` with line of sight.
 */
function isDisturbed(unit: Unit, enemies: readonly Unit[], noticePx: number, context: AIContext): boolean {
    if (unit.hp < unit.maxHp) return true;
    const chainedBy = chainOn(unit)?.sourceUnitId;
    const binder = chainedBy === undefined ? undefined : context.getUnit(chainedBy);
    if (binder && areEnemies(unit.teamId, binder.teamId)) return true;
    return seesOneWithin(unit, enemies, noticePx, context);
}

/** The script of the unit's current phase. Entering a phase drops what was left of the old one. */
function enterCurrentPhase(unit: Unit, ctx: ScriptedBossAITreeContext, script: AttackScriptDef): AttackScriptPhase | undefined {
    const unitPhase = peekPhaseState(unit)?.index ?? 0;
    const index = Math.min(unitPhase, script.phases.length - 1);
    const phase = scriptPhaseAt(script, unitPhase);
    if (phase && ctx.scriptPhase !== index) {
        ctx.scriptPhase = index;
        ctx.scriptQueue = [...(phase.opener ?? []), ...phase.loop];
        delete ctx.scriptStepSince;
    }
    return phase;
}

/** Take the front step off the queue, with `instead` in its place. */
function finishStep(ctx: ScriptedBossAITreeContext, instead: readonly AttackScriptStep[] = []): void {
    ctx.scriptQueue = [...instead, ...(ctx.scriptQueue ?? []).slice(1)];
    delete ctx.scriptStepSince;
}

const isChainedBy = (binder: Unit, u: Unit): boolean => chainOn(u)?.sourceUnitId === binder.id;
const isUnchained = (u: Unit): boolean => chainOn(u) === null;

function holds(condition: AttackScriptCondition, unit: Unit, enemies: readonly Unit[]): boolean {
    switch (condition) {
        case 'someoneChained':
            return enemies.some((u) => isChainedBy(unit, u));
        case 'nobodyChained':
            return !enemies.some((u) => isChainedBy(unit, u));
        case 'someoneUnchained':
            return enemies.some(isUnchained);
        case 'atLeastTwoEnemies':
            return enemies.length >= 2;
    }
}

/**
 * Whether to pass over the step at the front. Its `onlyIf` counts at the moment the step comes up (`isNew`), its
 * `unlessVariable` for as long as the cast has not started.
 */
function isPassedOver(step: AttackScriptStep, isNew: boolean, unit: Unit, enemies: readonly Unit[], context: AIContext): boolean {
    if (isNew && step.onlyIf && !holds(step.onlyIf, unit, enemies)) return true;
    return 'cast' in step && step.unlessVariable !== undefined && getBattleVariable(context, step.unlessVariable) >= 1;
}

/** The unit with the lowest score; the first of them on a tie. `units` is never empty. */
function lowest(units: readonly Unit[], score: (u: Unit) => number): Unit {
    return units.reduce((best, u) => (score(u) < score(best) ? u : best));
}

/** Who to aim at. `enemies` is never empty. */
function pickTarget(at: AttackScriptTarget, unit: Unit, enemies: readonly Unit[], ctx: ScriptedBossAITreeContext): Unit {
    const orElseAll = (some: readonly Unit[]): readonly Unit[] => (some.length > 0 ? some : enemies);
    const away = (u: Unit): number => distance(unit.x, unit.y, u.x, u.y);
    switch (at) {
        case 'nearest':
            return lowest(enemies, away);
        case 'farthest':
            return lowest(enemies, (u) => -away(u));
        case 'farthestUnchained':
            return lowest(orElseAll(enemies.filter(isUnchained)), (u) => -away(u));
        case 'inTurn':
        case 'chained': {
            const pool = at === 'chained' ? orElseAll(enemies.filter((u) => isChainedBy(unit, u))) : enemies;
            // Whoever's turn is longest ago; -1, never yet, comes before all of them.
            const turns = ctx.scriptTurns?.[at] ?? [];
            return lowest(pool, (u) => turns.indexOf(u.id));
        }
    }
}

/** Remember whose turn it was, for the picks that go round. */
function noteTurn(at: AttackScriptTarget, target: Unit, ctx: ScriptedBossAITreeContext): void {
    if (at !== 'inTurn' && at !== 'chained') return;
    const turns = (ctx.scriptTurns?.[at] ?? []).filter((id) => id !== target.id);
    ctx.scriptTurns = { ...ctx.scriptTurns, [at]: [...turns, target.id] };
}

/** The order's targets for a cast at `target`, or null when the ability cannot be aimed there. */
function aimAt(
    unit: Unit,
    ability: AbilityStatic,
    target: Unit,
    context: AIContext,
): Pick<BattleOrder, 'targets' | 'targetsByLabel'> | null {
    const engine = { getUnit: context.getUnit, terrainManager: context.terrainManager };
    if (getSelectTargetDefsFromTimings(ability, unit, engine).length > 0) {
        const { valid, targets, targetsByLabel } = buildAiSelectTargets(unit, ability, target, engine);
        return valid ? { targets, targetsByLabel } : null;
    }
    return { targets: ability.targets.length > 0 ? buildResolvedTargets(ability, target) : [] };
}

/** Cast the step's ability now. False when that is not possible, or the cast did not start. */
function tryCastStep(
    unit: Unit,
    step: CastStep,
    enemies: readonly Unit[],
    ctx: ScriptedBossAITreeContext,
    context: AIContext,
): boolean {
    const ability = getAbility(step.cast);
    if (!ability || !hasCastTimeline(ability, unit)) return false;
    if (!meetsTagRequirements(unit, ability) || !canAffordAbility(unit, ability)) return false;
    if (ability.aiSettings?.canUse && !ability.aiSettings.canUse(unit, context)) return false;

    const at = step.at ?? 'inTurn';
    const target = pickTarget(at, unit, enemies, ctx);
    const aim = aimAt(unit, ability, target, context);
    if (!aim) return false;

    grantAbilityUses(unit, ability.id, 1);
    context.queueOrder(context.gameTick, { unitId: unit.id, abilityId: ability.id, ...aim });
    // An order for this tick is carried out at once, and he was not casting anything: this is the cast, or it was refused.
    if (unit.activeAbilities.length === 0) return false;
    if (aim.targets.length > 0) noteTurn(at, target, ctx);
    return true;
}

type Point = { x: number; y: number };

/** The middle of the nearest cell he can walk to that lies `fromPx` or more along `axis`. Null when there is none. */
function nearestFloor(
    at: Point,
    axis: 'x' | 'y',
    fromPx: number,
    canStandOn: (col: number, row: number) => boolean,
    context: AIContext,
): Point | null {
    const cols = Math.ceil(context.WORLD_WIDTH / CELL_SIZE);
    const rows = Math.ceil(context.WORLD_HEIGHT / CELL_SIZE);
    let best: Point | null = null;
    let bestPx = Infinity;
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            const middle = { x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE };
            const px = distance(at.x, at.y, middle.x, middle.y);
            if (px >= bestPx || middle[axis] < fromPx || !canStandOn(col, row)) continue;
            best = middle;
            bestPx = px;
        }
    }
    return best;
}

/**
 * Where he belongs in front of the dark edge, on floor he can walk to. `overtaken`: the edge has gone past him, and his
 * place is straight ahead of it until he is out. Null without a dark edge or a band, or when all floor is dark.
 */
function findPlaceAheadOfDark(
    unit: Unit,
    band: AheadOfDark | undefined,
    enemies: readonly Unit[],
    context: AIContext,
): { at: Point; overtaken: boolean } | null {
    const edge = context.getDarkEdge?.();
    if (!band || !edge) return null;
    const { axis, atPx } = edge;
    const overtaken = unit[axis] < atPx;
    const prey = enemies.length > 0 ? lowest(enemies, (u) => distance(unit.x, unit.y, u.x, u.y)) : null;
    // With nobody to face he only keeps in front of the dark, where he is.
    const at = prey ? placeAheadOfDark(band, edge, prey) : placeAheadOfDark({ ...band, stopShortPx: 0 }, edge, unit);
    if (overtaken) at[axis === 'x' ? 'y' : 'x'] = axis === 'x' ? unit.y : unit.x;

    const { nav, terrainManager } = context;
    const cellOf = (px: number): number => Math.floor(px / CELL_SIZE);
    // From inside something solid nothing counts as reachable; the walk itself gets him out of there.
    const onFloor = nav.isReachable(unit, cellOf(unit.x), cellOf(unit.y));
    const canStandOn = (col: number, row: number): boolean =>
        onFloor
            ? nav.isReachable(unit, col, row)
            : (terrainManager?.isPassable?.((col + 0.5) * CELL_SIZE, (row + 0.5) * CELL_SIZE) ?? true);
    if (canStandOn(cellOf(at.x), cellOf(at.y))) return { at, overtaken };
    const floor =
        nearestFloor(at, axis, Math.max(atPx + band.minPx, band.waitsAtPx ?? -Infinity), canStandOn, context) ??
        nearestFloor(at, axis, atPx, canStandOn, context);
    return floor && { at: floor, overtaken };
}

/** Walk to his place in front of the dark, or stand there. False when he has none: then he moves as usual. */
function keepAheadOfDark(
    unit: Unit,
    band: AheadOfDark | undefined,
    enemies: readonly Unit[],
    ctx: ScriptedBossAITreeContext,
    context: AIContext,
): boolean {
    const edge = context.getDarkEdge?.();
    if (!band || !edge) return false;
    // No combat target: stepping back from it while a cast recovers could take him into the dark.
    delete ctx.targetUnitId;
    const place = findPlaceAheadOfDark(unit, band, enemies, context);
    if (!place) {
        context.nav.stop(unit);
        return true;
    }
    const { at, overtaken } = place;
    const walk = context.nav.isWalking(unit) ? unit.walkIntent : null;
    const goal = walk?.targetPixel;
    // Whoever hurries does so all the way, or he would fall behind again with every other step.
    const lagsBehind = overtaken || unit[edge.axis] < (band.waitsAtPx ?? -Infinity) - band.settlePx;
    const pace = lagsBehind || walk?.pace !== undefined ? band.hurry : undefined;
    if (goal) {
        // On his way: he goes on to where he set off for, unless his place has moved on.
        if (distance(goal.x, goal.y, at.x, at.y) <= PLACE_SLACK_PX && walk?.pace === pace) return true;
    } else if (!overtaken && distance(unit.x, unit.y, at.x, at.y) <= band.settlePx) {
        context.nav.stop(unit);
        return true;
    }
    context.nav.moveToPoint(unit, Math.round(at.x), Math.round(at.y), { exact: true, pace });
    return true;
}

/** Walk after the nearest enemy, up to `stalkStopPx` from it, or keep his place in front of the dark. */
function stalk(
    unit: Unit,
    enemies: readonly Unit[],
    script: AttackScriptDef,
    phase: AttackScriptPhase,
    ctx: ScriptedBossAITreeContext,
    context: AIContext,
): void {
    if (keepAheadOfDark(unit, phase.aheadOfDark, enemies, ctx, context)) return;
    const prey = pickTarget('nearest', unit, enemies, ctx);
    ctx.targetUnitId = prey.id;
    if (distance(unit.x, unit.y, prey.x, prey.y) > script.stalkStopPx) {
        context.nav.chaseUnit(unit, prey, { stopRange: script.stalkStopPx });
    } else {
        context.nav.stop(unit);
    }
}

/** Stand still, following nobody (a combat target would have him back away from it while a cast recovers). */
function stand(unit: Unit, ctx: ScriptedBossAITreeContext, context: AIContext): void {
    delete ctx.targetUnitId;
    context.nav.stop(unit);
}

function playScript(unit: Unit, ctx: ScriptedBossAITreeContext, context: AIContext): void {
    const script = getUnitDefEntry(unit.characterId as UnitDefId)?.attackScript;
    const phase = script && enterCurrentPhase(unit, ctx, script);
    if (!script || !phase) return;

    const enemies = scriptEnemies(unit, context);
    if (script.guard && !ctx.scriptAwake) {
        if (!isDisturbed(unit, enemies, script.guard.noticePx, context)) {
            stand(unit, ctx, context);
            return;
        }
        ctx.scriptAwake = true;
    }
    if (enemies.length === 0) {
        delete ctx.scriptStepSince;
        if (!keepAheadOfDark(unit, phase.aheadOfDark, enemies, ctx, context)) stand(unit, ctx, context);
        return;
    }

    let startedLoop = false;
    for (;;) {
        if (!ctx.scriptQueue?.length) {
            // The whole loop was passed over in this turn: nothing to play for now.
            if (startedLoop || phase.loop.length === 0) break;
            startedLoop = true;
            ctx.scriptQueue = [...phase.loop];
        }
        const step = ctx.scriptQueue[0]!;

        if (isPassedOver(step, ctx.scriptStepSince === undefined, unit, enemies, context)) {
            finishStep(ctx);
            continue;
        }
        ctx.scriptStepSince ??= context.gameTime;
        const waited = context.gameTime - ctx.scriptStepSince + TIME_EPSILON;

        if ('anyOrder' in step) {
            const order = shuffleAttackGroup(step.anyOrder, ctx.scriptLastShuffled, (min, max) =>
                context.generateRandomInteger(min, max),
            );
            ctx.scriptLastShuffled = lastCastOf(order) ?? ctx.scriptLastShuffled;
            finishStep(ctx, order);
        } else if ('stalk' in step) {
            const arrived = step.untilSeenPx !== undefined && seesOneWithin(unit, enemies, step.untilSeenPx, context);
            if (waited < step.stalk && !arrived) {
                stalk(unit, enemies, script, phase, ctx, context);
                return;
            }
            finishStep(ctx);
        } else if (!unit.canStartAbilities()) {
            // Not allowed to cast anything for now (summoning sickness): that is no reason to lose the step.
            ctx.scriptStepSince = context.gameTime;
            stalk(unit, enemies, script, phase, ctx, context);
            return;
        } else if (
            waited < OUT_OF_DARK_PATIENCE_SEC &&
            findPlaceAheadOfDark(unit, phase.aheadOfDark, enemies, context)?.overtaken
        ) {
            keepAheadOfDark(unit, phase.aheadOfDark, enemies, ctx, context);
            return;
        } else {
            stand(unit, ctx, context);
            if (tryCastStep(unit, step, enemies, ctx, context)) {
                finishStep(ctx);
                return;
            }
            if (waited < (step.patienceSec ?? STEP_PATIENCE_SEC)) {
                keepAheadOfDark(unit, phase.aheadOfDark, enemies, ctx, context);
                return;
            }
            finishStep(ctx);
        }
    }
    stalk(unit, enemies, script, phase, ctx, context);
}

export const scriptedBoss_run: AINode<'scriptedBoss', ScriptedBossNodeId> = {
    nodeId: 'scriptedBoss_run',
    actions: {
        execute(unit: Unit, context: AIContext): void {
            playScript(unit, unit.aiContext as ScriptedBossAITreeContext, context);
            context.emitTurnEnd(unit.id);
        },
    },
    edges: [],
};
