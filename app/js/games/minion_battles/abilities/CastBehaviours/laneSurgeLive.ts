/**
 * What a running `LaneSurge` keeps on its cast, and how to read it for drawing. Types and a reader only, apart from the
 * behaviour itself: effect painters are loaded before the ability registry, and the behaviour loads the registry.
 */

import type { ActiveAbility } from '../../game/types';

/** Where a cast keeps its surges: `castBehaviourPayloads[LANE_SURGE_PAYLOAD_PREFIX + id]`. */
export const LANE_SURGE_PAYLOAD_PREFIX = 'laneSurge:';

export interface SurgeLane {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    /** Starts this much later than the first one. Default 0. */
    delaySec?: number;
}

/** What a renderer reads off the cast payload. `front` and `tail` run from 0 (start) to 1 (end). */
export interface LaneSurgeLive {
    lanes: { x0: number; y0: number; x1: number; y1: number; front: number; tail: number }[];
    widthPx: number;
}

/** JSON-safe: a battle restored in the middle warns, runs and hits the same. */
export interface LaneSurgeState {
    /** Already cut at walls. */
    lanes: SurgeLane[];
    /** How long the run's window is (the caster's seconds). 0 until it opens. */
    runSec: number;
    /** Set while it runs. */
    live: LaneSurgeLive | null;
    /** It has run, or its cast was cut short: nothing more to hit or draw. */
    done: boolean;
}

/** The surges of a cast that are running right now, for drawing them. Empty during the warning and after the end. */
export function getLaneSurges({ castBehaviourPayloads }: Pick<ActiveAbility, 'castBehaviourPayloads'>): LaneSurgeLive[] {
    const running: LaneSurgeLive[] = [];
    for (const [key, payload] of Object.entries(castBehaviourPayloads ?? {})) {
        if (!key.startsWith(LANE_SURGE_PAYLOAD_PREFIX)) continue;
        const { live } = payload as LaneSurgeState;
        if (live) running.push(live);
    }
    return running;
}
