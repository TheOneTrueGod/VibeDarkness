/**
 * Waking a sentry: it and every sleeping sentry nearby on the same team and tree turn hostile.
 * One hop only — the newly woken sentries do not wake their own neighbours.
 */

import type { Unit } from '../../Unit';
import type { AIContext } from '../types';
import { distance, findEnemies } from '../utils';
import { getSentryWakeOn } from '../../unit_defs/unitDef';
import { DEFAULT_SENTRY_WAKE_ON, type SentryPatrolAITreeContext } from './context';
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
    const ctx = unit.aiContext as Partial<SentryPatrolAITreeContext>;
    const wakeOn = ctx.wakeOn ?? getSentryWakeOn(unit.characterId) ?? DEFAULT_SENTRY_WAKE_ON;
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

/**
 * Wake a sleeping sentry from a hostile crowd-spacing touch. Returns true when it woke.
 * Callers that skip AI while the unit cannot act (a wait lockout) use this so the one-tick
 * contact is not lost when the bodies are pushed apart.
 */
export function wakeSleepingSentryFromHostileBump(unit: Unit, context: AIContext): boolean {
    if (!isSleepingSentry(unit)) return false;
    const bumper = bumpingEnemy(unit, context);
    if (!bumper) return false;
    wakeSentries(unit, bumper.id, context);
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
    if (context.addEffect) {
        for (const wokenUnit of woken) spawnSentryAlertCue(wokenUnit, radius, context.addEffect);
    }
    return woken;
}
