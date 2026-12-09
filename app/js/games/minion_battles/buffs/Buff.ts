/**
 * Buff - Base class for unit buffs/debuffs.
 *
 * Buffs have a type (string union), duration (rounds or seconds), and optional properties.
 * All buffs are serializable and deserializable for checkpoint/sync.
 */

/** Duration can be in rounds or seconds. */
export type BuffDuration =
    | { value: number; unit: 'rounds' }
    | { value: number; unit: 'seconds' };

import type { Unit } from '../game/units/Unit';
import type { EventBus } from '../game/EventBus';
import type { TerrainManager } from '../terrain/TerrainManager';
import type { EngineContext } from '../game/EngineContext';
import type { Effect } from '../game/effects/Effect';
import type { TimeModifier } from '../game/time/TimeModifier';
import type { BuffParticleAuraDef, BuffRenderEmitContext } from '../game/effects/buffParticleAura';
import type { SenseGrant } from '../game/visibility/senses';
import type { BuffHudDef } from './buffHudDef';

/**
 * Which clock a timed buff's duration runs on. `'world'` (default): `engine.gameTime`. `'owner'`: the
 * buff holder's `unit.localTime`, so the buff pauses while the unit is frozen and follows its tempo
 * (use for buffs that represent motion, e.g. `LiftedBuff`).
 */
export type BuffClock = 'world' | 'owner';

/** Context passed to {@link Buff.onBeforeExpire} when a timed buff is removed. */
export interface BuffExpireContext {
    gameTime: number;
    roundNumber: number;
    eventBus: EventBus;
    terrainManager: TerrainManager | null;
    /** Live unit list for expire-time AoE (e.g. slam knockback). */
    units?: readonly Unit[];
    interruptUnitAndRefundAbilities?(unit: Unit): void;
    /** Spawn a visual effect at expiry (e.g. a detonation burst). */
    addEffect?(effect: Effect): void;
    /** The engine, for expiry hooks that change the world (e.g. returning an exiled unit). */
    engine?: EngineContext;
}

/** Serializable buff data. Subclasses extend with their own fields. */
export interface BuffSerialized {
    _type: string;
    /** Game time (seconds) when buff was applied. Used for seconds-based duration. */
    appliedAtTime?: number;
    /** Round number when buff was applied. Used for rounds-based duration. */
    appliedAtRound?: number;
    /** Duration value. */
    durationValue: number;
    /** Duration unit. */
    durationUnit: 'rounds' | 'seconds';
}

/**
 * Base Buff class. Subclasses extend and add type-specific properties.
 * Buffs are identified by their _type string for fast lookup.
 */
export abstract class Buff {
    /** Unique type string for this buff (e.g. 'stunned'). Used for hasBuff checks. */
    abstract readonly _type: string;

    /** Duration of the buff. */
    readonly duration: BuffDuration;

    /**
     * When true, a unit carrying this buff cannot take new orders or advance along a movement
     * path (read by `Unit.canAct()` and the `unitMovementTick` guard). Subclasses override.
     * Stunned / exposed / lifted still use their hardcoded checks; new blocking buffs should
     * set this instead of growing those type-string lists.
     */
    readonly blocksActing: boolean = false;

    /**
     * When true, a unit carrying this buff cannot START a cast (ability or special action) but may still
     * walk, path and chase (read by `Unit.canStartAbilities()`, which gates AI cast picks and order
     * application). Unlike {@link blocksActing} it leaves movement alone and does not interrupt a running
     * cast. Subclasses override (e.g. `SummoningSicknessBuff`).
     */
    readonly blocksAbilities: boolean = false;

    /**
     * When true, something else pins this unit's position (e.g. a grab holding it on the grabber): it is
     * exempt from CrowdSpacing and occupancy shoves, so the pin is not pushed apart. Subclasses override.
     */
    readonly bodyHeld: boolean = false;

    /**
     * Clock the duration runs on (def-pattern property; subclasses override). Default `'world'`.
     * With `'owner'`, `appliedAtTime` is a local-time timestamp on the holder (see `Unit.addBuff`).
     */
    readonly clock: BuffClock = 'world';

    /**
     * Tempo source carried by this buff (tempo / focal / freeze). Default none. Subclasses set it;
     * `getActorTempo` multiplies it in and focal requests feed world pace. See `game/time/AGENTS.md`.
     */
    readonly timeModifier?: TimeModifier;

    /**
     * Render-only particles emitted from the holder (idle / moving states). Default none. Emitted on wall time by
     * `BuffParticleAuraSystem`, so they keep animating while paused. See `game/effects/buffParticleAura.ts`.
     */
    readonly particleAura?: BuffParticleAuraDef;

    /**
     * Senses granted while this buff is on the holder (def-pattern property; subclasses set it). Default none.
     * Merged by `getUnitSenses`, so the grant appears and disappears with the buff. See `game/visibility/senses.ts`.
     */
    readonly senseGrants?: readonly SenseGrant[];

    /**
     * Sidebar icon and tooltip. Default none: the buff stays off the HUD until a subclass returns a def.
     * Not serialized; the copy is fixed by the buff type (and, for tempo, by the modifier it already carries).
     */
    get hudDef(): BuffHudDef | undefined {
        return undefined;
    }

    /**
     * Every HUD indicator this buff shows, in order. Default: {@link hudDef} alone. Override to add companion
     * indicators read from the same buff (a counter beside a timer), so they appear and expire with it.
     */
    get hudDefs(): BuffHudDef[] {
        const def = this.hudDef;
        return def ? [def] : [];
    }

    /**
     * Seconds left and the full span, for HUD timers (icon text, draining rings). Default: a seconds
     * duration on the buff's own clock. Null when the buff has no seconds timer (rounds, permanent).
     */
    hudTimer(gameTime: number, ownerLocalTime?: number): { remaining: number; total: number } | null {
        if (this.duration.unit !== 'seconds') return null;
        const now = this.clock === 'owner' && ownerLocalTime !== undefined ? ownerLocalTime : gameTime;
        return { remaining: this.duration.value - (now - this.appliedAtTime), total: this.duration.value };
    }

    /**
     * Optional render-time visual emission for state the buff represents (e.g. a field). Called every render frame
     * on wall time, including while the simulation is halted, so the state stays readable at a pause plane.
     * Purely visual: must not change game state or use engine RNG. Default none.
     */
    renderEmit?(unit: Unit, ctx: BuffRenderEmitContext): void;

    /** Game time (seconds) when buff was applied (local time when `clock === 'owner'`). Set by Unit when adding. */
    appliedAtTime: number = 0;

    /** Round number when buff was applied. Set by Unit when adding. */
    appliedAtRound: number = 1;

    constructor(duration: BuffDuration) {
        this.duration = duration;
    }

    /**
     * Optional hook invoked once when {@link isExpired} is true, before the buff is removed
     * from the unit's buff list. Generic engine path — no buff-type branching in the tick loop.
     */
    onBeforeExpire?(_unit: Unit, _ctx: BuffExpireContext): void;

    /**
     * Optional hook invoked every game tick while the buff is on the unit, just before the
     * expiry check (e.g. gravity locus field pulses). Generic engine path — no buff-type
     * branching in the tick loop.
     */
    onGameTick?(_unit: Unit, _engine: EngineContext, _dt: number): void;

    /**
     * Check if this buff has expired at the given game state.
     * @param ownerLocalTime - the holder's local time; used instead of `gameTime` when `clock === 'owner'`.
     */
    isExpired(gameTime: number, roundNumber: number, ownerLocalTime?: number): boolean {
        if (this.duration.unit === 'seconds') {
            const now = this.clock === 'owner' && ownerLocalTime !== undefined ? ownerLocalTime : gameTime;
            return now - this.appliedAtTime >= this.duration.value;
        }
        return roundNumber - this.appliedAtRound >= this.duration.value;
    }

    /** Serialize to JSON. Subclasses should call super.toJSON() and add their fields. */
    toJSON(): BuffSerialized {
        return {
            _type: this._type,
            appliedAtTime: this.appliedAtTime,
            appliedAtRound: this.appliedAtRound,
            durationValue: this.duration.value,
            durationUnit: this.duration.unit,
        };
    }

    /** Create from JSON. Subclasses override and call super.fromJSON for base fields. */
    static fromJSON(_data: BuffSerialized): Buff {
        throw new Error('Subclasses must implement fromJSON');
    }
}
