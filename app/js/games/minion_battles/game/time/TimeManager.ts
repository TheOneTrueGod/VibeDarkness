/**
 * TimeManager — owned by `GameState`. Holds the base pace, world pace and active Time Stops, and answers
 * "how fast does this actor step this tick?". See `./AGENTS.md`.
 */
import { BASE_PACE_MAX, BASE_PACE_MIN } from '../battleRules';
import { FIXED_DT } from '../gameConstants';
import {
    MAX_SCENE_TICK_SECONDS,
    MAX_TIME_STOP_TICK_SECONDS,
    WORLD_PACE_MIN,
    type FrozenHitPolicy,
} from './timeConstants';

export interface TimeStop {
    id: string;
    sourceActorId: string | null;
    /** `engine.gameTick` when started. The stop covers the next `durationTicks` ticks. */
    startTick: number;
    durationTicks: number;
    /** Actors that keep stepping during the stop (at `exemptRate`). */
    exemptActorIds: string[];
    /** Multiplier of FIXED_DT for exempt actors (ignores focal pace and the stop; base pace still applies). */
    exemptRate: number;
    /** The Time Stop def's own policy. Undefined = not specified (per-hit option, then the engine default decide). */
    frozenHitPolicy?: FrozenHitPolicy;
    /** An authored scene plays during the stop: see {@link StartTimeStopSpec.scene}. Omitted unless true. */
    scene?: true;
}

export interface StartTimeStopSpec {
    sourceActorId?: string | null;
    /** Tick-time seconds at base pace 1; clamped to `MAX_TIME_STOP_TICK_SECONDS`, then stretched by `1 / basePace`. */
    durationTickSeconds: number;
    exemptActorIds?: readonly string[];
    exemptRate?: number;
    frozenHitPolicy?: FrozenHitPolicy;
    /**
     * The battle stands still while an authored scene plays (spoken lines, an echo). Nobody is asked for orders
     * from the tick it starts on, it may last up to `MAX_SCENE_TICK_SECONDS`, and base pace does not stretch it:
     * what it shows runs on wall time.
     */
    scene?: boolean;
}

export interface SerializedTimeManager {
    worldPace: number;
    timeStops: TimeStop[];
    nextTimeStopSeq: number;
    /** Omitted while 1. */
    basePace?: number;
    /** Omitted until the speed has been something other than 1. */
    tickAnchor?: TickTimeAnchor;
}

/** Tick time `time` was reached at `tick`; later ticks count from here at the current base pace. */
export interface TickTimeAnchor {
    tick: number;
    time: number;
}

/**
 * Pure rule for the focal part of world pace: min of focal requests clamped to `[WORLD_PACE_MIN, 1]`; 1 when
 * none. (Base pace and Time Stop → 0 are applied by the manager.)
 */
export function computeWorldPace(focalRequests: readonly number[]): number {
    let pace = 1;
    for (const r of focalRequests) if (r < pace) pace = r;
    if (pace === 1) return 1;
    return Math.max(WORLD_PACE_MIN, pace);
}

export class TimeManager {
    /** World seconds per tick ÷ FIXED_DT, base pace included. Resolved at the start of each tick. */
    worldPace = 1;
    timeStops: TimeStop[] = [];
    private nextTimeStopSeq = 0;
    private _basePace = 1;
    /** Null while the pace has always been 1: tick time is then plain `gameTick * FIXED_DT`. */
    private tickAnchor: TickTimeAnchor | null = null;

    /**
     * Speed of the whole battle: a constant factor on world pace, on Time-Stop-exempt actors and on Time Stop
     * lengths. 1 is normal speed, where every formula takes its plain path (no extra multiply).
     */
    get basePace(): number {
        return this._basePace;
    }

    /**
     * Change the battle's speed, clamped to `[BASE_PACE_MIN, BASE_PACE_MAX]` (a non-finite value is ignored).
     * World pace follows from the next tick. A Time Stop already running keeps its length in ticks.
     * `atTick` = `engine.gameTick` for a change during a battle, so tick time carries on from where it is.
     * Leave it 0 only at the start of a battle, which forgets any earlier speed.
     */
    setBasePace(pace: number, atTick = 0): void {
        if (!Number.isFinite(pace)) return;
        const next = Math.min(BASE_PACE_MAX, Math.max(BASE_PACE_MIN, pace));
        if (atTick <= 0) {
            this.tickAnchor = next === 1 ? null : { tick: 0, time: 0 };
        } else if (next !== this._basePace) {
            this.tickAnchor = { tick: atTick, time: this.tickTimeAt(atTick) };
        }
        this._basePace = next;
    }

    /**
     * Tick time at `gameTick`: seconds of battle at its base pace. Advances every tick, Time Stop included.
     * A speed change never makes it jump or run backwards (for ticks from the change on).
     */
    tickTimeAt(gameTick: number): number {
        const anchor = this.tickAnchor;
        if (!anchor) return gameTick * FIXED_DT;
        return anchor.time + (gameTick - anchor.tick) * FIXED_DT * this._basePace;
    }

    /** Single entry point to start a Time Stop (duration clamped). `currentTick` = `engine.gameTick`. */
    startTimeStop(spec: StartTimeStopSpec, currentTick: number): TimeStop {
        const scene = spec.scene === true;
        const longest = scene ? MAX_SCENE_TICK_SECONDS : MAX_TIME_STOP_TICK_SECONDS;
        const seconds = Math.min(longest, Math.max(0, spec.durationTickSeconds));
        const ticks = seconds / FIXED_DT;
        const stop: TimeStop = {
            id: `timestop_${this.nextTimeStopSeq++}`,
            sourceActorId: spec.sourceActorId ?? null,
            startTick: currentTick,
            // Exempt actors step at base pace, so a slower battle needs more ticks for the same action.
            durationTicks: Math.max(1, Math.round(this._basePace === 1 || scene ? ticks : ticks / this._basePace)),
            exemptActorIds: [...(spec.exemptActorIds ?? [])],
            exemptRate: spec.exemptRate ?? 1,
            ...(spec.frozenHitPolicy !== undefined ? { frozenHitPolicy: spec.frozenHitPolicy } : {}),
            ...(scene ? { scene } : {}),
        };
        this.timeStops.push(stop);
        return stop;
    }

    /** Single entry point to end a Time Stop early. Returns the removed stop, if any. */
    endTimeStop(id: string): TimeStop | undefined {
        const i = this.timeStops.findIndex((s) => s.id === id);
        if (i < 0) return undefined;
        return this.timeStops.splice(i, 1)[0];
    }

    /** The active Time Stop with this id, if any. */
    getTimeStop(id: string): TimeStop | undefined {
        return this.timeStops.find((s) => s.id === id);
    }

    /**
     * Make `actorId` exempt from a running Time Stop (it keeps stepping at the stop's `exemptRate`).
     * Returns false for an unknown stop or when the actor is already exempt (no duplicates). The change is read
     * by `getStepRate`, so units feel it from the next tick's clock advance; projectiles from the next projectile
     * phase. Saved by `toJSON` like the rest of the stop. Call through `engine.addTimeStopExempt` (emits the event).
     */
    addExempt(stopId: string, actorId: string): boolean {
        const stop = this.getTimeStop(stopId);
        if (!stop || stop.exemptActorIds.includes(actorId)) return false;
        stop.exemptActorIds.push(actorId);
        return true;
    }

    /** Remove `actorId` from a running Time Stop's exempt set. Returns false for an unknown stop or a non-member. */
    removeExempt(stopId: string, actorId: string): boolean {
        const stop = this.getTimeStop(stopId);
        if (!stop) return false;
        const i = stop.exemptActorIds.indexOf(actorId);
        if (i < 0) return false;
        stop.exemptActorIds.splice(i, 1);
        return true;
    }

    get isTimeStopActive(): boolean {
        return this.timeStops.length > 0;
    }

    /** An authored scene is playing (a `scene` stop), from the tick that starts it on. */
    get isSceneActive(): boolean {
        return this.timeStops.some((s) => s.scene === true);
    }

    /** Remove stops that have run their tick-time duration before `tickToRun`. Returns the ended stops. */
    expireTimeStops(tickToRun: number): TimeStop[] {
        if (this.timeStops.length === 0) return [];
        const ended = this.timeStops.filter((s) => tickToRun - s.startTick > s.durationTicks);
        if (ended.length > 0) this.timeStops = this.timeStops.filter((s) => !ended.includes(s));
        return ended;
    }

    /**
     * Resolve `worldPace` for the tick about to run: expire stops, then 0 while any stop is active,
     * else base pace times the focal rule. Returns the ended stops (for events).
     */
    resolveWorldPace(focalRequests: readonly number[], tickToRun: number): TimeStop[] {
        const ended = this.expireTimeStops(tickToRun);
        if (this.timeStops.length > 0) {
            this.worldPace = 0;
        } else {
            const focalPace = computeWorldPace(focalRequests);
            this.worldPace = this._basePace === 1 ? focalPace : this._basePace * focalPace;
        }
        return ended;
    }

    private getExemptStop(actorId: string): TimeStop | undefined {
        for (const s of this.timeStops) if (s.exemptActorIds.includes(actorId)) return s;
        return undefined;
    }

    /**
     * The frozen-hit policy a Time Stop imposes on a (frozen) actor, or undefined when no active stop that
     * freezes it defines one. Exempt actors are not frozen by that stop.
     */
    getFrozenHitPolicy(actorId: string): FrozenHitPolicy | undefined {
        for (const s of this.timeStops) {
            if (s.frozenHitPolicy !== undefined && !s.exemptActorIds.includes(actorId)) return s.frozenHitPolicy;
        }
        return undefined;
    }

    /**
     * Per-tick multiplier of FIXED_DT for an actor: `worldPace × tempo`, or `exemptRate × tempo × basePace`
     * for Time-Stop-exempt actors. `tempo` defaults to 1 until actors carry tempo (Step 3).
     */
    getStepRate(actor: { id: string }, tempo = 1): number {
        if (this.timeStops.length > 0) {
            const stop = this.getExemptStop(actor.id);
            if (!stop) return 0;
            const rate = stop.exemptRate * tempo;
            return this._basePace === 1 ? rate : rate * this._basePace;
        }
        return this.worldPace === 1 ? tempo : this.worldPace * tempo;
    }

    /** True when state equals a fresh manager (used to omit it from JSON/fingerprints). */
    isDefault(): boolean {
        return (
            this.worldPace === 1 &&
            this.timeStops.length === 0 &&
            this.nextTimeStopSeq === 0 &&
            this._basePace === 1 &&
            this.tickAnchor === null
        );
    }

    toJSON(): SerializedTimeManager {
        return {
            worldPace: this.worldPace,
            timeStops: this.timeStops.map((s) => ({ ...s, exemptActorIds: [...s.exemptActorIds] })),
            nextTimeStopSeq: this.nextTimeStopSeq,
            ...(this._basePace === 1 ? {} : { basePace: this._basePace }),
            ...(this.tickAnchor === null ? {} : { tickAnchor: { ...this.tickAnchor } }),
        };
    }

    /** Restore in place (GameState owns a readonly instance). */
    restoreFromJSON(data: SerializedTimeManager | null | undefined): void {
        this.worldPace = data?.worldPace ?? 1;
        this.timeStops = (data?.timeStops ?? []).map((s) => ({ ...s, exemptActorIds: [...s.exemptActorIds] }));
        this.nextTimeStopSeq = data?.nextTimeStopSeq ?? 0;
        this._basePace = data?.basePace ?? 1;
        this.tickAnchor = data?.tickAnchor ? { ...data.tickAnchor } : null;
    }

    static fromJSON(data: SerializedTimeManager | null | undefined): TimeManager {
        const tm = new TimeManager();
        tm.restoreFromJSON(data);
        return tm;
    }
}
