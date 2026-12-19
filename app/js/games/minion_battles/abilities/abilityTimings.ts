/**
 * Ability phase timings and colors for UI (e.g. segmented cooldown ring).
 * Supports legacy sequential `{ duration, abilityPhase }` rows and half-open
 * intervals `[start, end)` with stable `id` for overlap and simulation hooks.
 */

import type { CastBehaviourEntry, CastBehaviour } from './castBehaviourTypes';
import type { TimingTargetDef } from './timingTargetDef';
import { isSelectTargetDef } from './timingTargetDef';
import { getStepLungeBehaviour } from './stepLunge';
import type { AbilityTag } from './Ability';
import { applyComboGrantToTimings } from './comboCancel/applyComboGrant';
import { formatComboClassList, parseComboClassFilterTag, type ComboClass, type ComboClassFilterTag, type ComboClassSource } from './comboCancel/comboClasses';
import type { ReactionFrameDef } from '../game/reactions/reactionFrame';
import type { Unit } from '../game/units/Unit';
import type { EngineContext } from '../game/EngineContext';
import type { ResolvedTarget } from '../game/types';
import type { VisualEffectDef } from '../game/effects/visualEffectDef';
import type { EffectProperties } from '../game/effects/effectProperties';
import type { PauseBehaviour } from '../game/effects/pauseBehaviour';

/** Phase of an ability's execution (for segment coloring). */
export enum AbilityPhase {
    Windup = 'windup',
    Active = 'active',
    Cooldown = 'cooldown',
    CoopCooldown = 'coopCooldown',
    Waiting = 'waiting',
}

/**
 * Modifier tags on a timing interval that refine how it behaves and displays.
 * - `'iframe'`      — invincibility frames (unit cannot be hit; `unitHasIFrames` reads the tag); renders green. Tooltips call it {Dodge}.
 * - `'juggernaut'`  — defensive stance (shield active); renders sky-blue. The caster ignores hard CC
 *   (stun, knockback, lift, interrupts), nudges, and terrain hazards (drowning, wall ejection and their damage);
 *   see `isUnitInJuggernautWindow` / `isUnitImmuneToTerrainHazards`. Tag a whole cast with
 *   {@link withJuggernautBeforeCooldown}.
 * - `'tracking'`    — the cast keeps re-aiming at its target unit while this window runs (tooltips call it
 *   {Tracking}); renders orange. The engine calls `AbilityStatic.onTrackingTick` every tick inside the window
 *   (see {@link isInTrackingWindow}); once it closes, the aim holds.
 */
export type AbilityTimingTag = 'iframe' | 'juggernaut' | 'tracking';

/**
 * Legacy sequential segment: interpreted as non-overlapping blocks in declaration order.
 */
export interface AbilityTiming {
    duration: number;
    abilityPhase: AbilityPhase;
}

/**
 * Declarative emitter definition for a timing window.
 * When the timing window opens the engine automatically creates and registers
 * the appropriate EffectEmitter; when it closes the emitter is deactivated.
 */
/** Fields shared across all emitter modes. */
type EmitterDefShared = {
    /**
     * Duration in seconds of each spawned Effect. Default 1.
     * Use this instead of hardcoding duration inside effectData.
     */
    effectDuration?: number;
    /** Clock for spawned effects and the emitter cadence/lifetime: 'wall' (default), 'world' or 'owner' (the caster). */
    timeDomain?: 'wall' | 'world' | 'owner';
    /**
     * While the simulation is halted (pause plane). Default `'continue'` for ability-timing emitters, so windups
     * and channels stay readable while paused. See `game/effects/pauseBehaviour.ts`.
     */
    pauseBehaviour?: PauseBehaviour;
    /**
     * When true, the engine merges { bodyColor, radius, characterSpriteKey } from the
     * caster unit into effectData at window-open time. Useful for afterimage-style trails
     * where the visual must match the specific unit running the ability.
     * Static effectData fields take precedence over auto-resolved values.
     */
    useCasterVisualData?: boolean;
    /**
     * Named SpriteEffectDef id (key in SPRITE_EFFECT_DEFS). When set, the emitter
     * automatically uses `effectType: 'SpriteEffect'` with `effectData: { defId }`.
     * Provide this instead of spelling out effectType + effectData for sprite-based visuals.
     * Overrides `effectType` and merges with any explicit `effectData`.
     */
    spriteEffectId?: string;
    /** Typed per-instance visual properties forwarded to Effects spawned by this emitter. */
    effectProperties?: EffectProperties;
    /**
     * Declarative visual effects applied via `applyVisualEffectDefs` when this timing
     * window opens. Evaluated once at window-entry time (not per-tick).
     * Use `effectPosition` to control spawn position ('caster' is default).
     */
    visualEffects?: VisualEffectDef[];
    /**
     * Which position to use for the timing emitter and for `visualEffects`.
     * - `'caster'` (default) — spawn at the caster's position; emitter follows the caster.
     * - `'target'`           — spawn at the primary target's position (first resolved target).
     */
    effectPosition?: 'caster' | 'target';
    /**
     * Optional merge into `effectData` when the timing window opens (e.g. Ability Mode → field direction).
     */
    resolveEffectData?: (ctx: { abilityMode?: string }) => Record<string, unknown>;
};

export type AbilityTimingEmitterDef = EmitterDefShared & (
    | {
        mode: 'instant';
        /** effectType string matching an effectDefRegistry key. Omit when spriteEffectId is set. */
        effectType?: string;
        effectData?: Record<string, unknown>;
        /** Emit N copies at once. Default 1. */
        count?: number;
      }
    | {
        mode: 'interval';
        intervalSeconds: number;
        /** effectType string matching an effectDefRegistry key. Omit when spriteEffectId is set. */
        effectType?: string;
        effectData?: Record<string, unknown>;
        /** Optional radius passed to Effect.effectRadius (for size-dependent visuals). */
        effectRadius?: number;
        /** When true, fires the first effect on the very first game tick (seeds accumulator). */
        fireImmediately?: boolean;
      }
    | {
        mode: 'continuous';
        /** effectType string matching an effectDefRegistry key. Omit when spriteEffectId is set. */
        effectType?: string;
        effectData?: Record<string, unknown>;
        /** Legacy: `false` means `pauseBehaviour: 'hold'`. Prefer `pauseBehaviour`. */
        emitWhilePaused?: boolean;
        /** Emit every N render frames. Default 1. */
        emitIntervalFrames?: number;
      }
);

/** Context passed to a `ConditionalCancelDef.condition` function. */
export interface ConditionalCancelConditionContext {
    caster: Unit;
    engine: EngineContext;
    targets: ResolvedTarget[];
    abilityId: string;
}

/**
 * Definition for a mid-ability conditional cancel decision point.
 * Placed on a timing interval; evaluated when that interval exits.
 * If the condition returns true, the engine pauses and offers the unit a choice:
 *   - Pick an eligible ability → current cast cancelled, new ability starts.
 *   - Wait → current cast resumes (e.g. slingshot fires).
 */
export interface ConditionalCancelDef {
    /** Returns true to trigger the cancel decision. Evaluated at interval exit. */
    condition: (context: ConditionalCancelConditionContext) => boolean;
    /**
     * Tags that eligible abilities must ALL have. Ineligible abilities are grayed out. A `ComboClassFilterTag`
     * entry admits abilities of any of its combo classes (`comboCancel/comboClasses.ts`).
     * Undefined = no filter (all abilities selectable).
     */
    abilityTagFilter?: readonly (AbilityTag | ComboClassFilterTag)[];
    /**
     * When set, the UI starts this follow-up preview automatically at the pause instead of waiting
     * for a card click. `'same_ability'`: the paused ability's own follow-up (e.g. Throw Knife -> Throw Knife).
     * Copied onto the paused cast as `conditionalCancelFollowUp`. Undefined = no auto-start.
     */
    followUpDefault?: 'same_ability';
    /**
     * Tried when this def does not fire (its condition fails, or no ability may follow it): one interval exit,
     * one decision pause. A Combo grant placed on an interval that already has a cancel (Collapse's "Combos to
     * melee") goes first, with that cancel as its `orElse`, so the two never pause back to back.
     */
    orElse?: ConditionalCancelDef;
}

/**
 * The first def in `cc`'s `orElse` chain whose condition holds and that `accept` admits (default: any).
 * `conditionMet` reports whether any def's condition held, accepted or not.
 */
export function firstFiringConditionalCancel(
    cc: ConditionalCancelDef,
    context: ConditionalCancelConditionContext,
    accept?: (def: ConditionalCancelDef) => boolean,
): { def: ConditionalCancelDef | null; conditionMet: boolean } {
    let conditionMet = false;
    for (let def: ConditionalCancelDef | undefined = cc; def; def = def.orElse) {
        if (!def.condition(context)) continue;
        conditionMet = true;
        if (!accept || accept(def)) return { def, conditionMet };
    }
    return { def: null, conditionMet };
}

/**
 * Half-open interval [start, end) from ability start, seconds.
 * Declaration order matters when intervals overlap (UI merge: first-listed wins).
 */
export interface AbilityTimingInterval {
    id: string;
    start: number;
    end: number;
    abilityPhase: AbilityPhase;
    /** Modifier tags that refine display and engine behavior (e.g. 'iframe', 'juggernaut'). */
    tags?: readonly AbilityTimingTag[];
    /** Optional battle timeline tooltip title (defaults from phase + tags). */
    timelineLabel?: string;
    /** Optional battle timeline tooltip body. */
    timelineDescription?: string;
    /**
     * Where the enemy battle timeline draws this window's danger (red) bar. Default `'window'` spans the
     * whole window; `'end'` draws a short tick at the window's end, for windows that only aim/track and
     * release the attack as they close (e.g. a projectile fired when aiming finishes).
     */
    timelineDanger?: 'window' | 'end';
    /** Optional declarative emitter: engine auto-creates/deactivates it as this window opens/closes. */
    emitterDef?: AbilityTimingEmitterDef;
    castBehaviours?: CastBehaviourEntry[];
    /**
     * Per-timing target acquisition definition.
     * - `kind: 'select'` — the player must click to select a target using the specified hitbox.
     * - `kind: 'hit'`    — reuse a target already committed by a prior SelectTargetDef timing.
     */
    targetDef?: TimingTargetDef;
    /**
     * Shorthand for a single CastBehaviourEntry spanning the full timing window
     * (`timingStart: 'start'`, `timingEnd: 'end'`). Ignored if `castBehaviours` is also set.
     */
    behaviour?: CastBehaviour;
    /**
     * When true, the engine fires evade-break logic for the caster as soon as this
     * interval is entered. Use on the first Active (or Active+iframe-tagged) interval of any new evade ability.
     *
     * WARNING: applyCoopTailSplit creates new interval objects that do NOT preserve
     * castBehaviours, emitterDef, evadeEffect, targetDef, behaviour, tags, or any other
     * extension fields. CoopCooldown intervals must always be last and must have no
     * behavioral effects.
     */
    evadeEffect?: boolean;
    /**
     * Optional mid-ability decision point. Evaluated when this interval exits.
     * If condition returns true, the engine pauses for an ability-selection decision:
     *   - Pick eligible ability → cancel current cast, start new ability.
     *   - Wait → resume (e.g. slingshot fires on the next tick).
     * Does NOT trigger coop cancel. Compatible with checkpoints.
     */
    conditionalCancel?: ConditionalCancelDef;
    /**
     * Moves the "Pause for final move" pause into this window: cast seconds after the window's `start`. For a
     * cast the player should be able to walk through (Spirit Storm pauses just after its first pulse, so the
     * walk happens during the storm). Without it the pause sits at the cast's decision point (see
     * `findFinalMovePauseElapsed`). At most one interval per ability sets it.
     */
    finalMovePauseAt?: number;
    /**
     * Reaction frame: when this window opens (`at: 'start'`) or closes (`at: 'end'`), every player unit that
     * knows Reactions, has at least 1 Reflex and is inside `area` is paused to answer (see
     * `game/reactions/reactionFrame.ts`). Valid only on abilities with `reactable: true`
     * ({@link validateReactionFrames}). Not a CC interrupt. applyCoopTailSplit does NOT preserve this field.
     */
    reactionFrame?: ReactionFrameDef;
    /**
     * Visual effects spawned at the target position when this timing's hit resolves.
     * - Projectile abilities: fires when the projectile reaches its target (via ProjectileLaunchBehaviour).
     * - Instant abilities: fires at the first tick of this timing window.
     *
     * Only place this on Active intervals. applyCoopTailSplit does NOT preserve this field.
     */
    onProjectileHit?: VisualEffectDef[];
    /**
     * Marks this interval's `start` as the "no longer refundable" cutoff: once a cast's
     * elapsed time reaches this point, `refundAbilityCost` skips refunding the ability's
     * resource cost if the cast is cut short. At most one interval per ability should set
     * this — by convention, the ability's first Active-phase interval. See
     * `getDoNotRefundCutoffElapsed`.
     */
    doNotRefund?: boolean;
}

export type AbilityTimingEntry = AbilityTiming | AbilityTimingInterval;

export function isAbilityTimingInterval(e: AbilityTimingEntry): e is AbilityTimingInterval {
    return (
        typeof (e as AbilityTimingInterval).id === 'string' &&
        typeof (e as AbilityTimingInterval).start === 'number' &&
        typeof (e as AbilityTimingInterval).end === 'number'
    );
}

export function validateAbilityTimings(entries: AbilityTimingEntry[]): void {
    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (isAbilityTimingInterval(e)) {
            if (!(e.start < e.end)) {
                throw new Error(`abilityTimings[${i}] (${e.id}): start must be < end`);
            }
            if (e.start < 0) {
                console.warn(`abilityTimings[${i}] (${e.id}): negative start`);
            }
        } else if (e.duration <= 0) {
            throw new Error(`abilityTimings[${i}]: legacy duration must be positive`);
        }
    }
}

/**
 * Throws when an interval declares a `reactionFrame` on an ability that is not `reactable`.
 * Call with the ability's resolved intervals (e.g. from `defineAbility`).
 */
export function validateReactionFrames(
    abilityId: string,
    reactable: boolean | undefined,
    entries: readonly AbilityTimingEntry[],
): void {
    if (reactable) return;
    for (const e of entries) {
        if (isAbilityTimingInterval(e) && e.reactionFrame) {
            throw new Error(`ability ${abilityId}: interval ${e.id} has a reactionFrame but the ability is not reactable`);
        }
    }
}

/**
 * Converts legacy sequential rows into half-open intervals from t = 0 (no overlap).
 */
export function normalizeLegacyAbilityTimings(legacy: AbilityTiming[]): AbilityTimingInterval[] {
    let cursor = 0;
    return legacy.map((seg, i) => {
        const interval: AbilityTimingInterval = {
            id: `legacy_${i}`,
            start: cursor,
            end: cursor + seg.duration,
            abilityPhase: seg.abilityPhase,
        };
        cursor += seg.duration;
        return interval;
    });
}

/**
 * Preset: adds the `'juggernaut'` tag to every interval before the cast's cooldown (any phase other
 * than Cooldown / CoopCooldown), so the whole windup and active part of the cast cannot be
 * interrupted by CC or terrain hazards. For boss casts that must play out once started.
 */
export function withJuggernautBeforeCooldown(intervals: readonly AbilityTimingInterval[]): AbilityTimingInterval[] {
    return intervals.map((it) => {
        if (it.abilityPhase === AbilityPhase.Cooldown || it.abilityPhase === AbilityPhase.CoopCooldown) return it;
        if (it.tags?.includes('juggernaut')) return it;
        return { ...it, tags: [...(it.tags ?? []), 'juggernaut'] };
    });
}

/**
 * Converts a def list into absolute intervals. Explicit intervals keep their start/end;
 * legacy rows are placed sequentially from the running cursor (max with last interval end).
 */
export function normalizeAbilityTimingsToIntervals(entries: AbilityTimingEntry[]): AbilityTimingInterval[] {
    let cursor = 0;
    const out: AbilityTimingInterval[] = [];
    for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (isAbilityTimingInterval(e)) {
            out.push(e);
            cursor = Math.max(cursor, e.end);
        } else {
            out.push({
                id: `legacy_${i}`,
                start: cursor,
                end: cursor + e.duration,
                abilityPhase: e.abilityPhase,
            });
            cursor += e.duration;
        }
    }
    return applyCoopTailSplit(out);
}

const COOP_TAIL_SPLIT_EPS = 1e-6;

function isTailBoundaryEffectInterval(it: AbilityTimingInterval): boolean {
    return (
        it.abilityPhase === AbilityPhase.Active ||
        it.tags?.includes('iframe') === true ||
        it.tags?.includes('juggernaut') === true
    );
}

/**
 * WARNING: This function creates new interval objects preserving only:
 * id, start, end, abilityPhase, timelineLabel, timelineDescription.
 * Fields castBehaviours, emitterDef, evadeEffect, targetDef, behaviour, and
 * any future extension fields are NOT carried through to split intervals.
 *
 * Rule: CoopCooldown intervals must always be the last timing entries in an
 * ability, and must carry no behavioral effects (no castBehaviours, no
 * emitterDef, no evadeEffect, no targetDef, no behaviour). Any interval
 * subject to tail splitting must be free of these fields.
 */
/**
 * Second half of the terminal tail (after the last Active / iframe / juggernaut segment) becomes
 * {@link AbilityPhase.CoopCooldown} so coop sync can trim casts without changing total duration.
 */
export function applyCoopTailSplit(intervals: AbilityTimingInterval[]): AbilityTimingInterval[] {
    if (intervals.length === 0) return intervals;
    const T = getTotalAbilityDurationFromIntervals(intervals);
    let tailStart = -Infinity;
    for (const it of intervals) {
        if (isTailBoundaryEffectInterval(it)) {
            tailStart = Math.max(tailStart, it.end);
        }
    }
    if (tailStart === -Infinity || T - tailStart <= COOP_TAIL_SPLIT_EPS) {
        return intervals;
    }
    const mid = tailStart + (T - tailStart) / 2;
    const result: AbilityTimingInterval[] = [];

    for (const it of intervals) {
        if (it.end <= tailStart + COOP_TAIL_SPLIT_EPS) {
            result.push({ ...it });
            continue;
        }
        if (it.start >= T - COOP_TAIL_SPLIT_EPS) {
            continue;
        }

        // [it.start, it.end) clipped to [0, tailStart)
        if (it.start < tailStart - COOP_TAIL_SPLIT_EPS) {
            const headEnd = Math.min(it.end, tailStart);
            if (it.start + COOP_TAIL_SPLIT_EPS < headEnd) {
                const headOnly = it.end <= tailStart + COOP_TAIL_SPLIT_EPS;
                result.push({
                    ...it,
                    end: headEnd,
                    id: headOnly ? it.id : `${it.id}_head`,
                });
            }
        }

        // Overlap [tailStart, mid) — keep original phase
        const s1 = Math.max(it.start, tailStart);
        const e1 = Math.min(it.end, mid);
        if (s1 + COOP_TAIL_SPLIT_EPS < e1) {
            const isWhole = Math.abs(it.start - s1) < COOP_TAIL_SPLIT_EPS && Math.abs(it.end - e1) < COOP_TAIL_SPLIT_EPS;
            result.push({
                id: isWhole ? it.id : `${it.id}_tailA`,
                start: s1,
                end: e1,
                abilityPhase: it.abilityPhase,
                tags: it.tags,
                timelineLabel: it.timelineLabel,
                timelineDescription: it.timelineDescription,
            });
        }

        // Overlap [mid, T) — coop cooldown segment(s)
        const s2 = Math.max(it.start, mid);
        const e2 = Math.min(it.end, T);
        if (s2 + COOP_TAIL_SPLIT_EPS < e2) {
            result.push({
                id: `${it.id}_cc_${s2}_${e2}`,
                start: s2,
                end: e2,
                abilityPhase: AbilityPhase.CoopCooldown,
            });
        }
    }

    return result;
}

export function getTotalAbilityDurationFromIntervals(intervals: AbilityTimingInterval[]): number {
    if (intervals.length === 0) return 0;
    let maxEnd = intervals[0].end;
    for (let i = 1; i < intervals.length; i++) {
        if (intervals[i].end > maxEnd) maxEnd = intervals[i].end;
    }
    return maxEnd;
}

/**
 * True while `elapsed` is inside a `'tracking'`-tagged interval: the cast keeps re-aiming at its target
 * (the engine calls `AbilityStatic.onTrackingTick`). Half-open like every timing window.
 */
export function isInTrackingWindow(intervals: readonly AbilityTimingInterval[], elapsed: number): boolean {
    return intervals.some((it) => it.tags?.includes('tracking') === true && it.start <= elapsed && elapsed < it.end);
}

/**
 * Cast seconds at which the cast stops tracking: the latest `end` of its `'tracking'`-tagged intervals, or 0 when
 * it never tracks. Telegraphs use it to show the aim locking in (see `chargeTimingRectProgress`).
 */
export function trackingWindowEnd(intervals: readonly AbilityTimingInterval[]): number {
    let end = 0;
    for (const it of intervals) {
        if (it.tags?.includes('tracking') === true && it.end > end) end = it.end;
    }
    return end;
}

/** Ids of intervals active at `elapsed` (half-open: end is exclusive). */
export function activeTimingIds(elapsed: number, intervals: AbilityTimingInterval[]): Set<string> {
    const s = new Set<string>();
    for (const it of intervals) {
        if (it.start <= elapsed && elapsed < it.end) s.add(it.id);
    }
    return s;
}

/**
 * Computes {prevElapsed, nextElapsed} for the fixed tick ending at `gameTimeAfterTick`,
 * for a cast that started at `startTime`.
 *
 * The pre-tick lookahead (selectTargetLookahead.ts, called BEFORE GameEngine.gameTime
 * advances) and the real tick (unitAbilityTick.ts, called AFTER it advances) predict/
 * confirm the *same* tick and must derive bit-identical prevElapsed/nextElapsed for it.
 * Do not reimplement `gameTime - startTime` inline at either site — call this instead.
 * `prevElapsed` is always derived by subtracting `dt` back out of `nextElapsed` (never
 * recomputed from a separate pre-increment gameTime); that's what keeps the two call
 * sites from drifting by an IEEE754 rounding ULP. See "Scenario L" in
 * interactiveTargeting.test.ts for the historical bug this guards against.
 *
 * @param gameTimeAfterTick - the value `engine.gameTime` has (or will have) once this
 *   tick's `+= dt` applies. Lookahead callers (pre-increment) pass `engine.gameTime + dt`;
 *   real-tick callers (post-increment) pass `engine.gameTime` as-is.
 * @param resumeFrom - `ActiveAbility.processedElapsed` when the previous tick was split at a
 *   select gate (see `findSelectGateSplit`). The window then starts there instead of at
 *   `nextElapsed - dt`. Both call sites must pass the same value.
 */
export function computeTickElapsed(
    gameTimeAfterTick: number,
    dt: number,
    startTime: number,
    resumeFrom?: number,
): { prevElapsed: number; nextElapsed: number } {
    const nextElapsed = gameTimeAfterTick - startTime;
    const prevElapsed = resumeFrom !== undefined ? resumeFrom : nextElapsed - dt;
    return { prevElapsed, nextElapsed };
}

/**
 * Float slack for "the cast's first tick": far below any real tick (1/60 s), far above `+= dt` rounding drift. A cast
 * opened between ticks has `startTime = engine.gameTime` (a long sum of `+= dt`), so its first tick's
 * `prevElapsed = (gameTime + dt) - startTime - dt` can come out ~3e-18 instead of 0.
 */
const FIRST_TICK_EPSILON = 1e-9;

// If you need matching prevElapsed/nextElapsed for a fixed-tick boundary check, use
// computeTickElapsed above rather than inlining gameTime - startTime arithmetic.
export function enteredTimingIds(
    prevElapsed: number,
    nextElapsed: number,
    intervals: AbilityTimingInterval[],
): Set<string> {
    // Use strict lower bound for prevElapsed: an interval whose start equals prevElapsed
    // exactly is treated as "just entering now", not "already active". Duplicate onSetup
    // at that boundary is suppressed via ActiveAbility.setupFiredBehaviourKeys in unitAbilityTick.
    const prev = new Set<string>();
    for (const it of intervals) {
        if (it.start < prevElapsed && prevElapsed < it.end) prev.add(it.id);
    }
    const next = activeTimingIds(nextElapsed, intervals);
    const out = new Set<string>();
    for (const id of next) {
        if (!prev.has(id)) out.add(id);
    }
    // Intervals with start=0 are already active at prevElapsed=0 (first cast tick after
    // order apply), so the crossing check above misses them. Treat the first positive
    // elapsed step as entry — matches doCardEffect's `if (prevTime > 0) return` gate.
    // "0" allows FIRST_TICK_EPSILON of float drift (a cast opened between ticks).
    if (prevElapsed <= FIRST_TICK_EPSILON && nextElapsed > FIRST_TICK_EPSILON) {
        for (const it of intervals) {
            if (it.start === 0 && next.has(it.id)) out.add(it.id);
        }
    }
    return out;
}

export function exitedTimingIds(
    prevElapsed: number,
    nextElapsed: number,
    intervals: AbilityTimingInterval[],
): Set<string> {
    const prev = activeTimingIds(prevElapsed, intervals);
    const next = activeTimingIds(nextElapsed, intervals);
    const out = new Set<string>();
    for (const id of prev) {
        if (!next.has(id)) out.add(id);
    }
    return out;
}

export type BattleTimelinePhaseId = 'startup' | 'tracking' | 'active' | 'iFrame' | 'cooldown' | 'coopCooldown' | 'waiting' | 'defensive' | 'controlled' | 'cancel';

export interface PrimaryTimelineSegment {
    start: number;
    end: number;
    sourceId: string;
    abilityPhase: AbilityPhase;
    phaseId: BattleTimelinePhaseId;
    label: string;
    description: string;
}

function abilityPhaseToTimelinePhaseId(interval: AbilityTimingInterval): BattleTimelinePhaseId {
    if (interval.tags?.includes('juggernaut')) return 'defensive';
    if (interval.tags?.includes('iframe')) return 'iFrame';
    if (interval.tags?.includes('tracking')) return 'tracking';
    switch (interval.abilityPhase) {
        case AbilityPhase.Windup:
            return 'startup';
        case AbilityPhase.Active:
            return 'active';
        case AbilityPhase.Cooldown:
            return 'cooldown';
        case AbilityPhase.CoopCooldown:
            return 'coopCooldown';
        case AbilityPhase.Waiting:
            return 'waiting';
    }
}

function defaultTimelineLabel(interval: AbilityTimingInterval): string {
    if (interval.tags?.includes('juggernaut')) return 'Juggernaut';
    if (interval.tags?.includes('iframe')) return 'iFrame';
    if (interval.tags?.includes('tracking')) return 'Tracking';
    switch (interval.abilityPhase) {
        case AbilityPhase.Windup:
            return 'Startup';
        case AbilityPhase.Active:
            return 'Active';
        case AbilityPhase.Cooldown:
            return 'Cooldown';
        case AbilityPhase.CoopCooldown:
            return 'Team cooldown';
        default:
            return 'Active';
    }
}

function defaultTimelineDescription(interval: AbilityTimingInterval): string {
    if (interval.tags?.includes('juggernaut')) return 'Strong defensive stance.';
    if (interval.tags?.includes('iframe')) return 'Invincibility frames.';
    if (interval.tags?.includes('tracking')) return 'Still turning to follow its target.';
    switch (interval.abilityPhase) {
        case AbilityPhase.Windup:
            return 'Preparing the ability.';
        case AbilityPhase.Active:
            return 'The ability is hitting or taking effect.';
        case AbilityPhase.Cooldown:
            return 'Recovering before the next action.';
        case AbilityPhase.CoopCooldown:
            return 'An ally taking their turn can end this recovery early.';
        default:
            return 'The ability is active.';
    }
}

/**
 * Single horizontal band for the battle timeline: union of intervals, split at boundaries;
 * when several intervals cover the same sub-range, the earliest in declaration order wins.
 */
export function buildPrimaryTimelineSegments(intervals: AbilityTimingInterval[]): PrimaryTimelineSegment[] {
    if (intervals.length === 0) return [];

    const annotated = intervals.map((it, originalIndex) => ({ it, originalIndex }));
    const times = new Set<number>();
    for (const { it } of annotated) {
        times.add(it.start);
        times.add(it.end);
    }
    const sorted = [...times].sort((a, b) => a - b);
    const out: PrimaryTimelineSegment[] = [];

    for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        if (!(a < b)) continue;

        const covering = annotated.filter(({ it }) => it.start <= a && it.end > a);
        if (covering.length === 0) continue;

        covering.sort((x, y) => x.originalIndex - y.originalIndex);
        const { it: winner } = covering[0];
        const phaseId = abilityPhaseToTimelinePhaseId(winner);
        out.push({
            start: a,
            end: b,
            sourceId: winner.id,
            abilityPhase: winner.abilityPhase,
            phaseId,
            label: winner.timelineLabel ?? defaultTimelineLabel(winner),
            description:
                winner.timelineDescription ?? defaultTimelineDescription(winner),
        });
    }

    return out;
}

/**
 * Visible pieces of the primary band from `elapsed` within [elapsed, elapsed + windowSeconds),
 * expressed as offsets from "now" (0 = current time).
 */
export function computeVisiblePrimarySegments(
    merged: PrimaryTimelineSegment[],
    elapsed: number,
    windowSeconds: number,
): { phaseId: BattleTimelinePhaseId; start: number; duration: number; label: string; description: string }[] {
    const segments: {
        phaseId: BattleTimelinePhaseId;
        start: number;
        duration: number;
        label: string;
        description: string;
    }[] = [];

    for (const seg of merged) {
        if (seg.end <= elapsed) continue;

        const visibleStart = Math.max(seg.start, elapsed);
        const visibleEnd = seg.end;
        const offsetFromNow = visibleStart - elapsed;

        if (offsetFromNow >= windowSeconds) continue;

        const visibleDuration = visibleEnd - visibleStart;
        const clampedDuration = Math.min(visibleDuration, windowSeconds - offsetFromNow);
        if (clampedDuration <= 0) continue;

        segments.push({
            phaseId: seg.phaseId,
            start: offsetFromNow,
            duration: clampedDuration,
            label: seg.label,
            description: seg.description,
        });
    }

    return segments;
}

/** Timeline label for a conditional-cancel frame. */
export const TIMELINE_CANCEL_MARK_LABEL = 'Cancel';

/** Length (seconds) of the enemy timeline danger tick for `timelineDanger: 'end'` windows. */
export const TIMELINE_DANGER_TICK_SECONDS = 0.1;

/** How long the cancel section is. Same width as an enemy danger tick, ending on the cancel frame. */
export const TIMELINE_CANCEL_SECTION_SECONDS = TIMELINE_DANGER_TICK_SECONDS;

export interface TimelineCancelMark {
    /** Seconds from now to the start of the coloured section. */
    start: number;
    duration: number;
    label: string;
    description: string;
}

/**
 * Coloured sections for conditional cancels still ahead of `elapsed` and inside the timeline window.
 * Each section ends when that interval exits, which is the decision frame.
 */
export function visibleConditionalCancelMarks(
    intervals: AbilityTimingInterval[],
    elapsed: number,
    windowSeconds: number,
): TimelineCancelMark[] {
    const marks: TimelineCancelMark[] = [];
    for (const interval of intervals) {
        const cancel = interval.conditionalCancel;
        if (!cancel) continue;
        const end = interval.end - elapsed;
        if (end <= 0) continue;
        const start = Math.max(0, end - TIMELINE_CANCEL_SECTION_SECONDS);
        if (start >= windowSeconds) continue;
        const visibleEnd = Math.min(end, windowSeconds);
        const duration = visibleEnd - start;
        if (duration <= 0) continue;
        const tags = cancel.abilityTagFilter;
        const description = tags != null && tags.length > 0
            ? `An ability ${tags.map(describeTagFilterEntry).join(', ')} can end the rest of this cast.`
            : 'Another ability can end the rest of this cast. Passing keeps it going.';
        marks.push({ start, duration, label: TIMELINE_CANCEL_MARK_LABEL, description });
    }
    return marks;
}

/** "tagged melee", or "of combo class B or C" for a derived combo class filter. */
function describeTagFilterEntry(tag: string): string {
    const classes = parseComboClassFilterTag(tag);
    if (classes === null) return `tagged ${tag}`;
    return classes.length === 0 ? 'of no combo class' : `of combo class ${formatComboClassList(classes as ComboClass[])}`;
}

/** Timeline label for a reaction frame. */
export const TIMELINE_REACTION_MARK_LABEL = 'Reaction';

/** Tooltip for a reaction frame mark. */
export const TIMELINE_REACTION_MARK_DESCRIPTION = 'Reactable: spend 1 Reflex to act here.';

/** Length (seconds) of a reaction mark. Same width as an enemy danger tick, ending on the frame. */
export const TIMELINE_REACTION_SECTION_SECONDS = TIMELINE_DANGER_TICK_SECONDS;

export interface TimelineReactionMark {
    /** Seconds from now to the start of the red section. */
    start: number;
    duration: number;
    label: string;
    description: string;
}

/**
 * Red sections for reaction frames still ahead of `elapsed` and inside the timeline window.
 * Each section ends on the frame itself (the interval's start or end, per `reactionFrame.at`).
 * Pure: the caller decides whether the viewer knows Reactions.
 */
export function visibleReactionMarks(
    intervals: AbilityTimingInterval[],
    elapsed: number,
    windowSeconds: number,
): TimelineReactionMark[] {
    const marks: TimelineReactionMark[] = [];
    for (const interval of intervals) {
        const frame = interval.reactionFrame;
        if (!frame) continue;
        const end = (frame.at === 'start' ? interval.start : interval.end) - elapsed;
        if (end <= 0) continue;
        const start = Math.max(0, end - TIMELINE_REACTION_SECTION_SECONDS);
        if (start >= windowSeconds) continue;
        const duration = Math.min(end, windowSeconds) - start;
        if (duration <= 0) continue;
        marks.push({
            start,
            duration,
            label: TIMELINE_REACTION_MARK_LABEL,
            description: TIMELINE_REACTION_MARK_DESCRIPTION,
        });
    }
    return marks;
}

/**
 * Enemy row "action" bar: first interval with Active phase in declaration order (a short tick at its
 * end when `timelineDanger: 'end'`), else ids hit / lunge / flight, else the first declared interval
 * (e.g. Juggernaut-only block abilities).
 */
export function getEnemyActionWindowFromIntervals(
    intervals: AbilityTimingInterval[],
): { actionStart: number; actionEnd: number } | null {
    if (intervals.length === 0) return null;
    for (const it of intervals) {
        if (it.abilityPhase === AbilityPhase.Active) {
            if (it.timelineDanger === 'end') {
                return { actionStart: Math.max(it.start, it.end - TIMELINE_DANGER_TICK_SECONDS), actionEnd: it.end };
            }
            return { actionStart: it.start, actionEnd: it.end };
        }
    }
    for (const it of intervals) {
        if (it.id === 'hit' || it.id === 'lunge' || it.id === 'flight') {
            return { actionStart: it.start, actionEnd: it.end };
        }
    }
    const first = intervals[0];
    return { actionStart: first.start, actionEnd: first.end };
}

/**
 * Total duration (seconds) of the ability cycle: `max(end)` of normalized `abilityTimings`.
 * Every ability must define a non-empty `abilityTimings`.
 */
/** Ability defs that may override timings per cast (e.g. research). */
export type AbilityTimingsResolvable = {
    id?: string;
    abilityTimings: AbilityTimingEntry[];
    getAbilityTimings?(caster?: unknown, gameState?: unknown): AbilityTimingEntry[];
    /** Combo built into the card (`AbilityStatic.innateCombo`); merged with research Combo. */
    readonly innateCombo?: number;
} & ComboClassSource;

export function resolveAbilityTimingEntries(
    ability: AbilityTimingsResolvable,
    caster?: unknown,
    gameState?: unknown,
): AbilityTimingEntry[] {
    const entries = ability.getAbilityTimings?.(caster, gameState) ?? ability.abilityTimings;
    return ability.id ? applyComboGrantToTimings(entries, caster, ability.id, ability) : entries;
}

/**
 * Whether the ability has a cast timeline at all. Pure passives (e.g. `passive` auras/trails) ship
 * empty `abilityTimings` and must never be queued as casts — the active-ability tick needs a duration.
 */
export function hasCastTimeline(
    ability: AbilityTimingsResolvable,
    caster?: unknown,
    gameState?: unknown,
): boolean {
    return resolveAbilityTimingEntries(ability, caster, gameState).length > 0;
}

/**
 * Elapsed-time cutoff for "track the target until it fires" mechanics (see `trackTargetUntilLabel`
 * on `AbilityStatic`). Resolves to the `start` of the `abilityTimings` interval whose `id` matches
 * `trackTargetUntilLabel`; falls back to `prefireTime` when unset or the id isn't found.
 */
export function getTrackTargetCutoffElapsed(
    ability: AbilityTimingsResolvable & { prefireTime: number; trackTargetUntilLabel?: string },
    caster?: unknown,
    gameState?: unknown,
): number {
    if (ability.trackTargetUntilLabel) {
        const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, gameState));
        const match = intervals.find((it) => it.id === ability.trackTargetUntilLabel);
        if (match) return match.start;
    }
    return ability.prefireTime;
}

/**
 * Elapsed-time cutoff past which `refundAbilityCost` should not restore this ability's
 * resource cost when a cast is cut short. Resolves to the `start` of the interval with
 * `doNotRefund: true`; falls back to the ability's total duration (i.e. never triggers)
 * when no interval sets the flag.
 */
export function getDoNotRefundCutoffElapsed(
    ability: AbilityTimingsResolvable,
    caster?: unknown,
    gameState?: unknown,
): number {
    const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, gameState));
    const match = intervals.find((it) => it.doNotRefund);
    return match ? match.start : getTotalAbilityDurationFromIntervals(intervals);
}

export function getTotalAbilityDuration(ability: {
    id?: string;
    abilityTimings: AbilityTimingEntry[];
}): number {
    const entries = ability.abilityTimings;
    if (entries.length === 0) {
        throw new Error(
            `getTotalAbilityDuration: ability "${ability.id ?? 'unknown'}" must have non-empty abilityTimings`,
        );
    }
    const intervals = normalizeAbilityTimingsToIntervals(entries);
    return getTotalAbilityDurationFromIntervals(intervals);
}

/**
 * Cast duration using `getAbilityTimings(caster, gameState)` when defined, else `abilityTimings`.
 * Use in simulation (e.g. `GameEngine`) so runtime overrides match the timeline.
 */
export function getTotalAbilityDurationForCast(
    ability: AbilityTimingsResolvable,
    caster?: unknown,
    gameState?: unknown,
): number {
    const entries = resolveAbilityTimingEntries(ability, caster, gameState);
    if (entries.length === 0) {
        throw new Error(
            `getTotalAbilityDurationForCast: ability "${ability.id ?? 'unknown'}" must have non-empty resolved timings`,
        );
    }
    const intervals = normalizeAbilityTimingsToIntervals(entries);
    return getTotalAbilityDurationFromIntervals(intervals);
}

/** Colors for each phase in the circular progress indicator. */
export const ABILITY_PHASE_COLORS: Record<AbilityPhase, string> = {
    [AbilityPhase.Windup]: '#f97316', // orange
    [AbilityPhase.Active]: '#ef4444', // red — damage
    [AbilityPhase.Cooldown]: '#eab308', // yellow
    [AbilityPhase.CoopCooldown]: '#facc15', // brighter yellow (timeline / ring)
    [AbilityPhase.Waiting]: '#6b7280', // gray
};

/** Colors for timing tag modifiers (override phase color when a tag is present). */
export const ABILITY_TIMING_TAG_COLORS: Record<AbilityTimingTag, string> = {
    iframe: '#4ade80', // green — invincibility / swiftness
    juggernaut: '#7dd3fc', // sky blue — shields / armour
    tracking: '#fb923c', // orange — still re-aiming at the target (matches the timeline bar)
};

/** Earliest-declared covering interval at `elapsed` wins (same as timeline merge). */
export function getCoveringAbilityPhaseAtElapsed(
    elapsed: number,
    intervals: AbilityTimingInterval[],
): AbilityPhase | null {
    let bestIdx = Number.POSITIVE_INFINITY;
    let best: AbilityPhase | null = null;
    for (let i = 0; i < intervals.length; i++) {
        const it = intervals[i];
        if (it.start <= elapsed && elapsed < it.end && i < bestIdx) {
            bestIdx = i;
            best = it.abilityPhase;
        }
    }
    return best;
}

export function elapsedIsInCoopCooldown(elapsed: number, intervals: AbilityTimingInterval[]): boolean {
    return getCoveringAbilityPhaseAtElapsed(elapsed, intervals) === AbilityPhase.CoopCooldown;
}

/**
 * Returns the effective cast behaviour entries for a timing interval.
 * Handles both the explicit `castBehaviours` array and the single-behaviour
 * `behaviour` shorthand (which is treated as a full-window entry at bIdx=0).
 *
 * A select step with `lunge` gets its step-lunge behaviour first (`abilities/stepLunge.ts`), so the
 * caster has stepped before the interval's own behaviours act in the same tick.
 *
 * The returned indices (bIdx) correspond 1-to-1 with the behaviour payload keys
 * used by unitAbilityTick: `${interval.id}_${bIdx}`.
 */
export function getEffectiveCastBehaviours(
    interval: AbilityTimingInterval,
): CastBehaviourEntry[] | undefined {
    const own: CastBehaviourEntry[] | undefined = interval.castBehaviours
        ?? (interval.behaviour ? [{ timingStart: 'start', timingEnd: 'end', behaviour: interval.behaviour }] : undefined);
    const targetDef = interval.targetDef;
    if (!targetDef || !isSelectTargetDef(targetDef) || !targetDef.lunge) return own;
    const lunge = getStepLungeBehaviour(targetDef)!;
    return [{ timingStart: 'start', timingEnd: targetDef.lunge.duration, behaviour: lunge }, ...(own ?? [])];
}
