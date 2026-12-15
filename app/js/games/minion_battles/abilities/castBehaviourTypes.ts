import type { Unit } from '../game/units/Unit';
import type { ResolvedTarget } from '../game/types';
import type { AbilityEngineContext } from './AbilityEngineContext';
import type { VisualEffectDef } from '../game/effects/visualEffectDef';

// ---- Timing refs ----
export type BehaviourTimingRef = 'start' | 'end' | `${number}%` | number;
// 'start' = interval.start, 'end' = interval.end
// '25%'   = interval.start + 0.25 * (interval.end - interval.start)
// 0.25    = interval.start + 0.25 seconds (absolute from window start)

export function resolveBehaviourTimingRef(
    ref: BehaviourTimingRef,
    windowStart: number,
    windowEnd: number,
): number {
    if (ref === 'start') return windowStart;
    if (ref === 'end') return windowEnd;
    if (typeof ref === 'string' && ref.endsWith('%')) {
        const pct = parseFloat(ref) / 100;
        return windowStart + pct * (windowEnd - windowStart);
    }
    // absolute offset from window start
    return windowStart + (ref as number);
}

// ---- Entry ----
export interface CastBehaviourEntry {
    timingStart: BehaviourTimingRef;
    timingEnd?: BehaviourTimingRef; // absent = one-shot at timingStart
    targetIndex?: number;           // which target in targets[] (default: 0)
    behaviour: CastBehaviour;
}

// ---- Context types ----
export interface CastBehaviourBaseContext {
    caster: Unit;
    /** ID of the ability being executed. Useful for knockback source attribution and event dispatch. */
    abilityId: string;
    /** Committed cast mode from the order/active ability; defaults to the def's defaultMode when unset. */
    abilityMode?: string;
    target: ResolvedTarget;
    allTargets: ResolvedTarget[];
    castPayload: unknown;
    behaviourPayload: unknown;
    setBehaviourPayload: (data: unknown) => void;
    /** Engine context — available in all CastBehaviour callbacks including onTargetEvade. */
    engine: AbilityEngineContext;
}

export interface CastBehaviourSetupContext extends CastBehaviourBaseContext {
    engine: AbilityEngineContext;
    /** Visual effects to fire at the hit moment for this timing window. Set by unitAbilityTick from interval.onProjectileHit. */
    onProjectileHit?: VisualEffectDef[];
    /**
     * Local seconds from this behaviour's start to its end (`timingEnd`, or the interval's end for a
     * one-shot entry). Lets a behaviour size a visual to its window (e.g. a spell circle). Absent in
     * hand-built test contexts.
     */
    windowSeconds?: number;
}

export interface CastBehaviourTickContext extends CastBehaviourBaseContext {
    engine: AbilityEngineContext;
    windowProgress: number;     // 0→1, CLAMPED
    prevWindowProgress: number; // 0→1, CLAMPED
    isFirstTick: boolean;
    isLastTick: boolean;
    /**
     * Local seconds this tick advanced the cast (the caster's step, or the processed window on a gate split).
     * Use it, not a tick count, for cadence inside a behaviour. Absent in hand-built test contexts (treat as FIXED_DT).
     */
    localDt?: number;
}

export interface CastBehaviourInterruptContext extends CastBehaviourBaseContext {
    engine: AbilityEngineContext;
}

export interface CastBehaviourRenderContext extends CastBehaviourBaseContext {
    engine: AbilityEngineContext;
    gameTime: number;
    windowProgress: number; // 0→1, CLAMPED
    // setBehaviourPayload is a no-op in render context
}

// ---- Behaviour interface ----
export interface CastBehaviour {
    /**
     * When true, a unit target is passed to this behaviour as-is even if the unit's centre is beyond
     * the ability's max range (`resolveCastBehaviourTarget` skips the range clamp for units). Set by
     * behaviours that apply their own lock-on range (MeleeAttack's tether), where a downgrade to a
     * ground point would silently drop the lock-on.
     */
    readonly keepsUnitTargetsBeyondRange?: boolean;

    /**
     * When true, this behaviour reads ctx.onProjectileHit in onSetup and forwards it to the
     * projectile. unitAbilityTick will NOT fire onProjectileHit at the first tick of the window.
     */
    readonly handlesOnProjectileHit?: true;

    /**
     * Movement behaviours (dashes, repositioning casts) set this so the "pause for final move" option pauses
     * when this behaviour's window ends, even for an ability with no Cooldown phase after it. See
     * `findFinalMovePauseElapsed`. Ignored when the ability has a Combo window or a Cooldown phase (those
     * already give the pause point).
     */
    readonly pausesForFinalMoveAtEnd?: true;
    onSetup?(context: CastBehaviourSetupContext): void;
    onTick?(context: CastBehaviourTickContext): void;
    onInterrupt?(context: CastBehaviourInterruptContext): void;
    onTargetEvade?(
        unitId: string,
        snapshot: { x: number; y: number },
        context: CastBehaviourBaseContext,
    ): void;
    getCasterRenderOffset?(context: CastBehaviourRenderContext): { x: number; y: number } | null;
    /**
     * Render-only offsets for other units this behaviour moves visually (e.g. the caster's pet spinning
     * round its spot while the caster casts). Their simulation positions do not change, so anything
     * anchored on them (hit areas, effects) stays put.
     */
    getUnitRenderOffsets?(context: CastBehaviourRenderContext): readonly UnitRenderOffset[] | null;
    /**
     * Units this behaviour drives while its window runs (e.g. the caster's pet, relocated or pinned for a
     * spin), read from the behaviour's payload. A held unit is busy: its AI does not run and pet reactions
     * skip it, so it starts no cast of its own until the window ends. See `isUnitHeldByCast`.
     */
    getHeldUnitIds?(behaviourPayload: unknown): readonly string[];
    /**
     * Ground tiles this behaviour will act on, each with the cast-elapsed second it does, once they are known (null
     * before that). Read by the `groundTiles` ability telegraph so a tile can be told ahead of time. `windowStart` /
     * `windowEnd` are this entry's resolved window in cast-elapsed seconds. Must be derived from the same rule the
     * behaviour acts by (see `groundTrailSchedule`), never recomputed separately.
     */
    getTileSchedule?(context: {
        castPayload: unknown;
        behaviourPayload: unknown;
        windowStart: number;
        windowEnd: number;
    }): readonly PlannedTile[] | null;
}

/** A render-only offset for one unit (see `CastBehaviour.getUnitRenderOffsets`). */
export interface UnitRenderOffset {
    unitId: string;
    x: number;
    y: number;
}

/** A ground tile a cast behaviour will act on at `layAt` (cast-elapsed seconds). */
export interface PlannedTile {
    tile: { col: number; row: number };
    layAt: number;
}
