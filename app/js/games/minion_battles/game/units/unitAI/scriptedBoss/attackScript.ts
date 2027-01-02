/**
 * Attack scripts: the order a scripted boss works through its attacks, as data on its unit def (`attackScript`), run
 * by the `scriptedBoss` AI tree.
 *
 * - One `AttackScriptPhase` per unit phase (`phases` on the def): index 0 before the first one is entered. Entering a
 *   phase starts its script from the top (`opener` once, then `loop` for ever). A unit phase past the end of the list
 *   carries on with the last script.
 * - Steps run one after the other. A `cast` waits until the unit can act, then casts; the next step starts when that
 *   cast is over. `stalk` walks after the nearest enemy. `anyOrder` plays a group in a random order (seeded), never
 *   starting with the step the last shuffle ended on, so the order cannot be learnt by heart.
 * - A step whose `onlyIf` does not hold when it comes up is passed over until the next time round, and so is a cast
 *   whose `unlessVariable` is set before it has started. While a loop has nothing to play at all, he walks after the
 *   nearest enemy.
 * - With `aheadOfDark` on a phase and a dark edge in the battle, he keeps his place in front of the edge wherever he
 *   would otherwise follow the nearest enemy or stand about. A cast waits (4 seconds at most) while the edge has
 *   overtaken him: he walks out of the dark first.
 * - The script decides when an ability is cast: its uses, and the schedule and range in its `aiSettings`, do not count.
 *   Its `canUse`, tags and cost do. A cast that is not possible for 2 seconds (`patienceSec`) is dropped, so a script
 *   never hangs.
 * - Enemies are living fighters of a hostile team: no pets, illusions, structures or stand-ins. A crystal hides nobody
 *   from him. While there is none, the script waits.
 * - Durations are world seconds. State is plain JSON on the unit's AI context.
 *
 * Different from an ability rotation (`abilityRotation.ts`), which replays a queue in fixed windows of the round.
 */

import type { DarkEdge } from '../../../lighting/pitchDark';

/**
 * Who a scripted cast is aimed at. Every pick breaks ties by unit order, so all clients agree. One that fits nobody
 * (`chained` with no chain out, `farthestUnchained` with everybody chained) looks at all enemies instead: to skip the
 * step in that case, give it an `onlyIf`. An ability without targets is not aimed.
 */
export type AttackScriptTarget =
    /** Each living enemy in turn, so nobody is singled out. Default. */
    | 'inTurn'
    | 'nearest'
    | 'farthest'
    /** The farthest enemy without a chain on it. */
    | 'farthestUnchained'
    /** An enemy this unit has chained (in turn). */
    | 'chained';

/** Skip the step unless this holds when it comes up. `Chained` is chained by this unit, `Unchained` without any chain. */
export type AttackScriptCondition = 'someoneChained' | 'nobodyChained' | 'someoneUnchained' | 'atLeastTwoEnemies';

export type AttackScriptStep =
    /**
     * `unlessVariable`: passed over while that battle variable (`game/battleVariables.ts`) is 1 or more. `patienceSec`:
     * he waits this long for it to become possible before he drops it. Default 2.
     */
    | { cast: string; at?: AttackScriptTarget; onlyIf?: AttackScriptCondition; unlessVariable?: string; patienceSec?: number }
    /** `untilSeenPx`: over sooner, the moment an enemy in his line of sight is this close (px, centre to centre). */
    | { stalk: number; untilSeenPx?: number; onlyIf?: AttackScriptCondition }
    | { anyOrder: readonly AttackScriptStep[]; onlyIf?: AttackScriptCondition };

export interface AttackScriptPhase {
    opener?: readonly AttackScriptStep[];
    loop: readonly AttackScriptStep[];
    /** While the battle has a dark edge (`engine.getDarkEdge`), he keeps his place in front of it instead of following. */
    aheadOfDark?: AheadOfDark;
}

/**
 * A place just ahead of the dark edge, across from the nearest enemy. All px, centre to centre. Where that is a wall, he
 * takes the nearest floor he can walk to instead.
 */
export interface AheadOfDark {
    /** How far ahead of the edge he stands: at least and at most. Goes before `stopShortPx`. */
    minPx: number;
    maxPx: number;
    /** He comes no closer than this to the enemy, measured along the way the dark moves. */
    stopShortPx: number;
    /** Within this of his place he stands still. Once he is further off he walks all the way there. */
    settlePx: number;
    /**
     * Once the edge has overtaken him he walks this many times as fast, until he stands in his place again. For a dark
     * that is quicker than he is, as on the way from one room to the next. Default 1.
     */
    hurry?: number;
    /**
     * World px along the way the dark moves. He goes there at once (at `hurry`), however far back the edge still is, and
     * waits for it. From there on he keeps ahead of it as usual.
     */
    waitsAtPx?: number;
}

export interface AttackScriptDef {
    phases: readonly AttackScriptPhase[];
    /** While stalking, he stops this far (px, centre to centre) from the one he follows. */
    stalkStopPx: number;
    /**
     * He stands guard first: the script does not start until an enemy in his line of sight is within `noticePx`
     * (centre to centre), or he has lost health. Once awake he stays awake. None: he starts at once.
     */
    guard?: { noticePx: number };
}

/** The script played in unit phase `phaseIndex` (0 before the first one is entered). The last one carries on. */
export function scriptPhaseAt(script: AttackScriptDef, phaseIndex: number): AttackScriptPhase | undefined {
    return script.phases[Math.min(phaseIndex, script.phases.length - 1)];
}

/** His place in front of `edge`, across from `prey`, whatever is there on the map. */
export function placeAheadOfDark(
    { minPx, maxPx, stopShortPx, waitsAtPx = -Infinity }: AheadOfDark,
    { axis, atPx }: DarkEdge,
    prey: { x: number; y: number },
): { x: number; y: number } {
    const along = Math.max(waitsAtPx, atPx + minPx, Math.min(atPx + maxPx, prey[axis] - stopShortPx));
    return axis === 'x' ? { x: along, y: prey.y } : { x: prey.x, y: along };
}

/** Every ability id a script can cast. */
export function attackScriptAbilityIds(script: AttackScriptDef): string[] {
    const ids = new Set<string>();
    const visit = (steps: readonly AttackScriptStep[] | undefined): void => {
        for (const step of steps ?? []) {
            if ('cast' in step) ids.add(step.cast);
            else if ('anyOrder' in step) visit(step.anyOrder);
        }
    };
    for (const phase of script.phases) {
        visit(phase.opener);
        visit(phase.loop);
    }
    return [...ids];
}

/** Draw span for shuffles (2^30): the engine RNG's low bits cycle, so a small range would repeat the same orders. */
const RNG_SPAN = 0x40000000;

/**
 * An `anyOrder` group in a random order whose first cast is not `lastCast`, the ability the previous shuffle ended on
 * (unless the group has no other). `randomInt` has inclusive bounds.
 */
export function shuffleAttackGroup(
    group: readonly AttackScriptStep[],
    lastCast: string | undefined,
    randomInt: (min: number, max: number) => number,
): AttackScriptStep[] {
    const below = (n: number): number => Math.floor((randomInt(0, RNG_SPAN - 1) / RNG_SPAN) * n);
    const order = [...group];
    const swap = (i: number, j: number): void => {
        [order[i], order[j]] = [order[j]!, order[i]!];
    };
    for (let i = order.length - 1; i > 0; i--) swap(i, below(i + 1));

    const castAt = (i: number): string | undefined => {
        const step = order[i];
        return step && 'cast' in step ? step.cast : undefined;
    };
    const first = order.findIndex((step) => 'cast' in step);
    if (lastCast !== undefined && castAt(first) === lastCast) {
        const others = order.map((_, i) => i).filter((i) => castAt(i) !== undefined && castAt(i) !== lastCast);
        if (others.length > 0) swap(first, others[below(others.length)]!);
    }
    return order;
}

/** The ability a run of steps ends on, for the next shuffle. */
export function lastCastOf(steps: readonly AttackScriptStep[]): string | undefined {
    for (let i = steps.length - 1; i >= 0; i--) {
        const step = steps[i]!;
        if ('cast' in step) return step.cast;
    }
    return undefined;
}
