/** Small marks in the air round a gaoler: a word that rises off him, and rings that run outwards. */

import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import type { Point } from '../../abilities/strikeShapes';
import { Effect } from '../../game/effects/Effect';
import type { Unit } from '../../game/units/Unit';

const FLOATING_TEXT_SEC = 1.4;
const FLOATING_TEXT_RISE_PX = 26;
const RING_OUT_SEC = 0.5;

/** Text that rises off a unit. */
export function floatText(engine: Pick<AbilityEngineContext, 'addEffect'>, at: Unit, text: string, color: number): void {
    const y = at.y - at.radius;
    engine.addEffect(new Effect({
        x: at.x,
        y,
        duration: FLOATING_TEXT_SEC,
        effectType: 'FloatingText',
        effectData: { text, color, amount: 0, originX: at.x, originY: y, dirX: 0, dirY: -1, flightPx: FLOATING_TEXT_RISE_PX, arcPx: 0 },
    }));
}

/** Thin rings that run outwards over the floor from a spot. */
export function ringOut(engine: Pick<AbilityEngineContext, 'addEffect'>, { x, y }: Point, color: number, radius: number): void {
    engine.addEffect(new Effect({
        x,
        y,
        duration: RING_OUT_SEC,
        effectType: 'Pulse',
        effectData: { colors: [color, color, color], maxRadius: radius },
    }));
}
