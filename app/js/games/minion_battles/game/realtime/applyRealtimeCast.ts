/**
 * Real time mode: turns one buffered `cast` input into an ordinary order, on the first tick its caster may act.
 *
 * A click can wait half a second, and a multi-pick cast is aimed over a longer time while everyone keeps moving, so
 * uses, cost and every pick are checked again when it fires. The order then goes through `OrderManager`, so costs,
 * uses, combos and events are those of any other order.
 */
import { getAbilityTargets, refundAbilityCost, type AbilityStatic } from '../../abilities/Ability';
import { getUnaffordableResourceId } from '../../abilities/abilityAffordability';
import { getAbility } from '../../abilities/AbilityRegistry';
import { canUseAbilityNow, unitAbilityHasTag } from '../../abilities/abilityUses';
import { resolveEffectiveMode, resolveModeAbilityId } from '../../abilities/resolveAbilityMode';
import {
    clampResolvedTargetToAbilityRange,
    clampSelectTarget,
    constrainSelectAim,
    getSelectTargetDefsFromTimings,
    resolveSelectTargetLockOnCandidates,
    selectConfirmAim,
} from '../../abilities/targeting';
import type { SelectTargetDef } from '../../abilities/timingTargetDef';
import type { GameEngine } from '../GameEngine';
import { getCastElapsed } from '../time/actorClock';
import type { ActiveAbility, ResolvedTarget } from '../types';
import type { Unit } from '../units/Unit';
import { isInCutscene } from '../units/unitTag';
import type { RealtimeInput } from './realtimeTypes';

export type RealtimeCast = Extract<RealtimeInput, { kind: 'cast' }>;

/** `fired`: used up. `wait`: not possible yet, so try again next tick. `drop`: its picks no longer work. */
export type RealtimeCastOutcome = 'fired' | 'wait' | 'drop';

/** A running cast that a matching ability may replace right now: its Combo window is open. */
export interface RealtimeComboOffer {
    cast: ActiveAbility;
    /** Tags the follow-up must all have. Undefined: any ability. */
    tagFilter?: readonly string[];
}

interface CastTargets {
    targets: ResolvedTarget[];
    targetsByLabel?: Record<string, ResolvedTarget>;
}

/** Try to fire `cast` for `unit` on this tick. `combo` is the unit's open Combo window, if it has one. */
export function applyRealtimeCast(
    engine: GameEngine,
    unit: Unit,
    cast: RealtimeCast,
    combo: RealtimeComboOffer | null,
): RealtimeCastOutcome {
    const ability = getAbility(cast.abilityId);
    if (!ability || !unitOffersAbility(unit, ability.id)) return 'drop';
    if (engine.storyPauseActive || unit.localFrozen || isInCutscene(unit) || !unit.canStartAbilities()) return 'wait';
    if (unit.canAct()) return fireFreshCast(engine, unit, ability, cast);
    if (combo && unit.isFreeToAct()) return fireComboCast(engine, unit, ability, cast, combo);
    return 'wait';
}

/** One of the unit's own abilities, or what one of them becomes in another mode. */
function unitOffersAbility(unit: Unit, abilityId: string): boolean {
    return unit.abilities.some((id) => {
        if (id === abilityId) return true;
        return Object.values(getAbility(id)?.abilityModes?.modeAbilityIds ?? {}).includes(abilityId);
    });
}

function fireFreshCast(
    engine: GameEngine,
    unit: Unit,
    ability: AbilityStatic,
    cast: RealtimeCast,
): RealtimeCastOutcome {
    const payable = findPayableAbility(unit, ability, cast.abilityMode);
    if (!payable) return 'wait';
    const picks = resolveCastTargets(engine, unit, payable, cast);
    if (!picks) return 'drop';
    giveOrder(engine, unit, ability, cast, picks);
    return 'fired';
}

/**
 * Replace the running cast through its Combo window. The unit is put at a Combo pause just for the order, so the
 * follow-up gets the existing Combo rules (refund, combo count, price). Without an order the cast runs on, so the
 * pause must never be left behind: it would freeze the cast.
 */
function fireComboCast(
    engine: GameEngine,
    unit: Unit,
    ability: AbilityStatic,
    cast: RealtimeCast,
    { cast: running, tagFilter }: RealtimeComboOffer,
): RealtimeCastOutcome {
    // A special action runs beside the current cast, so it needs no Combo.
    if (ability.actionChannel === 'special') return fireFreshCast(engine, unit, ability, cast);
    if (tagFilter?.some((tag) => !unitAbilityHasTag(unit, ability.id, tag))) return 'wait';

    running.conditionalCancelPaused = true;
    running.conditionalCancelTagFilter = tagFilter ? [...tagFilter] : undefined;

    let outcome: RealtimeCastOutcome = 'wait';
    const payable = findPayableFollowUp(engine, unit, running, ability, cast.abilityMode);
    if (payable) {
        const picks = resolveCastTargets(engine, unit, payable, cast);
        if (picks) giveOrder(engine, unit, ability, cast, picks);
        else outcome = 'drop';
    }
    if (!unit.activeAbilities.includes(running)) return 'fired';

    running.conditionalCancelPaused = undefined;
    running.conditionalCancelTagFilter = undefined;
    return outcome;
}

function giveOrder(engine: GameEngine, unit: Unit, ability: AbilityStatic, cast: RealtimeCast, picks: CastTargets): void {
    const { orderMgr } = engine.state;
    if (ability.actionChannel === 'special') {
        orderMgr.applySpecialActionOnly(unit.id, { abilityId: ability.id, ...picks });
        return;
    }
    // No `movePath`: the unit keeps walking as it was.
    orderMgr.applyOrderLogic({
        unitId: unit.id,
        abilityId: ability.id,
        ...picks,
        ...(cast.abilityMode !== undefined ? { abilityMode: cast.abilityMode } : {}),
        endTurn: true,
    });
}

// ---------------------------------------------------------------------------
// Uses and cost

/**
 * What an order for `ability` would really cast (its fallback mode when the chosen one is out, as in
 * `executeUnitAbility`), or null when the unit has no use of it left or cannot pay.
 */
function findPayableAbility(unit: Unit, ability: AbilityStatic, mode: string | undefined): AbilityStatic | null {
    let actual = ability;
    if (ability.abilityModes?.fallbackMode !== undefined) {
        const effective = resolveEffectiveMode(unit, ability, mode);
        if (effective !== mode) actual = getAbility(resolveModeAbilityId(ability, effective)) ?? ability;
    }
    return canUseAbilityNow(unit, actual) && getUnaffordableResourceId(unit, actual) === null ? actual : null;
}

/** `findPayableAbility` for a Combo follow-up: counts the refund it will get for the cast it replaces. */
function findPayableFollowUp(
    engine: GameEngine,
    unit: Unit,
    running: ActiveAbility,
    ability: AbilityStatic,
    mode: string | undefined,
): AbilityStatic | null {
    const before = unit.resources.map((resource) => resource.current);
    const runningAbility = getAbility(running.abilityId);
    if (runningAbility) {
        refundAbilityCost(unit, runningAbility, Math.max(0, getCastElapsed(unit, running, engine)), running);
    }
    const payable = findPayableAbility(unit, ability, mode);
    // Only a trial: the order itself gives the refund.
    unit.resources.forEach((resource, i) => {
        resource.current = before[i]!;
    });
    return payable;
}

// ---------------------------------------------------------------------------
// Picks

/**
 * The cast's picks as they stand now, or null when one is missing, rejected, or its unit is gone.
 *
 * Built from the input's values only, in new objects. An order links its labels to its targets by reference, and an
 * input that came over the network or out of a save has lost those links, so relying on them would desync.
 */
function resolveCastTargets(
    engine: GameEngine,
    caster: Unit,
    ability: AbilityStatic,
    cast: RealtimeCast,
): CastTargets | null {
    const defs = getSelectTargetDefsFromTimings(ability, caster, engine);
    if (defs.length === 0) return resolveClassicTargets(engine, caster, ability, cast);

    const targets: ResolvedTarget[] = [];
    const targetsByLabel: Record<string, ResolvedTarget> = {};
    for (const [i, def] of defs.entries()) {
        const given = cast.targetsByLabel?.[def.label] ?? cast.targets[i];
        const pick = given ? refreshSelectPick(engine, caster, ability, def, given, targetsByLabel, targets) : null;
        if (!pick) return null;
        targets.push(pick);
        targetsByLabel[def.label] = pick;
    }
    // A lone select that locked on carries its other lock-ons and its aim point after the first target.
    if (defs.length === 1 && targets[0]!.type !== 'pixel') {
        for (const extra of cast.targets.slice(1)) {
            targets.push(defs[0]!.confirmAtCaster && extra.type === 'pixel' ? pixelAt(caster) : structuredClone(extra));
        }
    }
    return { targets, targetsByLabel };
}

/**
 * One select pick, checked and clamped as a click would be now (`AbilityTargetingTool`). A unit pick stays on its
 * unit while a click there would still lock on to it. Past that it becomes a ground pick at the edge of the range,
 * or nothing when the step does not allow a miss.
 */
function refreshSelectPick(
    engine: GameEngine,
    caster: Unit,
    ability: AbilityStatic,
    def: SelectTargetDef,
    given: ResolvedTarget,
    collected: Record<string, ResolvedTarget>,
    ordered: ResolvedTarget[],
): ResolvedTarget | null {
    const missAllowed = def.allowMiss !== false;
    const picked = given.type === 'pixel' ? null : findPickedUnit(engine, def, given);
    let pick: ResolvedTarget;
    if (picked) {
        pick = structuredClone(given);
        if (def.confirmAtCaster && pick.stepAim) pick.stepAim = { x: caster.x, y: caster.y };
    } else if (def.confirmAtCaster && missAllowed) {
        pick = pixelAt(caster);
    } else if (given.position && given.type === 'pixel' && missAllowed) {
        pick = pixelAt(selectConfirmAim(caster, def, constrainSelectAim(caster, def, given.position, collected, engine)));
    } else {
        return null;
    }

    const clamped = clampSelectTarget(ability, caster, def, collected, ordered, pick, engine);
    if (def.validatePick && !def.validatePick({ caster, engine, pick: clamped, collectedTargets: collected })) return null;
    if (!picked || clamped.type !== 'pixel') return clamped;

    const inReach = resolveSelectTargetLockOnCandidates(ability, caster, def, { x: picked.x, y: picked.y }, engine);
    if (inReach.some((unit) => unit.id === picked.id)) return pick;
    return missAllowed ? clamped : null;
}

/** The unit a pick names, while it is still something this step may pick: alive, or a corpse. */
function findPickedUnit(engine: GameEngine, def: SelectTargetDef, pick: ResolvedTarget): Unit | null {
    if (pick.unitId === undefined) return null;
    const life = def.targetLife ?? 'living';
    const unit = life === 'corpse' ? undefined : engine.getUnit(pick.unitId);
    if (unit?.isAlive()) return unit;
    return (life === 'living' ? undefined : engine.getCorpse(pick.unitId)) ?? null;
}

/** Abilities that use `targets` instead of select steps: every pick is needed and is clamped to the range. */
function resolveClassicTargets(
    engine: GameEngine,
    caster: Unit,
    ability: AbilityStatic,
    cast: RealtimeCast,
): CastTargets | null {
    const targets: ResolvedTarget[] = [];
    for (const i of getAbilityTargets(ability, caster, engine).keys()) {
        const given = cast.targets[i];
        if (!given) return null;
        const usable = given.type === 'pixel'
            ? given.position !== undefined
            : given.unitId !== undefined && engine.getUnit(given.unitId)?.isAlive() === true;
        if (!usable) return null;
        targets.push(clampResolvedTargetToAbilityRange(ability, caster, structuredClone(given), engine));
    }
    return { targets };
}

function pixelAt(point: { x: number; y: number }): ResolvedTarget {
    return { type: 'pixel', position: { x: point.x, y: point.y } };
}
