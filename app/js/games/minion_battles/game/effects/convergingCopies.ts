/**
 * Converging copies: flickering copies of a unit circle the spot where it is about to appear and close in on it. An
 * arrival telegraph for any unit with a character sprite; whoever spawns the unit does so `seconds` of world time after
 * adding the effect.
 *
 * The closing-in runs on wall time (`Effect.settleSeconds`), so it plays out even at a pause plane; the effect itself
 * lasts `seconds` of world time, so the copies then rest on the spot until the game catches up and the unit appears.
 */

import { Effect } from './Effect';

export const CONVERGING_COPIES_EFFECT_TYPE = 'ConvergingCopies';

/** Kept this much longer (s) than the arrival, resting under the new unit, so no frame shows an empty spot. */
const HANDOVER_SECONDS = 1 / 30;

export interface ConvergingCopiesStyle {
    copies: number;
    /** Distance (px) the copies start from the spot. */
    startRadiusPx: number;
    /** Turns round the spot on the way in. */
    turns: number;
    /** Times per second a copy flips between bright and faint. */
    flickerHz: number;
}

export const CONVERGING_COPIES_DEFAULT: ConvergingCopiesStyle = {
    copies: 4,
    startRadiusPx: 44,
    turns: 0.75,
    flickerHz: 30,
};

export interface ConvergingCopiesData extends ConvergingCopiesStyle {
    seconds: number;
    /** Character sprite key (`UnitDefEntry.characterSpriteKey`). */
    sprite: string;
    /** Radius (px) of the arriving unit. */
    unitRadius: number;
    /** The arriving unit's cast tint, when it comes in already coloured. */
    color?: number;
}

export interface ConvergingCopiesOptions extends Pick<ConvergingCopiesData, 'seconds' | 'sprite' | 'unitRadius' | 'color'> {
    x: number;
    y: number;
    style?: Partial<ConvergingCopiesStyle>;
}

export function createConvergingCopies({ x, y, style, ...arrival }: ConvergingCopiesOptions): Effect {
    const data: ConvergingCopiesData = { ...CONVERGING_COPIES_DEFAULT, ...style, ...arrival };
    return new Effect({
        x,
        y,
        duration: arrival.seconds + HANDOVER_SECONDS,
        effectType: CONVERGING_COPIES_EFFECT_TYPE,
        effectData: { ...data },
        timeDomain: 'world',
    });
}

const FAINT_ALPHA = 0.3;

/** Where copy `index` is, from the spot, and how opaque, `settleSeconds` after the effect began. */
export function convergingCopyPose(
    data: ConvergingCopiesData,
    index: number,
    settleSeconds: number,
): { x: number; y: number; alpha: number } {
    const t = Math.max(0, Math.min(1, settleSeconds / data.seconds));
    if (t >= 1) return { x: 0, y: 0, alpha: 1 };
    const radius = data.startRadiusPx * (1 - t);
    const angle = (index / data.copies + data.turns * t) * Math.PI * 2;
    // Neighbours flip in opposite phase, so some copies are always bright.
    const bright = (Math.floor(settleSeconds * data.flickerHz) + index) % 2 === 0;
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, alpha: bright ? 1 : FAINT_ALPHA };
}
