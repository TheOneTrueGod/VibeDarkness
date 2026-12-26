/**
 * Packs director: creatures that keep coming out of the same holes, a pack at a time.
 *
 * - **Clock or cue:** a pack every `everySeconds`, or one each time a battle variable rises. Packs do not wait for each
 *   other: `maxAliveByPlayers` is what keeps them from piling up. A pack is cut to the room left under it, and one with
 *   no room is skipped.
 * - **Seen coming:** `warnSeconds` before a pack comes out, its holes stir. Where they come out is settled then.
 * - **Where:** `from: 'all'` splits a pack evenly over the holes, `'inTurn'` takes one hole after another, `'farthest'`
 *   the hole farthest from the nearest hero. They come out on open tiles beside each other, never in a wall.
 * - Counts only the units it let out itself, by id, and scales their health to the party like every other enemy.
 * - Runs from the moment `startVariable` is 1 or more (at once without one) until `stopWhenVariable` is: then no more
 *   come, also not one that was already stirring. Who is out stays. All times are world seconds.
 *
 * Different from the respawner, which keeps up a number, and from cell release, which never has two groups at once.
 */

import type { EnemySpawnDef } from '../../../storylines/types';
import type { CountByPlayers } from '../../units/spawning/spawnScaledEnemy';
import { defineDirectorType } from '../directorTypes';

export const PACKS_DIRECTOR_TYPE = 'packs' as const;

export type PacksClock =
    /** `firstDelaySeconds`: from the start to the first pack coming out. Default `everySeconds`. */
    | { everySeconds: number; firstDelaySeconds?: number }
    /** A pack comes out `delaySeconds` (at least `warnSeconds`) after the battle variable rises. */
    | { cueVariable: string; delaySeconds?: number };

export interface PacksDirectorConfig {
    type: typeof PACKS_DIRECTOR_TYPE;
    id: string;
    /** One of the pack. Its `position` and `unitId` are ignored. */
    template: EnemySpawnDef;
    /** Mission-global open cells. */
    holes: readonly { col: number; row: number }[];
    /** Default `'all'`. */
    from?: 'all' | 'inTurn' | 'farthest';
    /** How many come in a pack: the entry with the highest `minPlayers` the party reaches. */
    size: CountByPlayers;
    maxAliveByPlayers?: CountByPlayers;
    clock: PacksClock;
    warnSeconds: number;
    startVariable?: string;
    stopWhenVariable?: string;
}

export interface PacksState {
    config: PacksDirectorConfig;
    /** As the party size picked them. `maxAlive` null = no limit. */
    size: number;
    maxAlive: number | null;
    /** World time it started, or null while `startVariable` holds it. */
    startedAt: number | null;
    /** World time the next pack of a clock comes out. */
    nextAt: number;
    /** The cue variable when last read, so only a rise counts. */
    cueSeen: number;
    /** Packs on their way: their holes stir until `at`. */
    stirring: { holes: { col: number; row: number }[]; since: number; at: number }[];
    /** Ids of the living units it let out. */
    alive: string[];
    /** The hole `'inTurn'` takes next. */
    turn: number;
}

export const PACKS_DIRECTOR = defineDirectorType<PacksDirectorConfig, PacksState>({
    id: PACKS_DIRECTOR_TYPE,
    create: (config) => ({
        config: structuredClone(config),
        size: 0,
        maxAlive: null,
        startedAt: null,
        nextAt: 0,
        cueSeen: 0,
        stirring: [],
        alive: [],
        turn: 0,
    }),
    tick() {
        // Step 3 of docs/plans/prison-missions-2-3.md
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as PacksState,
});
