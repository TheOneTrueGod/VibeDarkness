/**
 * `reflection` component: a unit with a see-through double it trades places with whenever it is hit. State only; the
 * behaviour lives in `reflectionHooks.ts`.
 *
 * Declare on a def with
 * `componentSpec(REFLECTION_COMPONENT, { reflectionCharacterId: 'some_reflection', offsetTiles: 2 })`. The double is a
 * character of its own, normally `intangible` (nothing can hit it), with a `displayAlpha`, the `Clone` tag and
 * `boundToCharacterId` set to the owner's character.
 *
 * Rules:
 *  - The double stands where the owner would be, mirrored through the owner's nearest enemy, so the two are on opposite
 *    sides of it. It glides there on walkable ground, so the owner can always take its place.
 *  - However many hits land in one tick, they trade places once.
 *  - The double joins in every cast the owner starts: same ability, same target.
 *  - It goes when its owner dies.
 */

import type { Unit } from '../Unit';
import { defineUnitComponent, findComponentState, getComponentOptions } from './unitComponent';

export interface ReflectionOptions {
    /** Character spawned as the double. */
    reflectionCharacterId: string;
    /** How far to the side the double appears, and stays while there is no enemy to mirror through. */
    offsetTiles: number;
    /** Ring colours of the pulse at both spots when they trade places. Default: the plain pulse. */
    pulseColors?: readonly number[];
}

export interface ReflectionState {
    /** The double's unit id; null until it has been spawned. */
    unitId: string | null;
    /** HP at the last tick; null before the first one. */
    lastHp: number | null;
    /** `castTick` of the newest cast the double has joined in. */
    lastCastTick: number | null;
}

export const REFLECTION_COMPONENT = defineUnitComponent<ReflectionState, ReflectionOptions>({
    id: 'reflection',
    create: () => ({ unitId: null, lastHp: null, lastCastTick: null }),
    toJSON: (s) => ({
        ...(s.unitId !== null ? { reflectionUnitId: s.unitId } : {}),
        ...(s.lastHp !== null ? { reflectionLastHp: s.lastHp } : {}),
        ...(s.lastCastTick !== null ? { reflectionLastCastTick: s.lastCastTick } : {}),
    }),
    fromJSON: (s, data) => {
        s.unitId = typeof data.reflectionUnitId === 'string' ? data.reflectionUnitId : null;
        s.lastHp = typeof data.reflectionLastHp === 'number' ? data.reflectionLastHp : null;
        s.lastCastTick = typeof data.reflectionLastCastTick === 'number' ? data.reflectionLastCastTick : null;
    },
});

export function peekReflectionState(unit: Unit): ReflectionState | undefined {
    return findComponentState(unit, REFLECTION_COMPONENT);
}

export function reflectionOptionsOf(unit: Unit): ReflectionOptions | undefined {
    return getComponentOptions(unit, REFLECTION_COMPONENT);
}
