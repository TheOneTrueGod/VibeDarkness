/**
 * Windup telegraph target tracking — updates castPayload each tick so the shrinking
 * circle and aim line follow a locked unit until dodge or tether break.
 */

import type { AbilityStatic } from './Ability';
import type { Unit } from '../game/units/Unit';
import type { ActiveAbility } from '../game/types';
import type { EngineContext } from '../game/EngineContext';
import {
    getTrackTargetCutoffElapsed,
    isAbilityTimingInterval,
    normalizeAbilityTimingsToIntervals,
    resolveAbilityTimingEntries,
} from './abilityTimings';
import { isSelectTargetDef } from './timingTargetDef';
import type { ResolvedTarget } from '../game/types';
import {
    evaluateTargetLockBreak,
    getLockOnRange,
    spawnDodgedFloatingText,
    unitHasActiveEvade,
} from './targetLockTracking';

export interface TelegraphCastPayload {
    telegraphTargetX: number;
    telegraphTargetY: number;
    /** Set when trackTarget is true and primary target is a unit. */
    telegraphTargetUnitId?: string;
    /** Frozen aim point after dodge or tether break; null/undefined while still tracking. */
    telegraphLockedPosition?: { x: number; y: number } | null;
}

export function asTelegraphPayload(castPayload: unknown): TelegraphCastPayload | null {
    if (castPayload == null || typeof castPayload !== 'object') return null;
    const p = castPayload as TelegraphCastPayload;
    if (typeof p.telegraphTargetX !== 'number' || typeof p.telegraphTargetY !== 'number') return null;
    return p;
}

/** Walk timing intervals for the first select-target maxLockOnExtra override, if any. */
function getAbilityMaxLockOnExtra(ability: AbilityStatic, caster: Unit, engine: EngineContext): number | null {
    const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, engine));
    for (const interval of intervals) {
        if (!isAbilityTimingInterval(interval)) continue;
        if (interval.targetDef && isSelectTargetDef(interval.targetDef)) {
            if (typeof interval.targetDef.maxLockOnExtra === 'number') {
                return interval.targetDef.maxLockOnExtra;
            }
        }
    }
    return null;
}

/** Walk timing intervals for the first select-target hitbox maxRange (same as defineAbility). */
export function getAbilityHitboxMaxRange(ability: AbilityStatic, caster: Unit, engine: EngineContext): number | null {
    const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, engine));
    for (const interval of intervals) {
        if (!isAbilityTimingInterval(interval)) continue;
        if (interval.targetDef && isSelectTargetDef(interval.targetDef)) {
            const hitbox = interval.targetDef.hitbox;
            if (typeof hitbox.maxRange === 'number') {
                return hitbox.maxRange;
            }
        }
    }
    return null;
}

function shouldTrackTelegraph(ability: AbilityStatic): boolean {
    const telegraph = ability.telegraph;
    return telegraph !== undefined && 'trackTarget' in telegraph && telegraph.trackTarget === true;
}

/**
 * Initialize castPayload for declarative telegraphs at cast start.
 * Returns the payload object to assign to active.castPayload, or null when no telegraph coords.
 */
export function initTelegraphCastPayload(
    ability: AbilityStatic,
    targets: ResolvedTarget[],
    engine: EngineContext,
): TelegraphCastPayload | null {
    if (!ability.telegraph) return null;

    const t = targets[0];
    let tx: number | undefined;
    let ty: number | undefined;
    let unitId: string | undefined;

    if (t) {
        if (t.type === 'unit' && t.unitId) {
            const u = engine.getUnit(t.unitId);
            if (u) {
                tx = u.x;
                ty = u.y;
                if (shouldTrackTelegraph(ability)) {
                    unitId = t.unitId;
                }
            }
        } else if (t.type === 'pixel' && t.position) {
            tx = t.position.x;
            ty = t.position.y;
        }
    }

    if (tx === undefined || ty === undefined) return null;

    const payload: TelegraphCastPayload = {
        telegraphTargetX: tx,
        telegraphTargetY: ty,
    };
    if (unitId !== undefined) {
        payload.telegraphTargetUnitId = unitId;
        payload.telegraphLockedPosition = null;
    }
    return payload;
}

function applyTelegraphLock(
    payload: TelegraphCastPayload,
    lockPos: { x: number; y: number },
    engine: EngineContext,
): void {
    payload.telegraphLockedPosition = lockPos;
    payload.telegraphTargetX = lockPos.x;
    payload.telegraphTargetY = lockPos.y;
    spawnDodgedFloatingText(engine, lockPos.x, lockPos.y);
}

/**
 * Detect and freeze the telegraph when the primary target moves out of tether range (not an evade
 * ability — that case is handled by lockTelegraphOnTargetEvade via the evade-break loop).
 * Returns the break info so the caller can notify ability behaviours; returns null when no break.
 * Must be called before updateTelegraphTracking each tick.
 */
export function detectAndFreezeTelegraphDistanceBreak(
    caster: Unit,
    active: ActiveAbility,
    ability: AbilityStatic,
    elapsed: number,
    engine: EngineContext,
): { unitId: string; frozenAt: { x: number; y: number } } | null {
    if (!shouldTrackTelegraph(ability)) return null;
    if (elapsed >= getTrackTargetCutoffElapsed(ability, caster, engine)) return null;
    const payload = asTelegraphPayload(active.castPayload);
    if (!payload?.telegraphTargetUnitId || payload.telegraphLockedPosition != null) return null;
    const target = engine.getUnit(payload.telegraphTargetUnitId);
    if (!target) return null;
    if (unitHasActiveEvade(target)) return null; // evade-break loop owns this case
    const extra = getAbilityMaxLockOnExtra(ability, caster, engine);
    // Abilities without a SelectTargetDef hitbox (e.g. legacy pixel/unit `targets`) have no
    // hitbox-derived range to tether to — fall back to the ability's own declared range instead
    // of the melee-sized LOCK_ON_TETHER_EXTRA default, so ranged abilities don't break tether early.
    const fallbackRange = getAbilityHitboxMaxRange(ability, caster, engine) ?? ability.getRange?.(caster)?.maxRange ?? null;
    const tetherBreakRange = extra !== null
        ? caster.radius + target.radius + extra
        : getLockOnRange(fallbackRange);
    const lockPos = evaluateTargetLockBreak(caster, target, tetherBreakRange);
    if (!lockPos) return null;
    applyTelegraphLock(payload, lockPos, engine);
    return { unitId: target.id, frozenAt: lockPos };
}

/**
 * Advance tracking telegraph aim during windup. Mutates active.castPayload in place.
 * Passive tracker only — lock-break detection is handled upstream in unitAbilityTick.ts.
 */
export function updateTelegraphTracking(
    caster: Unit,
    active: ActiveAbility,
    ability: AbilityStatic,
    elapsed: number,
    engine: EngineContext,
): void {
    if (!shouldTrackTelegraph(ability)) return;
    if (elapsed >= getTrackTargetCutoffElapsed(ability, caster, engine)) return;

    const payload = asTelegraphPayload(active.castPayload);
    if (!payload?.telegraphTargetUnitId) return;

    if (payload.telegraphLockedPosition != null) {
        payload.telegraphTargetX = payload.telegraphLockedPosition.x;
        payload.telegraphTargetY = payload.telegraphLockedPosition.y;
        return;
    }

    const target = engine.getUnit(payload.telegraphTargetUnitId);
    if (!target) return;

    payload.telegraphTargetX = target.x;
    payload.telegraphTargetY = target.y;
}

/**
 * Lock a tracking telegraph when its target enters an evade ability (called from evade-break loop).
 */
export function lockTelegraphOnTargetEvade(
    caster: Unit,
    active: ActiveAbility,
    ability: AbilityStatic,
    dodgingUnitId: string,
    snapshot: { x: number; y: number },
    elapsed: number,
    engine: EngineContext,
): void {
    if (!shouldTrackTelegraph(ability)) return;
    if (elapsed >= getTrackTargetCutoffElapsed(ability, caster, engine)) return;

    const payload = asTelegraphPayload(active.castPayload);
    if (!payload?.telegraphTargetUnitId) return;
    if (payload.telegraphTargetUnitId !== dodgingUnitId) return;
    if (payload.telegraphLockedPosition != null) return;

    applyTelegraphLock(payload, snapshot, engine);
}

/**
 * Progress (0..1) of a declarative windup telegraph (`AbilityStatic.telegraph`), or `null` once the windup
 * is over (the attack has gone through) or there is none: the telegraph is drawn only while it is non-null.
 */
export function telegraphWindupProgress(prefireTime: number, elapsed: number): number | null {
    if (prefireTime <= 0 || elapsed >= prefireTime) return null;
    return Math.max(0, elapsed / prefireTime);
}
