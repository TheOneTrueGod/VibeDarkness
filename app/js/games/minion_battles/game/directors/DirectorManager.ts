/**
 * DirectorManager: the battle's directors (`GameState.directorManager`). Creates them from mission configs, ticks
 * them once per simulation tick in declaration order, and (de)serializes them with the checkpoint.
 * See `./AGENTS.md`.
 */

import type { EngineContext } from '../EngineContext';
import { BUILTIN_DIRECTOR_TYPES, type DirectorConfig } from './directorConfig';
import {
    getDirectorType,
    type DirectorConfigBase,
    type DirectorContext,
    type DirectorDef,
    type SerializedDirector,
} from './directorTypes';

/** Performance-log segment for the director phase. */
export const PERF_ENGINE_DIRECTORS = 'directors' as const;

// Keep the built-in types registered whenever the manager is loaded.
void BUILTIN_DIRECTOR_TYPES;

export interface DirectorInstance {
    readonly type: string;
    readonly id: string;
    /** Its def; undefined for a checkpointed type this build does not know (kept as-is, never ticked). */
    readonly def: DirectorDef<DirectorConfigBase, unknown> | undefined;
    state: unknown;
    finished: boolean;
}

export class DirectorManager {
    private instances: DirectorInstance[] = [];

    constructor(private readonly engine: EngineContext) {}

    get size(): number {
        return this.instances.length;
    }

    list(): readonly DirectorInstance[] {
        return this.instances;
    }

    get(id: string): DirectorInstance | undefined {
        return this.instances.find((d) => d.id === id);
    }

    /** The state of director `id` when it is of type `def`, else undefined. */
    getState<S>(id: string, def: DirectorDef<any, S>): S | undefined {
        const inst = this.get(id);
        return inst && inst.def === def ? (inst.state as S) : undefined;
    }

    private context(id: string, dt: number): DirectorContext {
        return { engine: this.engine, gameTime: this.engine.gameTime, dt, directorId: id };
    }

    /** Create a director from its mission config (after the mission's units exist). Throws on an unknown type or a duplicate id. */
    add(config: DirectorConfig | DirectorConfigBase): DirectorInstance {
        const def = getDirectorType(config.type);
        if (!def) throw new Error(`Unknown director type "${config.type}"`);
        if (this.get(config.id)) throw new Error(`Director id "${config.id}" is already in use`);
        const inst: DirectorInstance = {
            type: config.type,
            id: config.id,
            def,
            state: def.create(config, this.context(config.id, 0)),
            finished: false,
        };
        this.instances.push(inst);
        return inst;
    }

    /** Tick every running director in declaration order (`worldDt` = world seconds this tick). */
    tick(worldDt: number): void {
        for (const inst of this.instances) {
            if (inst.finished || !inst.def) continue;
            if (inst.def.tick(inst.state, this.context(inst.id, worldDt)) === 'finished') inst.finished = true;
        }
    }

    clear(): void {
        this.instances = [];
    }

    toJSON(): SerializedDirector[] {
        return this.instances.map((inst) => ({
            type: inst.type,
            id: inst.id,
            ...(inst.finished ? { finished: true as const } : {}),
            state: inst.def ? inst.def.toJSON(inst.state) : structuredClone(inst.state as Record<string, unknown>),
        }));
    }

    /** Replace every director with the checkpoint's (missing = none). */
    restoreFromJSON(data: readonly SerializedDirector[] | undefined | null): void {
        this.instances = (data ?? []).map((d) => {
            const def = getDirectorType(d.type);
            return {
                type: d.type,
                id: d.id,
                def,
                state: def ? def.fromJSON(d.state ?? {}) : structuredClone(d.state ?? {}),
                finished: d.finished === true,
            };
        });
    }
}
