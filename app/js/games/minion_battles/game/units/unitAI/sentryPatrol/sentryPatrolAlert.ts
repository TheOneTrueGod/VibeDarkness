/**
 * Waking a sentry: it and every sleeping sentry nearby on the same team and tree turn hostile.
 * One hop only — the newly woken sentries do not wake their own neighbours.
 */

import type { Unit } from '../../Unit';
import type { AIContext } from '../types';
import { distance, findEnemies } from '../utils';
import { getSentryWakeOn } from '../../unit_defs/unitDef';
import { DEFAULT_SENTRY_WAKE_ON, type SentryPatrolAITreeContext, type SentryWakeTrigger } from './context';
import { spawnSentryAlertCue } from './sentryAlertCue';

/** Default px radius within which a disturbed sentry wakes its fellows. The alert howl expands to this. */
export const DEFAULT_SENTRY_ALERT_RADIUS_PX = 100;

/** True while the unit runs the sentryPatrol tree and has not yet been disturbed. */
export function isSleepingSentry(unit: Unit): boolean {
    const ctx = unit.aiContext as Partial<SentryPatrolAITreeContext>;
    return unit.unitAITreeId === 'sentryPatrol' && ctx.aiState !== 'sentryPatrol_hostile';
}

/**
 * The living enemy crowd-spacing pressed against this unit this tick, when `bump` is one of its
 * wake triggers. Undefined when the touch was not from someone it considers hostile, or bump is
 * not a trigger. The overlap itself does not last: the resolver pushes the pair apart before the
 * next tick.
 */
export function bumpingEnemy(unit: Unit, context: AIContext): Unit | undefined {
    const wakeOn = sentryWakeTriggers(unit);
    if (!wakeOn.includes('bump')) return undefined;
    const bumpedIds = context.getBumpedUnitIds?.(unit.id);
    if (!bumpedIds || bumpedIds.length === 0) return undefined;
    const bumped = new Set(bumpedIds);
    let best: Unit | undefined;
    let bestDist = Infinity;
    for (const enemy of findEnemies(unit, context.getUnits())) {
        if (!bumped.has(enemy.id)) continue;
        const d = distance(unit.x, unit.y, enemy.x, enemy.y);
        if (d < bestDist) {
            best = enemy;
            bestDist = d;
        }
    }
    return best;
}

/** The enemy closest to `unit`, or undefined when there are none. */
export function nearestEnemy(unit: Unit, enemies: Unit[]): Unit | undefined {
    let best: Unit | undefined;
    let bestDist = Infinity;
    for (const e of enemies) {
        const d = distance(unit.x, unit.y, e.x, e.y);
        if (d < bestDist) {
            best = e;
            bestDist = d;
        }
    }
    return best;
}

/** The sentry's wake triggers: the spawn's `wakeOn`, else the unit def's `sentryWakeOn`, else the default. */
export function sentryWakeTriggers(unit: Unit): readonly SentryWakeTrigger[] {
    const ctx = unit.aiContext as Partial<SentryPatrolAITreeContext>;
    return ctx.wakeOn ?? getSentryWakeOn(unit.characterId) ?? DEFAULT_SENTRY_WAKE_ON;
}

/**
 * The contact disturbance (`hurt`, `bump`, `push`) this tick: the enemy to blame, `null` when disturbed but
 * no enemy is left to blame, or `undefined` when undisturbed. Records the HP it saw for the next `hurt` check.
 */
export function findContactDisturbance(unit: Unit, context: AIContext): Unit | null | undefined {
    const ctx = unit.aiContext as SentryPatrolAITreeContext;
    const wakeOn = sentryWakeTriggers(unit);
    const wasHurt = ctx.lastSeenHp !== undefined && unit.hp < ctx.lastSeenHp;
    ctx.lastSeenHp = unit.hp;
    const enemies = findEnemies(unit, context.getUnits());
    if (wasHurt && wakeOn.includes('hurt')) return nearestEnemy(unit, enemies) ?? null;

    const bumper = bumpingEnemy(unit, context);
    if (bumper) return bumper;

    if (unit.pushedSinceAiPhase && wakeOn.includes('push')) {
        const sourceId = unit.knockback?.knockbackSource.unitId;
        return enemies.find((e) => e.id === sourceId) ?? nearestEnemy(unit, enemies) ?? null;
    }
    return undefined;
}

/**
 * Wake a sleeping sentry from a contact disturbance (hurt, hostile crowd-spacing touch, pushed). Returns true
 * when it woke. Callers that skip AI while the unit cannot act (a wait lockout, a knockback) use this so the
 * one-tick contact is not lost and a hit is answered at once rather than when the wait ends.
 */
export function wakeSleepingSentryFromContact(unit: Unit, context: AIContext): boolean {
    if (!isSleepingSentry(unit)) return false;
    const disturbance = findContactDisturbance(unit, context);
    if (disturbance === undefined) return false;
    wakeSentries(unit, disturbance?.id, context);
    return true;
}

function turnHostile(unit: Unit, targetUnitId: string | undefined): void {
    const ctx = unit.aiContext as SentryPatrolAITreeContext;
    ctx.aiTree = 'sentryPatrol';
    ctx.aiState = 'sentryPatrol_hostile';
    if (targetUnitId !== undefined) ctx.targetUnitId = targetUnitId;
    ctx.lastScanTime = undefined;
}

/** Wake `unit` and every sleeping sentry within its alert radius. Returns the woken units (self first). */
export function wakeSentries(unit: Unit, targetUnitId: string | undefined, context: AIContext): Unit[] {
    const ctx = unit.aiContext as SentryPatrolAITreeContext;
    const radius = ctx.alertRadiusPx ?? DEFAULT_SENTRY_ALERT_RADIUS_PX;
    const woken: Unit[] = [unit];
    turnHostile(unit, targetUnitId);
    for (const other of context.getUnits()) {
        if (other === unit || !other.isAlive() || other.teamId !== unit.teamId) continue;
        if (other.unitAITreeId !== unit.unitAITreeId || !isSleepingSentry(other)) continue;
        if (distance(unit.x, unit.y, other.x, other.y) > radius) continue;
        turnHostile(other, targetUnitId);
        woken.push(other);
    }
    for (const wokenUnit of woken) context.emitUnitAlerted?.(wokenUnit.id, targetUnitId);
    if (context.addEffect) {
        for (const wokenUnit of woken) spawnSentryAlertCue(wokenUnit, radius, context.addEffect);
    }
    return woken;
}
