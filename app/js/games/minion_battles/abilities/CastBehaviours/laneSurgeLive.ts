/**
 * What a running `LaneSurge` keeps, where it is at any moment, and how to read it for drawing. Types and plain sums
 * only, apart from the behaviour itself: effect painters and `GameState` are loaded before the ability registry, and the
 * behaviour loads the registry.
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
    /** How far each strip of it comes before a wall (`laneCover.ts`). Worked out as the warning begins; missing: to the end. */
    reaches?: number[];
}

/** How a surge runs and hits. */
export interface LaneSurgeNumbers {
    widthPx: number;
    /** Its front takes this long to the far end, however long the lane is. */
    runOutSec: number;
    /**
     * It lies over the whole lane for this long before its tail lets go, and it does so by itself: the moment it starts
     * it leaves the cast (`game/laneSurges/`), so the caster can go on to something else, and neither an interrupt nor
     * the caster's death ends it. Default 0: it flows on at once, and ends with its cast.
     */
    lingerSec?: number;
    /** Its tail takes this long to the far end. */
    flowSec: number;
    /** To a unit's first hit by this surge (all its lanes together), and to every one after it. A blocked hit counts as one. */
    damage: { first: number; next: number };
    /** After a hit a unit is safe from every lane of the cast for this long (world seconds). */
    againEverySec: number;
    /** How long being thrown out of the lane takes. Keep it under `againEverySec`. */
    throwSec: number;
    /** Stone that stops it is worn down for as long as it lies there, and is gone at the end (`laneSurgeRock.ts`). */
    breaksRock?: boolean;
}

/** The tail lets go slowly and then flows faster. */
const TAIL_EASE = 1.3;

type Course = Pick<LaneSurgeNumbers, 'runOutSec' | 'lingerSec' | 'flowSec'>;

/** From its start until it is gone. `lastDelaySec`: the longest `delaySec` among its lanes. */
export function laneSurgeLifeSeconds({ runOutSec, lingerSec = 0, flowSec }: Course, lastDelaySec = 0): number {
    return lastDelaySec + runOutSec + lingerSec + flowSec;
}

/** Which part of its lane a surge covers `age` seconds after it started, both 0 to 1. */
export function laneSurgeSpan({ runOutSec, lingerSec = 0, flowSec }: Course, age: number): { front: number; tail: number } {
    const share = (seconds: number, of: number): number => (seconds <= 0 ? 0 : of > 0 ? Math.min(1, seconds / of) : 1);
    return { front: share(age, runOutSec), tail: share(age - runOutSec - lingerSec, flowSec) ** TAIL_EASE };
}

/** From when to when it covers a spot `share` (0 to 1) down its lane, in seconds after it started. */
export function laneSurgeStay({ runOutSec, lingerSec = 0, flowSec }: Course, share: number): { from: number; to: number } {
    return { from: runOutSec * share, to: runOutSec + lingerSec + flowSec * share ** (1 / TAIL_EASE) };
}

/**
 * What a renderer reads off the cast payload. `front` and `tail` run from 0 (start) to 1 (end). `reaches` counts whoever
 * holds a shield up in the lane, too.
 */
export interface LaneSurgeLive {
    lanes: { x0: number; y0: number; x1: number; y1: number; front: number; tail: number; reaches?: number[] }[];
    widthPx: number;
}

/** JSON-safe: a battle restored in the middle warns, runs and hits the same. */
export interface LaneSurgeState {
    /** With how far walls let them come. */
    lanes: SurgeLane[];
    /** How long the run's window is (the caster's seconds). 0 until it opens. */
    runSec: number;
    /** How much of it has worn stone down already (seconds of its run). Missing: none. */
    wornSec?: number;
    /** Set while it runs. A surge that lingers is not the cast's any more by then, and this stays null. */
    live: LaneSurgeLive | null;
    /** It has run, or its cast was cut short: nothing more to hit or draw. */
    done: boolean;
}

/** The surges of a cast that are running right now, for drawing them (those that linger are in `LaneSurgeField`). Empty during the warning and after the end. */
export function getLaneSurges({ castBehaviourPayloads }: Pick<ActiveAbility, 'castBehaviourPayloads'>): LaneSurgeLive[] {
    const running: LaneSurgeLive[] = [];
    for (const [key, payload] of Object.entries(castBehaviourPayloads ?? {})) {
        if (!key.startsWith(LANE_SURGE_PAYLOAD_PREFIX)) continue;
        const { live } = payload as LaneSurgeState;
        if (live) running.push(live);
    }
    return running;
}
