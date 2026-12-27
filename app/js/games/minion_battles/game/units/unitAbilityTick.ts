/**
 * Per-unit active ability tick — extracted from GameEngine.processActiveAbilities.
 *
 * Called once per game tick per unit by Unit.tickActiveAbilities, which is
 * invoked from UnitManager.gameTick (phase 1).
 */

import type { Unit } from './Unit';
import { getCastElapsed, localNow } from '../time/actorClock';
import { BOUNDARY_EPSILON } from '../time/stepPieces';
import type { EngineContext } from '../EngineContext';
import { onConjuredWeaponCastEnded } from '../conjuredWeapons/runtime';
import { getAbility } from '../../abilities/AbilityRegistry';
import {
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
    computeTickElapsed,
    enteredTimingIds,
    exitedTimingIds,
    getTotalAbilityDurationForCast,
    AbilityPhase,
    getEffectiveCastBehaviours,
    isInTrackingWindow,
    type AbilityTimingInterval,
} from '../../abilities/abilityTimings';
import { advanceWindupLunge, type WindupLungePayload } from '../../abilities/WindupLunge';
import { createEmitterFromDef } from '../../abilities/createEmitterFromDef';
import { applyVisualEffectDefs } from '../effects/applyVisualEffectDefs';
import { getBodyColorForUnit, getCharacterSpriteKey } from './unit_defs/unitDef';
import { AbilityEventType, abilityHasTag, type AbilityStatic } from '../../abilities/Ability';
import {
    resolveBehaviourTimingRef,
    type CastBehaviourBaseContext,
    type CastBehaviourEntry,
} from '../../abilities/castBehaviourTypes';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import type { ActiveAbility, ResolvedTarget } from '../types';
import {
    isSelectTargetDef,
    isHitTargetDef,
    type SelectTargetDef,
} from '../../abilities/timingTargetDef';
import { getSelectTargetDefsFromTimings } from '../../abilities/targeting';
import { findSelectGateSplit, selectGateDeferredIds } from '../interaction/selectTargetLookahead';
import { fizzleUnitActiveAbility } from './unitAbilityLifecycle';
import { resolveFiringConditionalCancel } from './unitAbilityQueries';
import { castBehaviourRecordKey } from './unitTypes';
import { requestReactionFrame } from '../reactions/reactionFrame';
import { resolveCastBehaviourTarget } from '../../abilities/resolveCastBehaviourTarget';
import { resolveActiveAbilityMode } from '../../abilities/resolveAbilityMode';
import { triggerAbilityEvent } from '../../abilities/events';
import {
    detectAndFreezeTelegraphDistanceBreak,
    lockTelegraphOnTargetEvade,
    updateTelegraphTracking,
} from '../../abilities/telegraphTracking';
import {
    applyMovementByLabelEntry,
    flushMovementByLabel,
} from './applyMovementByLabel';
import { applyFinalMoveOnCompletion, applyFinalMoveOnCrossing } from '../interaction/finalMovePause';

/**
 * Fire all entry-time side effects for a single timing interval:
 * creates the emitter (if any) and runs castBehaviour onSetup / activeCastBehaviours registration.
 */
function fireIntervalEntry(
    interval: AbilityTimingInterval,
    active: ActiveAbility,
    unit: Unit,
    ability: AbilityStatic,
    engine: EngineContext,
    _dt: number,
): void {
    // --- emitter ---
    if (interval.emitterDef) {
        let emitterDef = interval.emitterDef;
        if (emitterDef.useCasterVisualData) {
            const visualData = {
                bodyColor: getBodyColorForUnit(unit),
                radius: unit.radius,
                characterSpriteKey: getCharacterSpriteKey(unit.characterId),
            };
            emitterDef = {
                ...emitterDef,
                effectData: { ...visualData, ...emitterDef.effectData },
            };
        }
        let emitX = unit.x;
        let emitY = unit.y;
        let attachedToUnitId: string | undefined = unit.id;
        if (emitterDef.effectPosition === 'target') {
            const primaryTarget = resolveCastBehaviourTarget(
                { targetIndex: 0 } as CastBehaviourEntry,
                interval,
                active,
                unit,
                ability,
                engine,
            );
            if (primaryTarget?.type === 'pixel' && primaryTarget.position) {
                emitX = primaryTarget.position.x;
                emitY = primaryTarget.position.y;
                attachedToUnitId = undefined;
            } else if (primaryTarget?.type === 'unit' && primaryTarget.unitId) {
                const targetUnit = engine.getUnit(primaryTarget.unitId);
                if (targetUnit) {
                    emitX = targetUnit.x;
                    emitY = targetUnit.y;
                    attachedToUnitId = undefined;
                }
            }
        }

        let resolvedEmitterDef = emitterDef;
        if (emitterDef.resolveEffectData) {
            resolvedEmitterDef = {
                ...emitterDef,
                effectData: {
                    ...emitterDef.effectData,
                    ...emitterDef.resolveEffectData({ abilityMode: active.abilityMode }),
                },
            };
        }

        const emitter = createEmitterFromDef(resolvedEmitterDef, {
            x: emitX,
            y: emitY,
            attachedToUnitId,
            lifetime: interval.end - interval.start,
        });
        const key = interval.id;
        unit.activeTimingEmitters.set(key, emitter);
        engine.addEffectEmitter(emitter);

        // Apply declarative VisualEffectDefs at window-entry time.
        if (emitterDef.visualEffects?.length) {
            const useTarget = emitterDef.effectPosition === 'target';
            const primaryTarget = useTarget
                ? resolveCastBehaviourTarget(
                    { targetIndex: 0 } as CastBehaviourEntry,
                    interval,
                    active,
                    unit,
                    ability,
                    engine,
                )
                : active.targets[0];
            const targetUnit =
                useTarget && primaryTarget?.type === 'unit'
                    ? engine.getUnit(primaryTarget.unitId!)
                    : undefined;
            const positionUnit =
                targetUnit ??
                (useTarget && primaryTarget?.type === 'pixel'
                    ? { x: primaryTarget.position!.x, y: primaryTarget.position!.y, radius: 0, characterId: '' }
                    : null) ??
                unit;
            const contextTargetUnit =
                primaryTarget?.type === 'unit'
                    ? engine.getUnit(primaryTarget.unitId!)
                    : undefined;
            const contextTarget: { x: number; y: number; radius: number } | undefined =
                contextTargetUnit ??
                (primaryTarget?.type === 'pixel'
                    ? { x: primaryTarget.position!.x, y: primaryTarget.position!.y, radius: 0 }
                    : undefined);
            applyVisualEffectDefs(emitterDef.visualEffects, positionUnit, engine, contextTarget ? { target: contextTarget } : undefined);
        }
    }

    // --- castBehaviours onSetup / activeCastBehaviours registration ---
    // Entries that start later than the interval (a numeric, '%' or 'end' timingStart) wait for
    // startDeferredCastBehaviours, which starts them on the tick their start time is crossed.
    const effectiveBehaviours = getEffectiveCastBehaviours(interval);
    if (effectiveBehaviours) {
        for (let bIdx = 0; bIdx < effectiveBehaviours.length; bIdx++) {
            const entry = effectiveBehaviours[bIdx]!;
            if (castBehaviourStartsLate(entry, interval) !== null) continue;
            startCastBehaviourEntry(interval, entry, bIdx, active, unit, ability, engine);
        }
    }
}

/** The entry's start time when it is later than its interval's start (started by startDeferredCastBehaviours), else null. */
function castBehaviourStartsLate(entry: CastBehaviourEntry, interval: AbilityTimingInterval): number | null {
    const resolvedStart = resolveBehaviourTimingRef(entry.timingStart, interval.start, interval.end);
    return resolvedStart > interval.start + BOUNDARY_EPSILON ? resolvedStart : null;
}

/**
 * Start the cast behaviour entries whose own start time (past their interval's start) falls in
 * (prevTime, currentTime]: run onSetup, then register the sustained window or run the one-shot tick.
 * This is what staggers one-shot entries inside one interval, e.g. `timingStart: i * 0.2` launches.
 * `setupFiredBehaviourKeys` (serialized) keeps each entry to one start across snapshot restores.
 */
function startDeferredCastBehaviours(
    intervals: AbilityTimingInterval[],
    active: ActiveAbility,
    unit: Unit,
    ability: AbilityStatic,
    engine: EngineContext,
    prevTime: number,
    currentTime: number,
): void {
    for (const interval of intervals) {
        const behaviours = getEffectiveCastBehaviours(interval);
        if (!behaviours) continue;
        for (let bIdx = 0; bIdx < behaviours.length; bIdx++) {
            const entry = behaviours[bIdx]!;
            const start = castBehaviourStartsLate(entry, interval);
            if (start === null) continue;
            if (!(prevTime < start && start <= currentTime + BOUNDARY_EPSILON)) continue;
            if (active.setupFiredBehaviourKeys?.has(`${interval.id}_${bIdx}`)) continue;
            startCastBehaviourEntry(interval, entry, bIdx, active, unit, ability, engine);
        }
    }
}

/** onSetup for one cast behaviour entry, then its sustained registration or its one-shot tick. */
function startCastBehaviourEntry(
    interval: AbilityTimingInterval,
    entry: CastBehaviourEntry,
    bIdx: number,
    active: ActiveAbility,
    unit: Unit,
    ability: AbilityStatic,
    engine: EngineContext,
): void {
    const behaviourKey = `${interval.id}_${bIdx}`;
    const resolvedStart = resolveBehaviourTimingRef(entry.timingStart, interval.start, interval.end);
    const resolvedEnd = entry.timingEnd !== undefined
        ? resolveBehaviourTimingRef(entry.timingEnd, interval.start, interval.end)
        : null;

    const target = resolveCastBehaviourTarget(entry, interval, active, unit, ability, engine);

    if (!active.castBehaviourPayloads) active.castBehaviourPayloads = {};

    const setupCtx: import('../../abilities/castBehaviourTypes').CastBehaviourSetupContext = {
        caster: unit,
        abilityId: active.abilityId,
        abilityMode: resolveActiveAbilityMode(active, ability),
        target,
        allTargets: active.targets,
        castPayload: active.castPayload,
        behaviourPayload: active.castBehaviourPayloads[behaviourKey],
        setBehaviourPayload: (data) => { active.castBehaviourPayloads![behaviourKey] = data; },
        engine,
        onProjectileHit: interval.onProjectileHit,
        windowSeconds: Math.max(0, (resolvedEnd ?? interval.end) - resolvedStart),
    };
    if (!active.setupFiredBehaviourKeys) active.setupFiredBehaviourKeys = new Set();
    // Each entry starts once per cast. `+= dt` drift can make one tick's prevElapsed land a ULP below the
    // previous tick's nextElapsed, so an interval starting exactly there "enters" on two ticks running; without
    // this, a one-shot entry (e.g. a SpawnUnits batch) would fire twice.
    if (active.setupFiredBehaviourKeys.has(behaviourKey)) return;
    active.setupFiredBehaviourKeys.add(behaviourKey);
    entry.behaviour.onSetup?.(setupCtx);

    if (resolvedEnd !== null) {
        unit.activeCastBehaviours.set(castBehaviourRecordKey(active.abilityId, behaviourKey), {
            behaviourKey,
            entry,
            intervalStart: resolvedStart,
            intervalEnd: resolvedEnd,
            caster: unit,
            active,
            targetDef: interval.targetDef,
            onProjectileHit: interval.onProjectileHit,
            fireOnHitAtFirstTick: !entry.behaviour.handlesOnProjectileHit && (interval.onProjectileHit?.length ?? 0) > 0,
        });
    } else {
        const tickCtx: import('../../abilities/castBehaviourTypes').CastBehaviourTickContext = {
            caster: unit,
            abilityId: active.abilityId,
            abilityMode: resolveActiveAbilityMode(active, ability),
            target,
            allTargets: active.targets,
            castPayload: active.castPayload,
            behaviourPayload: active.castBehaviourPayloads[behaviourKey],
            setBehaviourPayload: (data) => { active.castBehaviourPayloads![behaviourKey] = data; },
            engine,
            windowProgress: 0,
            prevWindowProgress: 0,
            isFirstTick: true,
            isLastTick: true,
        };
        entry.behaviour.onTick?.(tickCtx);
    }
}

/**
 * After a snapshot restore, rebuild `unit.activeCastBehaviours` records for this cast's sustained
 * behaviours that were mid-window: their `onSetup` already fired (serialized `setupFiredBehaviourKeys`),
 * and neither their window nor their interval had ended at `prevElapsed`. Mirrors the registration in
 * `fireIntervalEntry` without re-running `onSetup`, so the restored engine ticks the same behaviours as
 * the one that never restored. `tickUnitActiveAbilities` clears the unit flag after the pass.
 */
export function rehydrateSustainedCastBehaviours(
    unit: Unit,
    active: ActiveAbility,
    intervals: AbilityTimingInterval[],
    prevElapsed: number,
): void {
    const fired = active.setupFiredBehaviourKeys;
    if (!fired || fired.size === 0) return;
    for (const interval of intervals) {
        if (prevElapsed < interval.start || prevElapsed >= interval.end) continue;
        const behaviours = getEffectiveCastBehaviours(interval);
        if (!behaviours) continue;
        for (let bIdx = 0; bIdx < behaviours.length; bIdx++) {
            const entry = behaviours[bIdx]!;
            const behaviourKey = `${interval.id}_${bIdx}`;
            const recordKey = castBehaviourRecordKey(active.abilityId, behaviourKey);
            if (!fired.has(behaviourKey) || unit.activeCastBehaviours.has(recordKey)) continue;
            if (entry.timingEnd === undefined) continue;
            const resolvedStart = resolveBehaviourTimingRef(entry.timingStart, interval.start, interval.end);
            const resolvedEnd = resolveBehaviourTimingRef(entry.timingEnd, interval.start, interval.end);
            if (prevElapsed >= resolvedEnd) continue;
            unit.activeCastBehaviours.set(recordKey, {
                behaviourKey,
                entry,
                intervalStart: resolvedStart,
                intervalEnd: resolvedEnd,
                caster: unit,
                active,
                targetDef: interval.targetDef,
                onProjectileHit: interval.onProjectileHit,
                fireOnHitAtFirstTick: !entry.behaviour.handlesOnProjectileHit && (interval.onProjectileHit?.length ?? 0) > 0,
                firstTickDone: true,
            });
        }
    }
}

/**
 * The first label in `missingLabels` among the select intervals a select gate defers (the gated select
 * and any later interval starting at the same time), in interval order. Undefined when none is missing.
 */
function findMissingGatedSelectLabel(
    intervals: AbilityTimingInterval[],
    gatedIntervalId: string,
    missingLabels: readonly string[],
): string | undefined {
    for (const id of selectGateDeferredIds(intervals, gatedIntervalId)) {
        const def = intervals.find((i) => i.id === id)?.targetDef;
        if (def && isSelectTargetDef(def) && missingLabels.includes(def.label)) return def.label;
    }
    return undefined;
}

/**
 * Re-runs `validatePick` for each select interval entering on this tick, against the pick the cast
 * holds (`targetsByLabel`, or the positional target for legacy orders). A pick can become illegal
 * between ordering and entry, for example when the rock it targets has been removed. Returns true if
 * any entering pick is now rejected. A pick that is absent is skipped here; the entry invariant
 * check in the tick loop reports that case.
 *
 * An entering select whose label is in `active.missingSelectLabels` (the order lacks that pick and
 * none arrived at the missing-pick pause) also returns true, for selects with or without
 * `validatePick`. That check reads only the serialized `missingSelectLabels`, never `targetsByLabel`,
 * which does not survive a snapshot.
 */
function hasRejectedEnteringSelectPick(
    intervals: AbilityTimingInterval[],
    entered: ReadonlySet<string>,
    active: ActiveAbility,
    unit: Unit,
    ability: AbilityStatic,
    engine: EngineContext,
): boolean {
    let selectDefs: SelectTargetDef[] | null = null;
    for (const interval of intervals) {
        if (!entered.has(interval.id)) continue;
        const def = interval.targetDef;
        if (!def || !isSelectTargetDef(def)) continue;
        if (active.missingSelectLabels?.includes(def.label)) return true;
        if (!def.validatePick) continue;
        const collected = active.targetsByLabel ?? {};
        let pick: ResolvedTarget | undefined = collected[def.label];
        if (pick === undefined) {
            if (selectDefs === null) selectDefs = getSelectTargetDefsFromTimings(ability, unit, engine);
            const idx = selectDefs.findIndex((d) => d.label === def.label);
            pick = idx >= 0 ? active.targets[idx] : undefined;
        }
        if (pick === undefined) continue;
        if (!def.validatePick({ caster: unit, engine, pick, collectedTargets: collected })) return true;
    }
    return false;
}

/**
 * Timeline boundaries inside a step window, for `planStepPieces`. Returns offsets (local seconds from
 * `windowStartLocalTime`, ascending, strictly inside `(0, windowLength)`) at which any of the unit's active casts
 * enters or leaves a timing interval. Pure read; a cast whose ability is unknown contributes nothing.
 */
export function collectAbilityBoundaryOffsets(
    unit: Unit,
    engine: EngineContext,
    windowStartLocalTime: number,
    windowLength: number,
): number[] {
    const out: number[] = [];
    for (const active of unit.activeAbilities) {
        const ability = getAbility(active.abilityId);
        if (!ability) continue;
        const elapsedAtStart = windowStartLocalTime - active.startTime;
        const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, unit, engine));
        for (const interval of intervals) {
            for (const edge of [interval.start, interval.end]) {
                const offset = edge - elapsedAtStart;
                if (offset > 0 && offset < windowLength) out.push(offset);
            }
        }
    }
    out.sort((a, b) => a - b);
    return out;
}

/**
 * Advance all active abilities for `unit` by `dt` seconds.
 * Invokes cast behaviour hooks, emitter lifecycle, evade-break notifications,
 * and fires ON_CAST_TICK / ON_CAST_END ability events.
 *
 * @param onNaturalCompletion - called when an ability completes by duration (not cancel/interrupt).
 */
export function tickUnitActiveAbilities(
    unit: Unit,
    dt: number,
    engine: EngineContext,
    onNaturalCompletion: () => void,
): void {
    if (unit.activeAbilities.length === 0) return;

    // Local step: the cast timeline runs on the unit's own clock (see game/time/AGENTS.md). Stub engines whose
    // unit clock was never started keep the caller's `dt`. A frozen unit (step 0) does not advance its casts.
    const stepDt = unit.localClockActive ? unit.localStep : dt;
    if (unit.localClockActive && !(stepDt > 0)) return;

    const completed: number[] = [];
    // Casts that fizzled this tick. They are removed after the loop, so indices stay valid until then.
    const fizzled: ActiveAbility[] = [];

    for (let i = 0; i < unit.activeAbilities.length; i++) {
        const active = unit.activeAbilities[i];
        const ability = getAbility(active.abilityId);
        if (!ability) {
            completed.push(i);
            continue;
        }

        const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, unit, engine));

        // Select gate (see findSelectGateSplit). A tick resumes from the split point left by the
        // previous tick, if any. It is cut short at the start of the next interactive select, so that
        // effects scheduled at or before that start run first. The select enters on the following tick.
        const resumedFromGate = active.processedElapsed !== undefined;
        // Captured before the gate fields are rewritten below: the select the previous tick held back.
        const resumedGateId = active.pendingSelectGate;
        const { prevElapsed: prevTime, nextElapsed: realNextTime } = computeTickElapsed(
            localNow(unit, engine.gameTime),
            stepDt,
            active.startTime,
            active.processedElapsed,
        );
        const gateSplit = findSelectGateSplit(intervals, prevTime, realNextTime);
        const currentTime = gateSplit ? gateSplit.elapsed : realNextTime;
        // Duration of this cast's processed window. It equals dt except on split and resumed ticks.
        const windowDt = gateSplit !== null || resumedFromGate ? currentTime - prevTime : stepDt;
        if (gateSplit) {
            active.processedElapsed = gateSplit.elapsed;
            active.pendingSelectGate = gateSplit.intervalId;
        } else {
            delete active.processedElapsed;
            delete active.pendingSelectGate;
        }
        const safePrevTime = Math.max(0, prevTime);
        if (unit.castBehavioursNeedRehydrate) {
            rehydrateSustainedCastBehaviours(unit, active, intervals, safePrevTime);
        }

        // Use unclamped prevTime for entry/exit detection so intervals starting at t=0
        // are correctly detected as "entered" on the first tick (safePrevTime would be 0,
        // making a [0, end) interval appear already active and suppressing emitter creation).
        const entered = enteredTimingIds(prevTime, currentTime, intervals);
        if (resumedGateId !== undefined) {
            // Resumed tick: the intervals held back on the gate tick enter now. A short one (a one-tick
            // select) is no longer active at currentTime, so enteredTimingIds misses it; force it. It is
            // active at prevTime and not at currentTime, so it also exits on this tick, like a one-shot entry.
            for (const id of selectGateDeferredIds(intervals, resumedGateId)) entered.add(id);
        }
        if (gateSplit) {
            // Gate tick: the split point is the gated select's start, so that select (and anything declared
            // after it that starts at the same elapsed time) is active here. It must not enter on this tick,
            // because the lookahead has not paused for it yet. It enters on the resumed tick instead.
            for (const id of selectGateDeferredIds(intervals, gateSplit.intervalId)) entered.delete(id);

            // Missing-pick pause: the gated select's pick is not in the order (the previewed cast ended before
            // reaching it). Ask the owner now, before the select enters on the next tick; the order batch
            // commits at the end of this tick, so an `updateTargets` order applies at the top of the next one.
            // A caster nobody controls gets no pause: the select fizzles the cast on entry instead.
            // Reads only the serialized `missingSelectLabels`, never `targetsByLabel`.
            if (
                active.missingSelectLabels !== undefined
                && active.awaitingPickLabel === undefined
                && unit.isAlive()
                && unit.isPlayerControlled()
            ) {
                const missingLabel = findMissingGatedSelectLabel(
                    intervals,
                    gateSplit.intervalId,
                    active.missingSelectLabels,
                );
                if (missingLabel !== undefined) {
                    active.awaitingPickLabel = missingLabel;
                    engine.requestMissingPickPause(unit);
                }
            }
        }
        const exited = exitedTimingIds(prevTime, currentTime, intervals);

        // A select pick that is no longer legal fizzles the whole cast. Nothing from this tick applies,
        // and the cast is removed after the loop (fizzleUnitActiveAbility).
        if (hasRejectedEnteringSelectPick(intervals, entered, active, unit, ability, engine)) {
            fizzled.push(active);
            continue;
        }

        // Emitter entry/exit loop + castBehaviour entry (via fireIntervalEntry).
        for (const interval of intervals) {
            if (entered.has(interval.id)) {
                // Picks only: a confirm (`confirmRadius`) carries no pick, so a real cast may enter it without one.
                if (interval.targetDef && isSelectTargetDef(interval.targetDef) && active.targetsByLabel !== undefined) {
                    const label = interval.targetDef.label;
                    if (active.targetsByLabel[label] === undefined) {
                        console.error(
                            `[unitAbilityTick] Select interval "${interval.id}" entered without resolved label "${label}" during interactive preview (ability ${active.abilityId}). Lookahead invariant violated.`,
                        );
                        continue;
                    }
                }
                // Apply per-label movement re-input when a select interval fires.
                // Lunge abilities defer until cooldown (post-lunge / post-lock) and repath then.
                if (interval.targetDef?.kind === 'select' && active.movementByLabel) {
                    const enteredLabel = interval.targetDef.label;
                    const enteredMov = active.movementByLabel[enteredLabel];
                    if (enteredMov && enteredMov.movePath.length > 0) {
                        if (ability.lunge != null) {
                            // Drop any deferred-targeting ghost path; keep walkIntent + label for cooldown flush.
                            unit.invalidateMovementPath();
                        } else {
                            applyMovementByLabelEntry(unit, enteredMov, engine, { repathFromCurrent: false });
                            delete active.movementByLabel[enteredLabel];
                        }
                    }
                }
                // Lunge: apply queued ITS movement when cooldown begins (movement lock releases).
                // A walk from the same order resumes via Unit.walkIntent + auto-repath once speed > 0
                // (an older walk already ended on the first displaced tick: endWalkQueuedBeforeCast).
                if (
                    ability.lunge != null
                    && interval.abilityPhase === AbilityPhase.Cooldown
                    && active.movementByLabel
                ) {
                    flushMovementByLabel(unit, active, engine, { repathFromCurrent: true });
                }
                fireIntervalEntry(interval, active, unit, ability, engine, stepDt);
            }
            if (interval.emitterDef && exited.has(interval.id)) {
                const key = interval.id;
                const emitter = unit.activeTimingEmitters.get(key);
                if (emitter) {
                    emitter.active = false;
                    unit.activeTimingEmitters.delete(key);
                }
            }
        }

        // ITS final-move pause: the move queued there starts when the cast crosses that point.
        applyFinalMoveOnCrossing(unit, active, intervals, prevTime, currentTime, engine);

        // castBehaviours whose own start time is crossed this tick (staggered one-shots, late windows).
        startDeferredCastBehaviours(intervals, active, unit, ability, engine, prevTime, currentTime);

        // castBehaviours: interval exit (sustained)
        for (const interval of intervals) {
            const effectiveBehavioursExit = getEffectiveCastBehaviours(interval);
            if (!effectiveBehavioursExit) continue;
            for (let bIdx = 0; bIdx < effectiveBehavioursExit.length; bIdx++) {
                const entry = effectiveBehavioursExit[bIdx]!;
                if (!exited.has(interval.id)) continue;
                const behaviourKey = `${interval.id}_${bIdx}`;
                const recordKey = castBehaviourRecordKey(active.abilityId, behaviourKey);
                const rec = unit.activeCastBehaviours.get(recordKey);
                if (!rec) continue;
                const target = resolveCastBehaviourTarget(entry, interval, active, unit, ability, engine);
                const tickCtx: import('../../abilities/castBehaviourTypes').CastBehaviourTickContext = {
                    caster: unit,
                    abilityId: active.abilityId,
                    abilityMode: resolveActiveAbilityMode(active, ability),
                    target,
                    allTargets: active.targets,
                    castPayload: active.castPayload,
                    behaviourPayload: active.castBehaviourPayloads?.[behaviourKey],
                    setBehaviourPayload: (data) => { if (!active.castBehaviourPayloads) active.castBehaviourPayloads = {}; active.castBehaviourPayloads[behaviourKey] = data; },
                    engine,
                    windowProgress: 1,
                    prevWindowProgress: Math.max(0, Math.min(1, (rec.intervalEnd - rec.intervalStart) > 0 ? ((currentTime - rec.intervalStart) / (rec.intervalEnd - rec.intervalStart) - windowDt / (rec.intervalEnd - rec.intervalStart)) : 1)),
                    // A window that entered on this same tick has not had its first tick yet. This happens to a
                    // window shorter than a tick, or to one just after a select gate (the resumed tick also covers
                    // the rest of the gate tick). Its exit is then its first tick too, so `Instant` still fires.
                    isFirstTick: !rec.firstTickDone,
                    isLastTick: true,
                };
                entry.behaviour.onTick?.(tickCtx);
                unit.activeCastBehaviours.delete(recordKey);
            }
        }

        // Reaction frames: a Reactable ability's interval opening/closing pauses threatened players who can react.
        if (ability.reactable) {
            for (const interval of intervals) {
                const frame = interval.reactionFrame;
                if (!frame || !(frame.at === 'start' ? entered : exited).has(interval.id)) continue;
                const area = frame.area({
                    caster: unit,
                    engine,
                    targets: active.targets,
                    abilityId: active.abilityId,
                    castPayload: active.castPayload,
                });
                if (area) requestReactionFrame(engine, { sourceUnitId: unit.id, area, label: active.abilityId });
            }
        }

        // conditionalCancel: evaluated on interval exit (after cast behaviour exit hooks). Skipped when the cast's
        // decision point was already offered (`decisionPointConsumed`). While the unit's order pauses are held the
        // cast keeps ticking: the decision goes to `offerHeldDecision` if that is set, else it is skipped (the
        // Active Frame Time Lock offers it itself on release).
        const pauseHeld = engine.isUnitOrderPauseHeld?.(unit.id) ?? false;
        if (
            !active.conditionalCancelPaused
            && active.decisionPointConsumed !== true
            && (!pauseHeld || engine.offerHeldDecision)
        ) {
            for (const interval of intervals) {
                if (!exited.has(interval.id)) continue;
                const cc = interval.conditionalCancel;
                if (!cc) continue;
                // The first def in the `orElse` chain that holds and has an eligible follow-up pauses the cast.
                const { def: fired, conditionMet } = resolveFiringConditionalCancel(cc, unit, active, engine);
                if (fired && pauseHeld) {
                    engine.offerHeldDecision?.(unit, active, fired);
                    break;
                }
                if (fired) {
                    active.conditionalCancelPaused = true;
                    active.conditionalCancelTagFilter = fired.abilityTagFilter ? [...fired.abilityTagFilter] : undefined;
                    active.conditionalCancelFollowUp = fired.followUpDefault;
                    engine.requestConditionalCancelPause(unit);
                    break;
                }
                // A condition held but nothing may follow: skip the pause (same outcome as Pass).
                if (conditionMet) break;
            }
        }

        if (active.conditionalCancelPaused) {
            continue;
        }

        // Distance-break: detect target moving out of tether range and notify behaviours.
        // Must run before updateTelegraphTracking so the ability payload is the first thing updated.
        // Evade-break (evade ability) is handled by the loop below.
        const distBreak = detectAndFreezeTelegraphDistanceBreak(unit, active, ability, currentTime, engine);
        if (distBreak) {
            for (const [recordKey, rec] of unit.activeCastBehaviours) {
                if (rec.active !== active) continue;
                const behaviourKey = rec.behaviourKey ?? recordKey;
                const fallback = rec.active.targets[rec.entry.targetIndex ?? 0];
                if (fallback?.type !== 'unit' || fallback.unitId !== distBreak.unitId) continue;
                const baseCtx: CastBehaviourBaseContext = {
                    caster: unit,
                    abilityId: active.abilityId,
                    abilityMode: resolveActiveAbilityMode(active, ability),
                    target: fallback,
                    allTargets: active.targets,
                    castPayload: active.castPayload,
                    behaviourPayload: active.castBehaviourPayloads?.[behaviourKey],
                    setBehaviourPayload: (data) => {
                        if (!active.castBehaviourPayloads) active.castBehaviourPayloads = {};
                        active.castBehaviourPayloads[behaviourKey] = data;
                    },
                    engine: engine as unknown as AbilityEngineContext,
                };
                rec.entry.behaviour.onTargetEvade?.(distBreak.unitId, distBreak.frozenAt, baseCtx);
            }
            // Downgrade active.targets / targetsByLabel to a pixel target at the frozen position.
            // Mirrors the evade-break downgrade below — both events must produce a pixel target so
            // MeleeAttack.onTick uses the frozen aim point rather than the unit's live position.
            const frozenPixel: ResolvedTarget = { type: 'pixel', position: distBreak.frozenAt };
            for (let ti = 0; ti < active.targets.length; ti++) {
                const t = active.targets[ti];
                if (t?.type === 'unit' && t.unitId === distBreak.unitId) {
                    active.targets[ti] = frozenPixel;
                }
            }
            if (active.targetsByLabel) {
                for (const label of Object.keys(active.targetsByLabel)) {
                    const t = active.targetsByLabel[label];
                    if (t?.type === 'unit' && t.unitId === distBreak.unitId) {
                        active.targetsByLabel[label] = frozenPixel;
                    }
                }
            }
        }

        updateTelegraphTracking(unit, active, ability, currentTime, engine);
        // 'tracking'-tagged windows: the ability re-aims at its target (see AbilityTimingTag).
        if (ability.onTrackingTick && isInTrackingWindow(intervals, currentTime)) {
            ability.onTrackingTick(engine, unit, active);
        }

        // castBehaviours: evade-break on interval enter (declarative and legacy paths)
        // TODO: remove isLegacyEvade branch when all evade abilities use declarative evadeEffect intervals
        for (const interval of intervals) {
            if (!entered.has(interval.id)) continue;
            const isDeclarativeEvade = interval.evadeEffect === true;
            const isLegacyEvade =
                !active.evadeFired &&
                abilityHasTag(active.abilityId, 'evade') &&
                (interval.abilityPhase === AbilityPhase.Active || interval.tags?.includes('iframe') === true);
            if (!isDeclarativeEvade && !isLegacyEvade) continue;

            active.evadeFired = true;
            const snapshot = { x: unit.x, y: unit.y };
            for (const otherUnit of engine.units) {
                if (otherUnit.id === unit.id) continue;
                for (const [recordKey, rec] of otherUnit.activeCastBehaviours) {
                    const behaviourKey = rec.behaviourKey ?? recordKey;
                    // Resolve the target for this behaviour, checking targetsByLabel first.
                    const evadeFallback = rec.active.targets[rec.entry.targetIndex ?? 0];
                    let behaviourTarget = evadeFallback;
                    const evadeTargetDef = rec.targetDef;
                    if (evadeTargetDef) {
                        if (isSelectTargetDef(evadeTargetDef)) {
                            behaviourTarget = rec.active.targetsByLabel?.[evadeTargetDef.label] ?? evadeFallback;
                        } else if (isHitTargetDef(evadeTargetDef)) {
                            for (const label of evadeTargetDef.labels) {
                                const r = rec.active.targetsByLabel?.[label];
                                if (r !== undefined) { behaviourTarget = r; break; }
                            }
                        }
                    }
                    if (behaviourTarget?.type !== 'unit' || behaviourTarget.unitId !== unit.id) continue;
                    const baseCtx: CastBehaviourBaseContext = {
                        caster: otherUnit,
                        abilityId: rec.active.abilityId,
                        abilityMode: resolveActiveAbilityMode(rec.active, getAbility(rec.active.abilityId)),
                        target: behaviourTarget,
                        allTargets: rec.active.targets,
                        castPayload: rec.active.castPayload,
                        behaviourPayload: rec.active.castBehaviourPayloads?.[behaviourKey],
                        setBehaviourPayload: (data) => {
                            if (!rec.active.castBehaviourPayloads) rec.active.castBehaviourPayloads = {};
                            rec.active.castBehaviourPayloads[behaviourKey] = data;
                        },
                        engine: engine as unknown as AbilityEngineContext,
                    };
                    rec.entry.behaviour.onTargetEvade?.(unit.id, snapshot, baseCtx);

                    // Also downgrade active.targets / active.targetsByLabel so they become the
                    // single source of truth for evade state (pixel target at frozen position).
                    for (let ti = 0; ti < rec.active.targets.length; ti++) {
                        const t = rec.active.targets[ti];
                        if (t?.type === 'unit' && t.unitId === unit.id) {
                            rec.active.targets[ti] = { type: 'pixel', position: snapshot };
                        }
                    }
                    if (rec.active.targetsByLabel) {
                        for (const label of Object.keys(rec.active.targetsByLabel)) {
                            const t = rec.active.targetsByLabel[label];
                            if (t?.type === 'unit' && t.unitId === unit.id) {
                                rec.active.targetsByLabel[label] = { type: 'pixel', position: snapshot };
                            }
                        }
                    }
                }
                for (const otherActive of otherUnit.activeAbilities) {
                    const otherAbility = getAbility(otherActive.abilityId);
                    if (!otherAbility) continue;
                    lockTelegraphOnTargetEvade(
                        otherUnit,
                        otherActive,
                        otherAbility,
                        unit.id,
                        snapshot,
                        getCastElapsed(otherUnit, otherActive, engine),
                        engine,
                    );
                }
            }
        }

        // castBehaviours: per-tick for active sustained behaviours belonging to this cast
        for (const [recordKey, rec] of unit.activeCastBehaviours) {
            if (rec.active !== active) continue;
            const behaviourKey = rec.behaviourKey ?? recordKey;
            const windowLen = rec.intervalEnd - rec.intervalStart;
            const rawProgress = windowLen > 0 ? (currentTime - rec.intervalStart) / windowLen : 1;
            const rawPrevProgress = windowLen > 0 ? (safePrevTime - rec.intervalStart) / windowLen : 0;
            // A windowed behaviour whose own window ends inside its interval (a numeric timingEnd) gets its
            // last tick here, on the tick its window ends. Windows that end with the interval are finalized
            // by the interval-exit loop above, which has already removed their record by this point.
            const windowEnded = windowLen > 0 && rawProgress >= 1;
            const fallbackTarget =
                active.targets[rec.entry.targetIndex ?? 0] ??
                active.targets[0] ??
                ({ type: 'pixel' as const, position: { x: unit.x, y: unit.y } });
            const intervalForTarget = rec.targetDef
                ? ({ targetDef: rec.targetDef } as import('../../abilities/abilityTimings').AbilityTimingInterval)
                : ({} as import('../../abilities/abilityTimings').AbilityTimingInterval);
            const target = rec.targetDef
                ? resolveCastBehaviourTarget(rec.entry, intervalForTarget, active, unit, ability, engine)
                : fallbackTarget;
            const tickCtx: import('../../abilities/castBehaviourTypes').CastBehaviourTickContext = {
                caster: unit,
                abilityId: active.abilityId,
                abilityMode: resolveActiveAbilityMode(active, ability),
                target,
                allTargets: active.targets,
                castPayload: active.castPayload,
                behaviourPayload: active.castBehaviourPayloads?.[behaviourKey],
                setBehaviourPayload: (data) => {
                    if (!active.castBehaviourPayloads) active.castBehaviourPayloads = {};
                    active.castBehaviourPayloads[behaviourKey] = data;
                },
                engine,
                windowProgress: Math.max(0, Math.min(1, rawProgress)),
                prevWindowProgress: Math.max(0, Math.min(1, rawPrevProgress)),
                // The record's own flag, not the clock: cast elapsed is a long `+= dt` sum, so a tick can land a
                // hair past the window start. A time test (`prev <= start + epsilon`) then also passes on the next
                // tick, and a one-shot `at('start')` behaviour fired twice (Gather Stone: rock -> gravel -> dirt).
                isFirstTick: !rec.firstTickDone && rawProgress > 0,
                isLastTick: windowEnded,
                localDt: windowDt,
            };
            rec.entry.behaviour.onTick?.(tickCtx);
            if (tickCtx.isFirstTick) rec.firstTickDone = true;
            if (windowEnded) unit.activeCastBehaviours.delete(recordKey);
            if (rec.fireOnHitAtFirstTick && tickCtx.isFirstTick && rec.onProjectileHit?.length) {
                const contextTargetUnit =
                    target.type === 'unit' ? engine.getUnit(target.unitId!) : undefined;
                const contextTarget: { x: number; y: number; radius: number } | undefined =
                    contextTargetUnit ??
                    (target.type === 'pixel' && target.position
                        ? { x: target.position.x, y: target.position.y, radius: 0 }
                        : undefined);
                applyVisualEffectDefs(
                    rec.onProjectileHit,
                    unit,
                    engine,
                    contextTarget ? { target: contextTarget } : undefined,
                );
            }
        }

        // Windup lunge: physically advance caster toward lunge target during the windup phase.
        if (ability.lunge) {
            const windupInterval = intervals.find(i => i.abilityPhase === AbilityPhase.Windup);
            if (windupInterval && currentTime > 0 && currentTime <= windupInterval.end) {
                const lungePayload = active.castPayload as WindupLungePayload | undefined;
                if (lungePayload?.effectiveLungeDistance && lungePayload.effectiveLungeDistance > 0) {
                    advanceWindupLunge(unit, lungePayload, ability, currentTime, windupInterval.end, engine);
                }
            }
        }

        triggerAbilityEvent({
            engine,
            caster: unit,
            ability,
            activeAbility: active,
            targets: active.targets,
            eventType: AbilityEventType.ON_CAST_TICK,
            prevTime: safePrevTime,
            currentTime,
        });

        const totalDuration = getTotalAbilityDurationForCast(ability, unit, engine);
        if (currentTime >= totalDuration) {
            completed.push(i);
        }
    }
    // Every cast had its restore pass this tick (rehydrateSustainedCastBehaviours).
    unit.castBehavioursNeedRehydrate = false;

    for (let i = completed.length - 1; i >= 0; i--) {
        const completedIndex = completed[i];
        if (completedIndex === undefined) continue;
        const active = unit.activeAbilities[completedIndex];
        if (!active) continue;
        const ability = getAbility(active.abilityId);
        if (ability) {
            const elapsed = Math.max(0, getCastElapsed(unit, active, engine));
            triggerAbilityEvent({
                engine,
                caster: unit,
                ability,
                activeAbility: active,
                targets: active.targets,
                eventType: AbilityEventType.ON_CAST_END,
                prevTime: elapsed,
                currentTime: elapsed,
            });
        }
        // Safety net: if a lunge cast never entered cooldown, still release queued ITS walk.
        if (ability?.lunge != null && active.movementByLabel) {
            flushMovementByLabel(unit, active, engine, { repathFromCurrent: true });
        }
        // A finished cast never clears the walk: the move target stays for the next order (abilities/AGENTS.md).
        applyFinalMoveOnCompletion(unit, active, engine);
        onConjuredWeaponCastEnded(unit, active.abilityId, engine);
        onNaturalCompletion();
        unit.activeAbilities.splice(completedIndex, 1);
    }

    for (const fizzledCast of fizzled) {
        fizzleUnitActiveAbility(unit, fizzledCast, engine);
    }
}
