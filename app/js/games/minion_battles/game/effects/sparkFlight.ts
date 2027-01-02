/**
 * Spark flight: a handful of sparks that burst out of a light and fly to some other place, where they gather in a
 * glow: something there is about to light up. Render-only, painted in `effect_defs/sparkFlightEffects.ts`.
 * Used by the light path director (`sparks`).
 */

import { Effect } from './Effect';

export const SPARK_FLIGHT_EFFECT_TYPE = 'SparkFlight';
/** The glow where they arrive outlasts the flight by this much. */
export const SPARK_GLOW_SECONDS = 0.5;

export interface SparkFlightEffectData extends Record<string, unknown> {
    toX: number;
    toY: number;
    /** From the burst to the moment the first of them arrive. */
    flySec: number;
    /** Varies the look from one flight to the next. */
    seed: number;
}

export function sparkFlight(from: { x: number; y: number }, to: { x: number; y: number }, flySec: number, seed: number): Effect {
    const effectData: SparkFlightEffectData = { toX: to.x, toY: to.y, flySec, seed };
    return new Effect({ x: from.x, y: from.y, duration: flySec + SPARK_GLOW_SECONDS, effectType: SPARK_FLIGHT_EFFECT_TYPE, effectData });
}
