/**
 * `proximityCast` component: "stay too close to this unit for a moment and it casts an ability". Used to make standing
 * next to a boss cost something without it being his turn: the cast goes off beside whatever else he is doing. State
 * only; the tick is in `proximityCastHooks.ts`.
 *
 * Declare on a def with
 * `componentSpec(PROXIMITY_CAST_COMPONENT, { triggers: [{ id: 'keys', abilityId: '1911', radiusPx: 104, lingerSec: 0.6, everySec: 3.4 }] })`.
 *
 * Rules:
 *  - An enemy counts as close while the gap between the two centres is under `radiusPx`. The linger timer runs while
 *    anyone is close and drops to 0 the moment nobody is.
 *  - After a cast it waits `everySec` before it can cast again. The linger timer may fill during that wait.
 *  - All times are world seconds. Nothing runs while the unit is held (stunned, exposed, burrowing) or casts any of
 *    `notDuring`.
 *  - The ability does not need to be on the unit's ability list, so its AI never casts it by itself.
 */

import type { Unit } from '../Unit';
import { defineUnitComponent, findComponentState, getComponentOptions } from './unitComponent';

export interface ProximityCastTrigger {
    /** Stable id, unique within the def (state is keyed by it). */
    id: string;
    /** Targetless ability to cast. */
    abilityId: string;
    radiusPx: number;
    /** How long someone has to stay close. */
    lingerSec: number;
    /** Shortest time between two casts. */
    everySec: number;
    /** Hold while the unit casts any of these. */
    notDuring?: readonly string[];
}

export interface ProximityCastOptions {
    triggers: readonly ProximityCastTrigger[];
}

export interface ProximityCastState {
    /** Seconds someone has been close, per trigger id. */
    lingered: Record<string, number>;
    /** World time each trigger may cast again. */
    readyAt: Record<string, number>;
}

function numberRecord(value: unknown): Record<string, number> {
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(Object.entries(value).filter((e): e is [string, number] => typeof e[1] === 'number'));
}

export const PROXIMITY_CAST_COMPONENT = defineUnitComponent<ProximityCastState, ProximityCastOptions>({
    id: 'proximityCast',
    create: () => ({ lingered: {}, readyAt: {} }),
    toJSON: (s) => ({
        ...(Object.keys(s.lingered).length > 0 ? { proximityLingered: { ...s.lingered } } : {}),
        ...(Object.keys(s.readyAt).length > 0 ? { proximityReadyAt: { ...s.readyAt } } : {}),
    }),
    fromJSON: (s, data) => {
        s.lingered = numberRecord(data.proximityLingered);
        s.readyAt = numberRecord(data.proximityReadyAt);
    },
});

export function peekProximityCastState(unit: Unit): ProximityCastState | undefined {
    return findComponentState(unit, PROXIMITY_CAST_COMPONENT);
}

export function proximityCastTriggersOf(unit: Unit): readonly ProximityCastTrigger[] {
    return getComponentOptions(unit, PROXIMITY_CAST_COMPONENT)?.triggers ?? [];
}
