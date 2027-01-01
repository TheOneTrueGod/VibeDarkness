/**
 * What the rest of the game may do to the battle's nightfall director. Each returns false when there is none, or when
 * it cannot be done right now.
 */

import { findNightfallState } from '../../arenas/nightfallView';
import type { EngineContext } from '../../EngineContext';
import { FIXED_DT } from '../../gameConstants';
import { edgeRushEnd, type EdgeRushSpec } from './edgeRush';

/**
 * The dark rolls out now (`edgeRush.ts`), from wherever its edge is; if that was being thrown back, no longer. Not while
 * it is rolling out already.
 */
export function startEdgeRush(engine: EngineContext, spec: EdgeRushSpec): boolean {
    const state = findNightfallState(engine);
    if (!state || state.rush || spec.tiles <= 0 || spec.pxPerSec <= 0) return false;
    const { pxPerSec, carryAheadPx, rideAheadPx, sourceUnitId, abilityId, blockedDamage } = spec;
    state.push = null;
    state.rush = {
        fromPx: state.edgePx,
        toPx: edgeRushEnd(state.edgePx, spec),
        pxPerSec,
        carryAheadPx,
        rideAheadPx,
        sourceUnitId,
        abilityId,
        blockedDamage,
        leftBehind: [],
    };
    return true;
}

/**
 * Throw the dark back by `byPx` over `seconds`, but not behind where it began. It comes on again by itself afterwards,
 * and what is out stays out. A second push while the first one lasts adds to it. Not while the dark is rolling out.
 */
export function pushDarkEdge(engine: EngineContext, byPx: number, seconds: number): boolean {
    const state = findNightfallState(engine);
    if (!state || state.rush || byPx <= 0) return false;
    const toPx = Math.max(state.config.startAtPx, (state.push?.toPx ?? state.edgePx) - byPx);
    if (toPx >= state.edgePx) return false;
    state.push = { toPx, pxPerSec: (state.edgePx - toPx) / Math.max(seconds, FIXED_DT) };
    return true;
}
