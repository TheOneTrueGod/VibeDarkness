/**
 * Rounds director: somebody who walks a round, and leaves it now and then to do something. For figures who are part of
 * the map rather than of the fight (the Jailor behind his bars, who goes to ring his bell).
 *
 * - **Round:** the first living unit of `characterId` walks `path` over and over, from cell to cell. The director moves
 *   it; its own AI does nothing (`boundFixture`).
 * - **Errands:** the first one in the list that is due is run as soon as the errand before is done: it walks to `at`,
 *   stands there for `prepareSec`, raises `raise` by one, stays `staySec` more and, with `stayWhileVariable`, as long as
 *   that is 1 or more. Then it goes back to its round where it left it.
 * - **Due:** a `clock` errand `everySeconds` after the last time it was done, a `variable` errand each time its variable
 *   rises. A rise during an errand is kept.
 * - Without the unit it does nothing. All times are world seconds, so a Time Stop holds it where it stands.
 */

import { defineDirectorType } from '../directorTypes';

export const ROUNDS_DIRECTOR_TYPE = 'rounds' as const;

type Cell = { col: number; row: number };

export interface RoundsErrand {
    /** Unique within the director. */
    id: string;
    due:
        /** `firstDelaySeconds`: from its start to the first time. Default `everySeconds`. */
        | { kind: 'clock'; everySeconds: number; firstDelaySeconds?: number }
        | { kind: 'variable'; variable: string };
    /** Mission-global. Whole numbers are the middle of a cell, 21.5 is the line between columns 21 and 22. */
    at: Cell;
    /** World seconds it stands there before it raises `raise`. Default 0. */
    prepareSec?: number;
    raise: string;
    /** Default 0. */
    staySec?: number;
    stayWhileVariable?: string;
    /** Not due before this is 1 or more. */
    startVariable?: string;
    /** Never due again once this is. */
    stopWhenVariable?: string;
}

export interface RoundsDirectorConfig {
    type: typeof ROUNDS_DIRECTOR_TYPE;
    id: string;
    characterId: string;
    /** Mission-global cells, a closed round. */
    path: readonly Cell[];
    errands: readonly RoundsErrand[];
}

export type RoundsPhase = 'round' | 'going' | 'preparing' | 'staying';

export interface RoundsState {
    config: RoundsDirectorConfig;
    phase: RoundsPhase;
    /** Index into `path` of the cell it walks to. */
    leg: number;
    /** The errand it is on, or null on its round. */
    errandId: string | null;
    /** World time `preparing` or the fixed part of `staying` ends. */
    until: number;
    /** By errand id. `dueAt`: world time a clock errand is due (null before its start). `seen`: its variable when last read. */
    errands: Record<string, { dueAt: number | null; seen: number; pending: boolean }>;
}

export const ROUNDS_DIRECTOR = defineDirectorType<RoundsDirectorConfig, RoundsState>({
    id: ROUNDS_DIRECTOR_TYPE,
    create: (config) => ({
        config: structuredClone(config),
        phase: 'round',
        leg: 0,
        errandId: null,
        until: 0,
        errands: {},
    }),
    tick() {
        // Step 5 of docs/plans/prison-missions-2-3.md
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as RoundsState,
});
