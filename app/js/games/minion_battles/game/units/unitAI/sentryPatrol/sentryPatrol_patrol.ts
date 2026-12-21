/**
 * sentryPatrol_patrol - Walk the waypoint loop, ignoring everything until disturbed.
 *
 * Disturbed = any of the sentry's wake triggers (`SentryWakeTrigger`): lost HP since the last
 * tick, an enemy within `noticeRangePx` with line of sight, an enemy bumping into it, or being pushed. Which
 * triggers apply comes from the spawn's `wakeOn`, else the unit def's `sentryWakeOn`, else
 * `DEFAULT_SENTRY_WAKE_ON`. Disturbance wakes this sentry and its nearby fellows (see sentryPatrolAlert.ts).
 * A bump is the crowd-spacing contact from this tick; the resolver then pushes the bodies apart, so
 * a sentry that cannot act (it is waiting) is woken by contact triggers in `UnitManager` before this
 * node runs (`wakeSleepingSentryFromContact`).
 */

import type { Unit } from '../../Unit';
import type { AIContext, AINode } from '../types';
import { distance, findEnemies, queueWaitAndEndTurn, ROUND_DURATION } from '../utils';
import type { SentryPatrolAITreeContext, SentryPatrolNodeId } from './context';
import { findContactDisturbance, nearestEnemy, sentryWakeTriggers, wakeSentries } from './sentryPatrolAlert';

/** Default px within which a sentry notices an enemy it can see. */
export const DEFAULT_SENTRY_NOTICE_RANGE_PX = 160;
/**
 * How often (in rounds) a patrolling sentry looks around. Sight is only checked when its AI runs, which for a
 * sentry standing guard is after each 1 s wait, so this is about as often as it can look.
 */
const SCAN_INTERVAL_ROUNDS = 0.1;
/** Distance (px) at which a waypoint counts as reached. */
const ARRIVAL_PX = 24;

/**
 * The enemy that disturbed the sentry this tick, `null` when it was disturbed but no enemy is left
 * to blame, or `undefined` when it is undisturbed.
 */
function findDisturbance(unit: Unit, ctx: SentryPatrolAITreeContext, context: AIContext): Unit | null | undefined {
    const contact = findContactDisturbance(unit, context);
    if (contact !== undefined) return contact;

    if (!sentryWakeTriggers(unit).includes('sight')) return undefined;

    const lastScan = ctx.lastScanTime ?? -Infinity;
    if (context.gameTime - lastScan < SCAN_INTERVAL_ROUNDS * ROUND_DURATION) return undefined;
    ctx.lastScanTime = context.gameTime;
    const range = ctx.noticeRangePx ?? DEFAULT_SENTRY_NOTICE_RANGE_PX;
    const noticed = findEnemies(unit, context.getUnits()).filter(
        (e) => distance(unit.x, unit.y, e.x, e.y) <= range && context.hasLineOfSight(unit.x, unit.y, e.x, e.y),
    );
    return nearestEnemy(unit, noticed);
}

export const sentryPatrol_patrol: AINode<'sentryPatrol', SentryPatrolNodeId> = {
    nodeId: 'sentryPatrol_patrol',
    actions: {
        execute(unit: Unit, context: AIContext): void {
            const ctx = unit.aiContext as SentryPatrolAITreeContext;
            ctx.aiState = 'sentryPatrol_patrol';

            const disturbance = findDisturbance(unit, ctx, context);
            if (disturbance !== undefined) {
                wakeSentries(unit, disturbance?.id, context);
                return;
            }

            const waypoints = ctx.waypoints ?? [];
            if (waypoints.length > 0) {
                let index = (ctx.waypointIndex ?? 0) % waypoints.length;
                if (distance(unit.x, unit.y, waypoints[index]!.x, waypoints[index]!.y) < ARRIVAL_PX) {
                    index = (index + 1) % waypoints.length;
                }
                ctx.waypointIndex = index;
                context.nav.moveToPoint(
                    unit,
                    waypoints[index]!.x,
                    waypoints[index]!.y,
                    ctx.exactWaypoints ? { exact: true } : undefined,
                );
            }
            queueWaitAndEndTurn(unit, context);
        },
    },
    edges: [],
};
