/**
 * `forcedCast` component: casts the engine makes a unit perform (a cue, not an AI pick or an order) that came due while
 * it was burrowing. They wait here and fire once it has risen, so a burrow delays a forced cast and never loses it.
 * State only; ask for a cast with `forceCast` (`forcedCastHooks.ts`). Attached on first use.
 */

import type { Unit } from '../Unit';
import { defineUnitComponent, findComponentState } from './unitComponent';

export interface ForcedCastState {
    /** Ability ids waiting for the unit to rise, oldest first. */
    pending: string[];
}

export const FORCED_CAST_COMPONENT = defineUnitComponent<ForcedCastState>({
    id: 'forcedCast',
    create: () => ({ pending: [] }),
    toJSON: (s) => (s.pending.length > 0 ? { forcedCastPending: [...s.pending] } : {}),
    fromJSON: (s, data) => {
        s.pending = Array.isArray(data.forcedCastPending)
            ? (data.forcedCastPending as unknown[]).filter((v): v is string => typeof v === 'string')
            : [];
    },
});

export function peekForcedCastState(unit: Unit): ForcedCastState | undefined {
    return findComponentState(unit, FORCED_CAST_COMPONENT);
}
