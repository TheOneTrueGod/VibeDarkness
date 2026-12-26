/**
 * Wall Traps director: arrow slits in the walls of a map, in volleys that go off on a beat or on a cue.
 *
 * - **Volley:** one or more slits that belong together. All at once, or one after another with `staggerSec`.
 * - **Warned:** a slit lights up and its line shows on the floor for `arrow.warnSec` (half as long again in real time,
 *   `warningSeconds`), then an arrow flies down that line. It goes straight and stops at the first wall; sealed floor
 *   and shut gates let it through, so `reachTiles` ends a slit that faces one.
 * - **Whoever is there:** the walls do not care who they hit. An arrow hits heroes and creatures alike and is spent on
 *   the first body. Heroes can block or dodge it; it deals `creatureDamage` to everybody no player controls.
 * - **Beat:** `everySec` from one announcement to the next, for ever. **Cue:** one volley each time the battle variable
 *   rises (a floor plate, a trigger). A cue that comes while its volley is still announced is dropped.
 * - Runs from the moment `startVariable` is 1 or more (at once without one) until `stopWhenVariable` is; arrows already
 *   announced still fly. All times are world seconds.
 * - Drawn by `GameRenderer/renderers/TrapRenderer.ts` from this state alone.
 */

import { defineDirectorType } from '../directorTypes';

export const WALL_TRAPS_DIRECTOR_TYPE = 'wallTraps' as const;

export type SlitFacing = 'north' | 'east' | 'south' | 'west';

/** An arrow slit: the wall cell it is in (mission-global) and the way it shoots. */
export interface ArrowSlit {
    col: number;
    row: number;
    facing: SlitFacing;
    /** Tiles its arrow flies at most, counted from the slit. Default: to the first wall. */
    reachTiles?: number;
}

export type VolleyCue =
    /** `firstSec`: when the first one is announced, counted from the start. Default 0. */
    | { kind: 'beat'; everySec: number; firstSec?: number }
    /** Goes off each time this battle variable rises. */
    | { kind: 'variable'; variable: string };

export interface WallTrapVolley {
    /** Unique within the director. */
    id: string;
    slits: readonly ArrowSlit[];
    cue: VolleyCue;
    /** World seconds from one slit's announcement to the next one's, in the order of `slits`. Default 0: all at once. */
    staggerSec?: number;
}

export interface WallTrapArrow {
    /** Whose picture and name a hit shows. */
    abilityId: string;
    damage: number;
    /** To units no player controls. Default `damage`. */
    creatureDamage?: number;
    /** World px a second. */
    speed: number;
    radius: number;
    /** Turn based warning; see `warningSeconds`. */
    warnSec: number;
}

export interface WallTrapsDirectorConfig {
    type: typeof WALL_TRAPS_DIRECTOR_TYPE;
    id: string;
    arrow: WallTrapArrow;
    volleys: readonly WallTrapVolley[];
    startVariable?: string;
    stopWhenVariable?: string;
}

/** An arrow that has been announced and has not been shot yet. World px and world time. */
export interface WallTrapShot {
    /** The mouth of the slit, on the edge of its wall cell. */
    x: number;
    y: number;
    /** Radians, the way it flies. */
    angle: number;
    /** How far it will fly if it meets nobody. */
    length: number;
    announcedAt: number;
    firesAt: number;
}

export interface WallTrapsState {
    config: WallTrapsDirectorConfig;
    shots: WallTrapShot[];
    /** World time it started, or null while `startVariable` holds it. */
    startedAt: number | null;
    /** By volley id. `nextAt`: when a beat is announced next. `cueSeen`: its variable when last read, so only a rise counts. */
    volleys: Record<string, { nextAt: number; cueSeen: number }>;
}

export const WALL_TRAPS_DIRECTOR = defineDirectorType<WallTrapsDirectorConfig, WallTrapsState>({
    id: WALL_TRAPS_DIRECTOR_TYPE,
    create: (config) => ({ config: structuredClone(config), shots: [], startedAt: null, volleys: {} }),
    tick() {
        // Step 2 of docs/plans/prison-missions-2-3.md
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as WallTrapsState,
});
