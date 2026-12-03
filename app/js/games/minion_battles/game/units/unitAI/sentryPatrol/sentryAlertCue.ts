/**
 * The cry a sentry lets out when it wakes: a howl that expands to the alert radius, and a red
 * exclamation that pops up off the unit. Both are purely visual.
 */

import { Effect } from '../../../effects/Effect';
import type { Unit } from '../../Unit';

export const SENTRY_ALERT_HOWL_EFFECT_TYPE = 'HowlShockwave';
export const SENTRY_ALERT_MARK_EFFECT_TYPE = 'AlertMark';
export const SENTRY_ALERT_HOWL_SEC = 0.75;
export const SENTRY_ALERT_MARK_SEC = 0.9;
/** Extra climb, above the unit's radius, so the mark clears the body. */
export const SENTRY_ALERT_MARK_RISE_PX = 28;
export const SENTRY_ALERT_MARK_COLOR = 0xff2a2a;
/** Pale miasma out to the husk's body colour: a husk's howl, not a wolf's. */
export const SENTRY_ALERT_HOWL_COLORS = [0xd6e2a8, 0x8fa35a, 0x4a5236] as const;

export function spawnSentryAlertCue(
    unit: Pick<Unit, 'id' | 'x' | 'y' | 'radius'>,
    radiusPx: number,
    addEffect: (effect: Effect) => void,
): void {
    addEffect(new Effect({
        x: unit.x,
        y: unit.y,
        duration: SENTRY_ALERT_HOWL_SEC,
        effectType: SENTRY_ALERT_HOWL_EFFECT_TYPE,
        effectRadius: radiusPx,
        effectData: { colors: [...SENTRY_ALERT_HOWL_COLORS], radius: radiusPx },
    }));
    addEffect(new Effect({
        x: unit.x,
        y: unit.y,
        duration: SENTRY_ALERT_MARK_SEC,
        effectType: SENTRY_ALERT_MARK_EFFECT_TYPE,
        effectData: {
            followUnitId: unit.id,
            risePx: unit.radius + SENTRY_ALERT_MARK_RISE_PX,
            color: SENTRY_ALERT_MARK_COLOR,
        },
    }));
}
