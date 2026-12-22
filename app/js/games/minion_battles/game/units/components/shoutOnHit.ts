/**
 * `shoutOnHit` component: a unit that calls something out each time it is hit (text or a rune, `game/shouts/`). State
 * only; the behaviour and the provider registry live in `shoutOnHitHooks.ts`.
 *
 * Declare on a def with `componentSpec(SHOUT_ON_HIT_COMPONENT, { provider: 'someProviderId' })`; what is shouted comes
 * from the named provider, so defs stay plain data.
 *
 * Rules:
 *  - Made for units on which every hit removes exactly 1 HP (`flatDamageReductions` with `floor: 1`): the number of hits
 *    is the HP lost. The killing hit counts too.
 *  - Shouts come at least `SHOUT_SPACING_SEC` apart; later ones wait their turn, even after the unit has died.
 */

import type { Unit } from '../Unit';
import type { ShoutStyle } from '../../shouts/shoutVfx';
import { defineUnitComponent, findComponentState, getComponentOptions } from './unitComponent';

/** Provider that shouts a looped sequence of runes, one per hit (`shoutOnHitHooks.ts`). */
export const LOOP_SEQUENCE_SHOUT_PROVIDER = 'loopSequence';

export interface ShoutOnHitOptions {
    /** Registered provider id (`registerShoutProvider`). */
    provider: string;
    /** `loopSequence`: prefix of the battle variables holding the rune symbols, `<prefix>_0`, `<prefix>_1`, ... */
    sequenceVariable?: string;
    /** `loopSequence`: shouted while those variables are unset. Omitted = silent. */
    emptyText?: string;
    /** `loopSequence`: colours and size of the shouts. */
    style?: ShoutStyle;
}

export interface ShoutOnHitState {
    /** HP already accounted for; null before the first tick. */
    lastHp: number | null;
    /** Hits taken so far. */
    hits: number;
    /** World time from which the next shout may come. */
    nextShoutAt: number;
    /** 16-bit draw behind this unit's place in a loop; null until first needed. */
    startRoll: number | null;
}

export const SHOUT_ON_HIT_COMPONENT = defineUnitComponent<ShoutOnHitState, ShoutOnHitOptions>({
    id: 'shoutOnHit',
    create: () => ({ lastHp: null, hits: 0, nextShoutAt: 0, startRoll: null }),
    toJSON: (s) => ({
        ...(s.lastHp !== null ? { shoutLastHp: s.lastHp } : {}),
        ...(s.hits > 0 ? { shoutHits: s.hits } : {}),
        ...(s.nextShoutAt > 0 ? { shoutNextAt: s.nextShoutAt } : {}),
        ...(s.startRoll !== null ? { shoutStartRoll: s.startRoll } : {}),
    }),
    fromJSON: (s, data) => {
        s.lastHp = typeof data.shoutLastHp === 'number' ? data.shoutLastHp : null;
        s.hits = typeof data.shoutHits === 'number' ? data.shoutHits : 0;
        s.nextShoutAt = typeof data.shoutNextAt === 'number' ? data.shoutNextAt : 0;
        s.startRoll = typeof data.shoutStartRoll === 'number' ? data.shoutStartRoll : null;
    },
});

export function peekShoutOnHitState(unit: Unit): ShoutOnHitState | undefined {
    return findComponentState(unit, SHOUT_ON_HIT_COMPONENT);
}

export function shoutOnHitOptionsOf(unit: Unit): ShoutOnHitOptions | undefined {
    return getComponentOptions(unit, SHOUT_ON_HIT_COMPONENT);
}
