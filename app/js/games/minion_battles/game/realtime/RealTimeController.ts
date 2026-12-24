/**
 * Real time mode in the simulation: applies the players' stamped inputs, and never lets the battle stop for orders.
 *
 * This is the only simulation code that knows the mode. `GameEngine` creates it while `battleRules.realTime` is on
 * and calls `beginTick` at the start of the orders phase. Everything it does follows from engine state and the
 * inputs, so engines that start equal and get the same inputs stay equal.
 */
import type { ConditionalCancelDef } from '../../abilities/abilityTimings';
import { castKeyOf } from '../../abilities/activeFrameLockTypes';
import { buildPlayerMovePathThroughWaypoints, buildPlayerPixelMove } from '../../terrain/playerMovePath';
import { findCastByKey } from '../activeFrameLock/lockRelease';
import type { AdminCommandPayload } from '../admin/adminCommandTypes';
import { FingerprintEvent } from '../Fingerprint';
import type { GameEngine } from '../GameEngine';
import { getCastElapsed } from '../time/actorClock';
import type { ActiveAbility } from '../types';
import type { Unit } from '../units/Unit';
import { setUnitSteer } from '../units/unitSteering';
import { isInCutscene } from '../units/unitTag';
import { applyRealtimeCast, type RealtimeCast, type RealtimeComboOffer } from './applyRealtimeCast';
import {
    REALTIME_CAST_BUFFER_TICKS,
    REALTIME_COMBO_WINDOW_SECONDS,
    REALTIME_STATE_HASH_INTERVAL_TICKS,
} from './realtimeConstants';
import type { RealtimeInput, SerializedRealTimeState, StampedRealtimeInput } from './realtimeTypes';

type BufferedCast = SerializedRealTimeState['bufferedCasts'][number];
type ComboWindow = SerializedRealTimeState['comboWindows'][number];

export class RealTimeController {
    /** Inputs for later ticks, in the order given. Not saved: the network layer owns what has not run yet. */
    private queued: StampedRealtimeInput[] = [];
    /** The latest ability click of each unit, waiting for its unit to be free. */
    private readonly bufferedCasts = new Map<string, BufferedCast>();
    /** The latest Combo point each unit reached. Open while that cast runs and has not passed `closesAtElapsed`. */
    private readonly comboWindows = new Map<string, ComboWindow>();

    constructor(private readonly engine: GameEngine) {}

    /** Take inputs for ticks that have not run yet. Give each input once, in the same order on every engine. */
    queueInputs(inputs: readonly StampedRealtimeInput[]): void {
        const { gameTick } = this.engine;
        for (const stamped of inputs) {
            if (stamped.tick > gameTick) {
                this.queued.push(stamped);
                continue;
            }
            console.warn(
                `[RealTimeController] refused a ${stamped.input.kind} input for past tick ${stamped.tick} (now ${gameTick})`,
            );
        }
    }

    /** Start of a tick's orders phase: apply the inputs due now, then try the waiting casts. */
    beginTick(): void {
        const { gameTick } = this.engine;
        if (this.queued.length > 0) {
            const due = this.queued.filter((stamped) => stamped.tick === gameTick);
            this.queued = this.queued.filter((stamped) => stamped.tick > gameTick);
            for (const stamped of due) this.applyInput(stamped);
        }
        this.stopUnitsInCutscenes();
        this.closeComboWindows();
        this.fireBufferedCasts();
        if (gameTick % REALTIME_STATE_HASH_INTERVAL_TICKS === 0) this.mixUnitStates();
    }

    /**
     * A cast reached a decision that would pause the battle in turns (`GameEngine.offerHeldDecision`). The cast runs
     * on, and for a short while a matching ability may still replace it.
     */
    offerHeldDecision(unit: Unit, active: ActiveAbility, def: ConditionalCancelDef): void {
        if (!unit.isPlayerControlled()) return;
        this.comboWindows.set(unit.id, {
            unitId: unit.id,
            castKey: castKeyOf(unit.id, active),
            ...(def.abilityTagFilter ? { tagFilter: [...def.abilityTagFilter] } : {}),
            closesAtElapsed: getCastElapsed(unit, active, this.engine) + REALTIME_COMBO_WINDOW_SECONDS,
        });
    }

    /** Null when nothing is waiting or open, so the save has no key for it. */
    toJSON(): SerializedRealTimeState | null {
        if (this.bufferedCasts.size === 0 && this.comboWindows.size === 0) return null;
        return {
            bufferedCasts: sortedByUnit(this.bufferedCasts).map((buffered) => structuredClone(buffered)),
            comboWindows: sortedByUnit(this.comboWindows).map((comboWindow) => structuredClone(comboWindow)),
        };
    }

    restoreFromJSON(data: SerializedRealTimeState | null | undefined): void {
        this.queued = [];
        this.bufferedCasts.clear();
        this.comboWindows.clear();
        for (const buffered of data?.bufferedCasts ?? []) {
            this.bufferedCasts.set(buffered.unitId, structuredClone(buffered));
        }
        for (const comboWindow of data?.comboWindows ?? []) {
            this.comboWindows.set(comboWindow.unitId, structuredClone(comboWindow));
        }
    }

    // -----------------------------------------------------------------------
    // Inputs

    private applyInput({ playerId, input }: StampedRealtimeInput): void {
        const { engine } = this;
        // Mixed before any check, so an input that only some engines accept shows up as a difference.
        engine.mixOrderFingerprint('unitId' in input ? input.unitId : '', `realtime:${input.kind}`);
        if (input.kind === 'admin') {
            this.applyAdminCommand(input.payload);
            return;
        }
        // The dead and exiled keep `steer`. A key released meanwhile must still reach them, or they would walk off
        // on their own once they are back.
        const unit = engine.getUnit(input.unitId) ?? engine.getExiledUnit(input.unitId) ?? engine.getCorpse(input.unitId);
        if (!unit || unit.ownerId !== playerId) return;
        switch (input.kind) {
            case 'steer':
                setUnitSteer(unit, input.dir);
                return;
            case 'moveTo':
                this.applyMoveTo(input);
                return;
            case 'cast':
                this.bufferCast(input);
                return;
            case 'cancelCast':
                this.bufferedCasts.delete(unit.id);
                return;
        }
    }

    /** The caller has already checked that this admin may do it. */
    private applyAdminCommand(payload: AdminCommandPayload): void {
        const { engine } = this;
        const ownersBefore = new Map(engine.units.map((unit) => [unit.id, unit.ownerId]));
        engine.applyAdminCommandPayload(payload);
        // A unit that changed hands no longer follows its old player's keys and clicks.
        for (const unit of engine.units) {
            const before = ownersBefore.get(unit.id);
            if (before === undefined || before === unit.ownerId) continue;
            setUnitSteer(unit, null);
            this.bufferedCasts.delete(unit.id);
        }
    }

    /** Walk to a point, or after a unit. The path is built here, inside the tick, so it is the same everywhere. */
    private applyMoveTo({ unitId, at, targetUnitId }: Extract<RealtimeInput, { kind: 'moveTo' }>): void {
        const { engine } = this;
        const unit = engine.getUnit(unitId);
        const terrain = engine.terrainManager;
        if (!unit?.isAlive() || unit.steer || isInCutscene(unit) || !terrain) return;

        const target = targetUnitId !== undefined && targetUnitId !== unitId ? engine.getUnit(targetUnitId) : undefined;
        if (target?.isAlive()) {
            const from = terrain.grid.worldToGrid(unit.x, unit.y);
            const path = buildPlayerMovePathThroughWaypoints(terrain, from.col, from.row, [
                terrain.grid.worldToGrid(target.x, target.y),
            ]);
            if (!path) return;
            unit.movementPaused = false;
            unit.setMovement(path, target.id, engine.gameTick);
            return;
        }

        const move = buildPlayerPixelMove(terrain, unit.x, unit.y, {
            x: Math.max(0, Math.min(at.x, engine.getWorldWidth())),
            y: Math.max(0, Math.min(at.y, engine.getWorldHeight())),
        });
        if (!move || move.path.length === 0) return;
        unit.movementPaused = false;
        unit.setMovement(move.path, undefined, engine.gameTick, move.targetPixel);
    }

    /** A script moves units in a cutscene, so held keys let go. */
    private stopUnitsInCutscenes(): void {
        for (const unit of this.engine.units) {
            if (unit.steer && isInCutscene(unit)) setUnitSteer(unit, null);
        }
    }

    // -----------------------------------------------------------------------
    // Casts

    private bufferCast(cast: RealtimeCast): void {
        this.bufferedCasts.set(cast.unitId, {
            unitId: cast.unitId,
            expiresAtTick: this.engine.gameTick + REALTIME_CAST_BUFFER_TICKS,
            cast: structuredClone(cast),
        });
    }

    private fireBufferedCasts(): void {
        const { engine } = this;
        for (const { unitId, expiresAtTick, cast } of sortedByUnit(this.bufferedCasts)) {
            const unit = engine.getUnit(unitId);
            const waiting = unit?.isAlive()
                && engine.gameTick < expiresAtTick
                && applyRealtimeCast(engine, unit, cast, this.getComboOffer(unit)) === 'wait';
            if (!waiting) this.bufferedCasts.delete(unitId);
        }
    }

    /** The unit's cast that may be replaced right now, or null when it has no open Combo window. */
    private getComboOffer(unit: Unit): RealtimeComboOffer | null {
        const comboWindow = this.comboWindows.get(unit.id);
        const cast = comboWindow ? findCastByKey(unit, comboWindow.castKey) : undefined;
        if (!comboWindow || !cast || getCastElapsed(unit, cast, this.engine) > comboWindow.closesAtElapsed) return null;
        return comboWindow.tagFilter ? { cast, tagFilter: comboWindow.tagFilter } : { cast };
    }

    private closeComboWindows(): void {
        for (const unitId of [...this.comboWindows.keys()]) {
            const unit = this.engine.getUnit(unitId);
            if (!unit || !this.getComboOffer(unit)) this.comboWindows.delete(unitId);
        }
    }

    // -----------------------------------------------------------------------
    // Desync check

    /** Most drift shows first in where units stand and how hurt they are, long before a hashed event differs. */
    private mixUnitStates(): void {
        const { engine } = this;
        for (const unit of engine.units) {
            engine.mixRuntimeFingerprint(
                FingerprintEvent.TICK_END,
                engine.hashString32(unit.id),
                Math.round(unit.x),
                Math.round(unit.y),
                Math.round(unit.hp),
            );
        }
    }
}

/** Unit id order, so a restored controller goes through its units like the one that was saved. */
function sortedByUnit<T extends { unitId: string }>(byUnit: ReadonlyMap<string, T>): T[] {
    return [...byUnit.values()].sort((a, b) => (a.unitId < b.unitId ? -1 : a.unitId > b.unitId ? 1 : 0));
}
