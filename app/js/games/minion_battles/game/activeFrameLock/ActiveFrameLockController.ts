/**
 * Active Frame Time Lock controller (browser plan 0017; `docs/plans/active-frame-time-lock.md` Step 8).
 * See `./AGENTS.md`.
 *
 * The only code that knows the mode. `GameEngine` creates it only while `battleRules.activeFrameLock` is on and
 * calls `update()` once per tick, right after the units phase and before the parallel order pause is scheduled.
 * Everything it does goes through generic engine pieces: a Time Stop with a growable exempt set, projectile
 * `sourceCastId`, the order-pause hold (`ActiveFrameLockHooks.isOrderPauseHeld`), `decisionPointConsumed`, and
 * the conditional-cancel pause.
 *
 * Lifecycle of one lock:
 * - **Open** (no lock open): eligible casts inside their window (`openAt <= elapsed < casterUntil`) open a Time Stop
 *   exempting their casters; casts whose window opens within `ACTIVE_FRAME_LOCK_SHARE_WINDOW_SECONDS` join.
 * - **Grow / shrink** (each tick): casters move until `casterUntil`; their casts' projectiles (children) move while
 *   active; units they strike move while settling (knockback, hover flight, lifted, hitstun).
 * - **Close**: when nothing waited for still moves, or the stop's cap ran out. The hold is cleared first, then every
 *   caster is released at one order pause (`lockRelease.ts`).
 */
import { getAbility } from '../../abilities/AbilityRegistry';
import { resolveActiveFrameLockWindow } from '../../abilities/activeFrameLock';
import {
    ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS,
    ACTIVE_FRAME_LOCK_SHARE_WINDOW_SECONDS,
    castKeyOf,
    type ActiveFrameLockHooks,
    type ActiveFrameLockWindow,
    type SerializedActiveFrameLock,
    type SerializedActiveFrameLockCaster,
    type SerializedActiveFrameLockState,
} from '../../abilities/activeFrameLockTypes';
import { HIT_STUN_BUFF_TYPE } from '../../buffs/hitPause';
import { LIFTED_BUFF_TYPE } from '../../buffs/liftedBuffType';
import type { AttackHitEvent, DamageTakenEvent, ProjectileHitEvent } from '../EventBus';
import type { GameEngine } from '../GameEngine';
import { getCastElapsed } from '../time/actorClock';
import type { ActiveAbility } from '../types';
import { peekPetState } from '../units/components/petComponent';
import type { Unit } from '../units/Unit';
import { findCastByKey, releaseLockCasters } from './lockRelease';

/** `tickPerformanceTracker` segment for the controller's per-tick update (nested under `engine`). */
export const PERF_ENGINE_ACTIVE_FRAME_LOCK = 'activeFrameLock' as const;

/** Float tolerance on the share window. */
const SHARE_EPS = 1e-9;

/** One candidate cast found while looking for a lock to open. */
interface LockCandidate {
    unit: Unit;
    castKey: string;
    window: ActiveFrameLockWindow;
    elapsed: number;
}

function compareByOwnerThenId(a: Unit, b: Unit): number {
    return a.ownerId !== b.ownerId ? a.ownerId.localeCompare(b.ownerId) : a.id.localeCompare(b.id);
}

/** True while a struck unit is still being moved by the hit: knockback, hover flight, lifted, or hitstun. */
export function isSettlingFromHit(unit: Unit): boolean {
    return unit.isInKnockback()
        || unit.isInHoverFlight()
        || unit.hasBuff(LIFTED_BUFF_TYPE)
        || unit.hasBuff(HIT_STUN_BUFF_TYPE);
}

/**
 * Units a player gives orders to: alive, player-owned and not a pet. (Pets, summons and AI allies are
 * `ownerId: 'ai'`; the pet check guards a pet handed a player owner.)
 */
export function isActiveFrameLockCasterUnit(unit: Unit): boolean {
    return unit.isAlive() && unit.isPlayerControlled() && peekPetState(unit)?.ownerUnitId === undefined;
}

export class ActiveFrameLockController implements ActiveFrameLockHooks {
    private open: SerializedActiveFrameLock | null = null;
    /** Casts that already had their lock (or never lock, or skipped past their window). Pruned as casts end. */
    private lockedCastKeys: string[] = [];
    private lockedCastKeySet = new Set<string>();

    constructor(private readonly engine: GameEngine) {}

    // ------------------------------------------------------------------
    // Hooks (`engine.activeFrameLockHooks`)
    // ------------------------------------------------------------------

    isLockOpen(): boolean {
        return this.open !== null;
    }

    isLockMember(actorId: string): boolean {
        if (!this.open) return false;
        return this.engine.state.timeManager.getTimeStop(this.open.timeStopId)?.exemptActorIds.includes(actorId) ?? false;
    }

    /** Casters of the open lock, and player units it struck: their pauses wait for the release. */
    isOrderPauseHeld(unitId: string): boolean {
        const open = this.open;
        if (!open) return false;
        if (open.casters.some((c) => c.unitId === unitId)) return true;
        return open.struckUnitIds.includes(unitId) && (this.engine.getUnit(unitId)?.isPlayerControlled() ?? false);
    }

    /** The open lock's Time Stop id, or null. */
    get openTimeStopId(): string | null {
        return this.open?.timeStopId ?? null;
    }

    /** Unit ids of the open lock's casters (empty when none is open). */
    get openCasterIds(): string[] {
        return this.open ? this.open.casters.map((c) => c.unitId) : [];
    }

    // ------------------------------------------------------------------
    // EventBus (struck units)
    // ------------------------------------------------------------------

    /** Subscribe to the hit events. Idempotent (the bus keeps a set); call again after the bus is cleared. */
    subscribe(): void {
        const bus = this.engine.eventBus;
        bus.on('damage_taken', this.onDamageTaken);
        bus.on('attack_hit', this.onAttackHit);
        bus.on('projectile_hit', this.onProjectileHit);
    }

    dispose(): void {
        const bus = this.engine.eventBus;
        bus.off('damage_taken', this.onDamageTaken);
        bus.off('attack_hit', this.onAttackHit);
        bus.off('projectile_hit', this.onProjectileHit);
    }

    private readonly onDamageTaken = (e: DamageTakenEvent): void => {
        if (e.sourceUnitId) this.recordHitBy(e.sourceUnitId, e.unitId);
    };

    private readonly onAttackHit = (e: AttackHitEvent): void => {
        this.recordHitBy(e.sourceUnitId, e.targetUnitId);
    };

    private readonly onProjectileHit = (e: ProjectileHitEvent): void => {
        const open = this.open;
        if (!open) return;
        const proj = this.engine.projectiles.find((p) => p.id === e.projectileId);
        const castId = proj?.sourceCastId;
        if (castId === undefined || !open.casters.some((c) => c.castKey === castId)) return;
        this.recordStruck(e.targetUnitId);
    };

    private recordHitBy(sourceUnitId: string, targetUnitId: string): void {
        const open = this.open;
        if (!open || !open.casters.some((c) => c.unitId === sourceUnitId)) return;
        this.recordStruck(targetUnitId);
    }

    private recordStruck(unitId: string): void {
        const open = this.open;
        if (!open) return;
        if (open.casters.some((c) => c.unitId === unitId)) return;
        if (open.struckUnitIds.includes(unitId)) return;
        open.struckUnitIds.push(unitId);
    }

    // ------------------------------------------------------------------
    // Tick
    // ------------------------------------------------------------------

    /** Once per tick, after the units phase. Opens, grows/shrinks or closes the lock; prunes ended casts. */
    update(): void {
        if (this.open) this.updateOpenLock();
        else this.tryOpenLock();
        this.pruneLockedCastKeys();
    }

    private lockCastKey(key: string): void {
        if (this.lockedCastKeySet.has(key)) return;
        this.lockedCastKeySet.add(key);
        this.lockedCastKeys.push(key);
    }

    /**
     * Candidate casts for a new lock, in unit order. Casts that never lock, or that ran past their whole window
     * without locking, are marked locked here so they are not resolved again.
     */
    private collectCandidates(): LockCandidate[] {
        const { engine } = this;
        const out: LockCandidate[] = [];
        for (const unit of engine.units) {
            if (!unit.active || !isActiveFrameLockCasterUnit(unit) || unit.localFrozen) continue;
            for (const active of unit.activeAbilities) {
                const castKey = castKeyOf(unit.id, active);
                if (this.lockedCastKeySet.has(castKey)) continue;
                // A cast waiting on a decision already pauses on its own.
                if (active.conditionalCancelPaused || active.awaitingPickLabel !== undefined) continue;
                const ability = getAbility(active.abilityId);
                if (!ability) continue;
                const window = resolveActiveFrameLockWindow(ability, unit, engine);
                if (!window) {
                    this.lockCastKey(castKey);
                    continue;
                }
                const elapsed = getCastElapsed(unit, active, engine);
                if (elapsed >= window.casterUntil) {
                    this.lockCastKey(castKey);
                    continue;
                }
                out.push({ unit, castKey, window, elapsed });
            }
        }
        return out;
    }

    private tryOpenLock(): void {
        const candidates = this.collectCandidates();
        if (candidates.length === 0) return;

        const chosen = new Map<string, LockCandidate>();
        const openers: LockCandidate[] = [];
        for (const c of candidates) {
            if (chosen.has(c.unit.id) || c.window.openAt > c.elapsed) continue;
            chosen.set(c.unit.id, c);
            openers.push(c);
        }
        if (openers.length === 0) return;
        openers.sort((a, b) => compareByOwnerThenId(a.unit, b.unit));

        for (const c of candidates) {
            if (chosen.has(c.unit.id)) continue;
            const lead = c.window.openAt - c.elapsed;
            if (lead > 0 && lead <= ACTIVE_FRAME_LOCK_SHARE_WINDOW_SECONDS + SHARE_EPS) chosen.set(c.unit.id, c);
        }
        const members = [...chosen.values()].sort((a, b) => compareByOwnerThenId(a.unit, b.unit));
        const casterIds = members.map((m) => m.unit.id);

        const stop = this.engine.startTimeStop({
            sourceActorId: openers[0]!.unit.id,
            durationTickSeconds: ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS,
            exemptActorIds: casterIds,
            frozenHitPolicy: 'immediate',
        });
        const casters: SerializedActiveFrameLockCaster[] = members.map((m) => ({
            unitId: m.unit.id,
            castKey: m.castKey,
            openAt: m.window.openAt,
            casterUntil: m.window.casterUntil,
            waitForChildren: m.window.waitForChildren,
            done: false,
        }));
        for (const c of casters) this.lockCastKey(c.castKey);
        this.open = { timeStopId: stop.id, casters, struckUnitIds: [] };
        this.engine.eventBus.emit('active_frame_lock_started', {
            timeStopId: stop.id,
            casterIds,
            gameTick: this.engine.gameTick,
        });
        // Projectiles the casts fired before the lock opened keep flying from this tick's projectile phase.
        this.syncMembership(this.open);
    }

    private updateOpenLock(): void {
        const open = this.open!;
        if (!this.engine.state.timeManager.getTimeStop(open.timeStopId)) {
            this.closeLock('cap');
            return;
        }
        for (const caster of open.casters) {
            if (!caster.done && this.isCasterDone(caster)) caster.done = true;
        }
        const { waitedChildActive, struckSettling } = this.syncMembership(open);
        if (open.casters.every((c) => c.done) && !waitedChildActive && !struckSettling) {
            this.closeLock('settled');
        }
    }

    private isCasterDone(caster: SerializedActiveFrameLockCaster): boolean {
        const unit = this.engine.getUnit(caster.unitId);
        if (!unit || !unit.isAlive()) return true;
        const active: ActiveAbility | undefined = findCastByKey(unit, caster.castKey);
        if (!active) return true;
        return getCastElapsed(unit, active, this.engine) >= caster.casterUntil;
    }

    /**
     * Make the stop's exempt set match who should move now: casters not done, their casts' active projectiles, and
     * struck units still settling. Removes first, then adds in a fixed order (deterministic events).
     */
    private syncMembership(open: SerializedActiveFrameLock): { waitedChildActive: boolean; struckSettling: boolean } {
        const { engine } = this;
        const stop = engine.state.timeManager.getTimeStop(open.timeStopId);
        if (!stop) return { waitedChildActive: false, struckSettling: false };

        const desired: string[] = [];
        for (const c of open.casters) if (!c.done) desired.push(c.unitId);

        const waitsByCastKey = new Map<string, boolean>();
        for (const c of open.casters) waitsByCastKey.set(c.castKey, c.waitForChildren);
        let waitedChildActive = false;
        for (const p of engine.projectiles) {
            if (!p.active || p.sourceCastId === undefined) continue;
            const waits = waitsByCastKey.get(p.sourceCastId);
            if (waits === undefined) continue;
            desired.push(p.id);
            if (waits) waitedChildActive = true;
        }

        let struckSettling = false;
        for (const unitId of open.struckUnitIds) {
            const unit = engine.getUnit(unitId);
            if (!unit || !unit.isAlive() || !isSettlingFromHit(unit)) continue;
            desired.push(unitId);
            struckSettling = true;
        }

        const desiredSet = new Set(desired);
        for (const id of [...stop.exemptActorIds]) {
            if (!desiredSet.has(id)) engine.removeTimeStopExempt(stop.id, id);
        }
        for (const id of desired) engine.addTimeStopExempt(stop.id, id);
        return { waitedChildActive, struckSettling };
    }

    /**
     * Close the open lock: clear the hold first (so the casters' pause requests are kept), end the stop, emit
     * `active_frame_lock_ended`, then release every caster at one order pause.
     */
    private closeLock(reason: 'settled' | 'cap'): void {
        const open = this.open!;
        this.open = null;
        if (this.engine.state.timeManager.getTimeStop(open.timeStopId)) this.engine.endTimeStop(open.timeStopId);
        this.engine.eventBus.emit('active_frame_lock_ended', {
            timeStopId: open.timeStopId,
            casterIds: open.casters.map((c) => c.unitId),
            reason,
            gameTick: this.engine.gameTick,
        });
        releaseLockCasters(this.engine, open.casters, open.struckUnitIds);
    }

    /** Drop locked keys whose cast has ended (keys of the open lock's casts stay while their casts run). */
    private pruneLockedCastKeys(): void {
        if (this.lockedCastKeys.length === 0) return;
        const live = new Set<string>();
        for (const unit of this.engine.units) {
            if (!unit.isPlayerControlled()) continue;
            for (const active of unit.activeAbilities) live.add(castKeyOf(unit.id, active));
        }
        if (this.lockedCastKeys.every((k) => live.has(k))) return;
        this.lockedCastKeys = this.lockedCastKeys.filter((k) => live.has(k));
        this.lockedCastKeySet = new Set(this.lockedCastKeys);
    }

    // ------------------------------------------------------------------
    // Serialization
    // ------------------------------------------------------------------

    /** Null when no lock is open and no cast is marked locked (then the checkpoint omits the field). */
    toJSON(): SerializedActiveFrameLockState | null {
        if (!this.open && this.lockedCastKeys.length === 0) return null;
        return {
            open: this.open
                ? {
                      timeStopId: this.open.timeStopId,
                      casters: this.open.casters.map((c) => ({ ...c })),
                      struckUnitIds: [...this.open.struckUnitIds],
                  }
                : null,
            lockedCastKeys: [...this.lockedCastKeys],
        };
    }

    restoreFromJSON(data: SerializedActiveFrameLockState | null | undefined): void {
        const open = data?.open ?? null;
        this.open = open
            ? {
                  timeStopId: open.timeStopId,
                  casters: open.casters.map((c) => ({ ...c })),
                  struckUnitIds: [...open.struckUnitIds],
              }
            : null;
        this.lockedCastKeys = [...(data?.lockedCastKeys ?? [])];
        this.lockedCastKeySet = new Set(this.lockedCastKeys);
    }
}
