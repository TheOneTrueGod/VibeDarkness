/**
 * `chainBind` component: a chain on this unit. It cannot get farther than `lengthPx` from the anchor unit, however it
 * moves (walking, dashing, knockback, a teleport). State only; the clamp and the end of a chain live in
 * `chainBindHooks.ts`, the geometry in `game/chains/chainGeometry.ts`.
 *
 * - The anchor is always a unit: a stake in the floor (break it and the chain falls off) or the binder's own body.
 * - A unit carries at most one chain. Binding it again replaces the old one.
 * - Attached on first use, so any unit can be chained (`chainUnit` in `game/chains/chainOps.ts`), heroes included.
 * - `expiresAt` is world time (`gameTime`), so a Time Stop or a slowed hero does not shorten it.
 *
 * Not the vine tether of `game/tethers/` (a node on its Stem): that one blocks walkers and turns to Briar.
 */

import type { Unit } from '../Unit';
import { defineUnitComponent, findComponentState, getComponentState } from './unitComponent';

export interface ChainBind {
    /** The unit the chain is fixed to. When it dies or leaves play the chain falls off. */
    anchorUnitId: string;
    /** Who put the chain on. */
    sourceUnitId: string;
    /** The ability that did. */
    abilityId: string;
    /** Farthest the unit's centre may be from the anchor's centre. */
    lengthPx: number;
    /** World time it was put on. */
    startedAt: number;
    /** World time it falls off by itself; null = it holds until something ends it. */
    expiresAt: number | null;
    /**
     * The chain is being paid out or pulled in: `lengthPx` moves towards `toPx` by `pxPerSec` world px a second. While
     * it is caught on something solid it cannot get shorter (`chainCaughtOn`), so its unit is not pulled either.
     */
    change?: { toPx: number; pxPerSec: number };
    /** The anchor is only there for this chain (a stake): it goes when the chain does. */
    dropsAnchor?: true;
}

export interface ChainBindState {
    bind: ChainBind | null;
}

export const CHAIN_BIND_COMPONENT = defineUnitComponent<ChainBindState>({
    id: 'chainBind',
    create: () => ({ bind: null }),
    toJSON: (state) => (state.bind ? { chainBind: structuredClone(state.bind) } : {}),
    fromJSON: (state, data) => {
        const bind = data.chainBind as ChainBind | undefined;
        state.bind = bind && typeof bind.anchorUnitId === 'string' ? structuredClone(bind) : null;
    },
});

/** The chain on this unit, or null. */
export function chainOn(unit: Unit): ChainBind | null {
    return findComponentState(unit, CHAIN_BIND_COMPONENT)?.bind ?? null;
}

/** Write the chain state itself. Gameplay code uses `chainUnit` / `releaseChain` (`game/chains/chainOps.ts`). */
export function writeChain(unit: Unit, bind: ChainBind | null): void {
    if (bind) getComponentState(unit, CHAIN_BIND_COMPONENT).bind = structuredClone(bind);
    else {
        const state = findComponentState(unit, CHAIN_BIND_COMPONENT);
        if (state) state.bind = null;
    }
}
