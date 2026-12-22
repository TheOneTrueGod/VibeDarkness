/** Lay Hands juice: the locked emitter's light draws inward before it flies off as a projectile. */

import { Effect } from '../../../game/effects/Effect';
import {
    LAY_HANDS_ACTIVE,
    LAY_HANDS_COLOR,
    LAY_HANDS_GATHER_RADIUS,
    LAY_HANDS_IMPACT_AT,
    LAY_HANDS_LIGHT_RADIUS,
    LAY_HANDS_WINDUP,
} from './0806Constants';

export interface LayHandsVfxEngine {
    addEffect(effect: Effect): void;
}

/** A gold ring closes on the emitter, reaching the projectile's size as it launches. */
export function spawnLayHandsGather(engine: LayHandsVfxEngine, at: { x: number; y: number }): void {
    engine.addEffect(new Effect({
        x: at.x,
        y: at.y,
        duration: LAY_HANDS_WINDUP + LAY_HANDS_ACTIVE * LAY_HANDS_IMPACT_AT,
        effectType: 'Explosion',
        effectRadius: LAY_HANDS_GATHER_RADIUS,
        effectProperties: {
            radius: LAY_HANDS_GATHER_RADIUS,
            endRadius: LAY_HANDS_LIGHT_RADIUS,
            color: LAY_HANDS_COLOR,
            direction: 'contract',
            shape: 'ring',
        },
    }));
}
