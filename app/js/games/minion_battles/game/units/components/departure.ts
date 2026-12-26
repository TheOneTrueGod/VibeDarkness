/**
 * `departure` component: a unit that is leaving the battle by air (it lifts off the ground, then flies away and is
 * gone). State only; `units/departure.ts` starts it and `departureHooks.ts` plays it. Attached when it starts.
 */

import type { Unit } from '../Unit';
import { defineUnitComponent, findComponentState } from './unitComponent';

/** How a unit leaves: rise on the spot, then fly to the destination it was given. Seconds of tick time. */
export interface DepartureDef {
    /** Lifting off the ground where it stands. */
    riseSec: number;
    /** How high (px) it is drawn above its shadow once lifted. */
    riseHeightPx: number;
    /** Flying to the destination. */
    flySec: number;
    /** Height (px) it has climbed to on arrival. */
    flyHeightPx: number;
    /** Last part of the flight over which it fades away. */
    fadeSec?: number;
    /** Heroes are in a cutscene until it is gone: unharmed and never asked for orders, so it plays unbroken. */
    holdsHeroes?: boolean;
}

export interface DepartureRun {
    def: DepartureDef;
    startedAtTickTime: number;
    from: { x: number; y: number };
    to: { x: number; y: number };
    /** Heroes this departure put in a cutscene (and so releases). */
    heldUnitIds: string[];
}

export interface DepartureState {
    run: DepartureRun | null;
}

export const DEPARTURE_COMPONENT = defineUnitComponent<DepartureState>({
    id: 'departure',
    create: () => ({ run: null }),
    toJSON: (s) => (s.run ? { departure: structuredClone(s.run) } : {}),
    fromJSON: (s, data) => {
        const run = data.departure as DepartureRun | undefined;
        s.run = run && run.def ? structuredClone(run) : null;
    },
});

export function departureOf(unit: Unit): DepartureRun | null {
    return findComponentState(unit, DEPARTURE_COMPONENT)?.run ?? null;
}

export interface DepartureRenderState {
    /** Px above the ground. */
    height: number;
    maxHeight: number;
    alpha: number;
}

/** How a departing unit is drawn at `tickTime`; null when it is not departing. */
export function getDepartureRenderState(unit: Unit, tickTime: number): DepartureRenderState | null {
    const run = departureOf(unit);
    if (!run) return null;
    const { riseSec, riseHeightPx, flySec, flyHeightPx, fadeSec } = run.def;
    const elapsed = Math.max(0, tickTime - run.startedAtTickTime);
    const maxHeight = Math.max(riseHeightPx, flyHeightPx, 1);
    if (elapsed < riseSec) {
        const t = elapsed / riseSec;
        return { height: riseHeightPx * t * t * (3 - 2 * t), maxHeight, alpha: 1 };
    }
    const t = flySec > 0 ? Math.min(1, (elapsed - riseSec) / flySec) : 1;
    const left = riseSec + flySec - elapsed;
    const alpha = fadeSec && fadeSec > 0 ? Math.max(0, Math.min(1, left / fadeSec)) : 1;
    return { height: riseHeightPx + (flyHeightPx - riseHeightPx) * t, maxHeight, alpha };
}
