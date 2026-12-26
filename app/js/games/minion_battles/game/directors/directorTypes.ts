/**
 * Directors: mission-declared, serialized, per-tick controllers that coordinate a set of units (see `./AGENTS.md`).
 *
 * A director TYPE is registered once with `defineDirectorType` (like unit components): it owns `create`, `tick`,
 * `toJSON` and `fromJSON`. A director INSTANCE is declared by a mission (`directors: [{ type, id, ... }]`), created
 * in `initializeGameState` after the units spawn (before them with `changesFloor`), ticked by `DirectorManager` every simulation tick and checkpointed
 * with the battle.
 *
 * Determinism: directors run on every client. They may only use the engine's seeded RNG
 * (`ctx.engine.generateRandomInteger`), world time (`ctx.gameTime`) for cadences, and engine id allocation.
 */

import type { EngineContext } from '../EngineContext';

/** What every director config carries: its registered type and a stable instance id (unique in the mission). */
export interface DirectorConfigBase {
    type: string;
    id: string;
}

/** Everything a director may touch while it is created or ticked. */
export interface DirectorContext {
    engine: EngineContext;
    /** World time (`engine.gameTime`): a Time Stop or world slow holds it. */
    gameTime: number;
    /** World seconds this tick (0 at creation). */
    dt: number;
    /** This director's instance id. */
    directorId: string;
}

/** `tick` returns `'finished'` when the director has nothing left to do: it is kept (and serialized) but never ticked again. */
export type DirectorTickStatus = 'finished' | void;

export interface DirectorDef<C extends DirectorConfigBase = DirectorConfigBase, S = unknown> {
    /** Type id; matches `config.type`. */
    readonly id: C['type'];
    /**
     * Its `create` changes the floor (a gate that starts shut), so a mission creates it before anybody is placed:
     * nobody is put where there is no floor. It ticks before the others.
     */
    readonly changesFloor?: true;
    /** Initial runtime state from the mission config. Runs once, after the mission's units are spawned (see `changesFloor`). */
    create(config: C, ctx: DirectorContext): S;
    /** Once per simulation tick (skipped during a story pause), before the unit-component hooks. */
    tick(state: S, ctx: DirectorContext): DirectorTickStatus;
    /** JSON-safe copy of the state (no unit references: store unit ids). */
    toJSON(state: S): Record<string, unknown>;
    fromJSON(data: Record<string, unknown>): S;
}

/** One director in a checkpoint. */
export interface SerializedDirector {
    type: string;
    id: string;
    /** Present (true) once the director finished; absent while it runs. */
    finished?: true;
    state: Record<string, unknown>;
}

const REGISTRY = new Map<string, DirectorDef<any, any>>();

/** Register a director type (once, at module load). Throws when another def already owns the id. */
export function defineDirectorType<C extends DirectorConfigBase, S>(def: DirectorDef<C, S>): DirectorDef<C, S> {
    const existing = REGISTRY.get(def.id);
    if (existing && existing !== def) throw new Error(`Director type "${def.id}" is already registered`);
    REGISTRY.set(def.id, def);
    return def;
}

export function getDirectorType(id: string): DirectorDef<DirectorConfigBase, unknown> | undefined {
    return REGISTRY.get(id);
}
