/**
 * Shelter Strike director: one strike over a whole area that spares only a few marked shelters. The prison's bell is
 * its first use; a storm or a flood could be the next.
 *
 * - **On a cue:** it begins when `cueVariable` rises. From then on, in order:
 *   1. *Waiting*, usually no time at all: while every living hero is in a `quietAreas` cell, while an enemy is casting
 *      one of `waitsForCasts`, or while a hero on a chain could not get to any shelter. After `maxWaitSec` it begins
 *      whatever the last two say.
 *   2. *Warning*, `strike.warnSec` (half as long again in real time, `warningSeconds`): it picks `safeCount` shelters,
 *      puts out every lamp of `lampGroupIds` except the ones that belong to them, and marks the rest of the area.
 *   3. *The strike*: everyone it may hit whose middle is in the area and not in a safe shelter takes `strike.damage`,
 *      by the rules of a big attack. Then the safe shelters' gates shut for `lockSec` (nobody gets out or in).
 *   4. The gates open and the lamps come back on.
 * - **Which ones are safe:** one every hero can walk to in time from where they stand, on their chain if they have one;
 *   the pair that keeps the longest walk short, and not the ones that were safe last time as long as others will do.
 *   `firstSafe` settles the first ones by hand.
 * - A cue that comes while one is under way is dropped. It stops for good when `stopWhenVariable` is 1 or more: a strike
 *   that has not landed never does, the lamps come back on and the gates open.
 * - All times are world seconds. Drawn by `GameRenderer/renderers/ShelterRenderer.ts` from this state alone.
 */

import type { CellArea } from '../gate/gateDirector';
import { defineDirectorType } from '../directorTypes';

export const SHELTER_STRIKE_DIRECTOR_TYPE = 'shelterStrike' as const;

export interface Shelter {
    /** Unique within the director. */
    id: string;
    /** Mission-global cells that are safe in here: the room, without its doorway. */
    area: CellArea;
    /** The doorway its gate closes. Not safe, and where the clock hangs. */
    doorway: CellArea;
    /** `openVariable` of the gate in its doorway: 0 while it is locked, 1 otherwise. */
    gateVariable?: string;
    /** `groupId` of the special tiles that light it. */
    lampGroupId: string;
}

export interface ShelterStrikeDirectorConfig {
    type: typeof SHELTER_STRIKE_DIRECTOR_TYPE;
    id: string;
    /** Everything it strikes, the shelters included. Outside it nobody is hit. Mission-global. */
    area: readonly CellArea[];
    shelters: readonly Shelter[];
    /** How many stay safe. */
    safeCount: number;
    /** The first strikes spare these (shelter ids), one entry each. After that it picks. */
    firstSafe?: readonly (readonly string[])[];
    strike: {
        /** Whose picture and name a hit shows. */
        abilityId: string;
        damage: number;
        /** Turn based warning; see `warningSeconds`. */
        warnSec: number;
    };
    lockSec: number;
    /** Special tiles outside the shelters that go out as well. */
    lampGroupIds: readonly string[];
    cueVariable: string;
    /** It does not begin while every living hero is in one of these. */
    quietAreas?: readonly CellArea[];
    /** Abilities that hold a hero down: it does not begin while an enemy is casting one. */
    waitsForCasts?: readonly string[];
    maxWaitSec: number;
    /** Battle variable that is 1 from the beginning of the warning until the gates open again. */
    runningVariable?: string;
    /** Battle variable that rises by one with every strike that lands. */
    landedVariable?: string;
    stopWhenVariable?: string;
    /** A clock runs over the head of the first unit of this character as well (the one who rings the bell). */
    clockOverCharacterId?: string;
}

export type ShelterStrikePhase = 'idle' | 'waiting' | 'warning' | 'locked' | 'over';

export interface ShelterStrikeState {
    config: ShelterStrikeDirectorConfig;
    phase: ShelterStrikePhase;
    /** World time the phase began and, for `warning` and `locked`, ends. */
    since: number;
    until: number;
    /** Ids of the shelters that are safe now (`warning`, `locked`) or were last time. */
    safe: string[];
    /** Strikes begun so far. */
    begun: number;
    /** `cueVariable` when last read, so only a rise counts. */
    cueSeen: number;
}

export const SHELTER_STRIKE_DIRECTOR = defineDirectorType<ShelterStrikeDirectorConfig, ShelterStrikeState>({
    id: SHELTER_STRIKE_DIRECTOR_TYPE,
    create: (config) => ({
        config: structuredClone(config),
        phase: 'idle',
        since: 0,
        until: 0,
        safe: [],
        begun: 0,
        cueSeen: 0,
    }),
    tick() {
        // Step 4 of docs/plans/prison-missions-2-3.md
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as ShelterStrikeState,
});
