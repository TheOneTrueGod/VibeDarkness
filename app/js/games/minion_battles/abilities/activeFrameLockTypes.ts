/**
 * Types and constants for the Active Frame Time Lock mode (browser plan 0017).
 * Pure data: no engine imports, so abilities, balance rows and the controller can share them.
 */

export type ActiveFrameLockPresetId = 'default' | 'strikeOnly' | 'none';

/** Per-ability override (`AbilityStatic.activeFrameLock` or a tuning row). */
export interface ActiveFrameLockSpec {
    /** Defaults to `'default'`. */
    preset?: ActiveFrameLockPresetId;
    /** Interval id whose start opens the lock (overrides the derived open point). */
    openAtIntervalId?: string;
    /** Interval id whose end ends the caster's own movement (overrides the derived point). */
    casterUntilIntervalId?: string;
}

/** Cast seconds (caster local time). A null window means this cast never locks. */
export interface ActiveFrameLockWindow {
    openAt: number;
    casterUntil: number;
    waitForChildren: boolean;
}

export const ACTIVE_FRAME_LOCK_PRESETS: Readonly<Record<ActiveFrameLockPresetId, { lock: boolean; waitForChildren: boolean }>> = Object.freeze({
    default: { lock: true, waitForChildren: true },
    strikeOnly: { lock: true, waitForChildren: false },
    none: { lock: false, waitForChildren: false },
});

/** Casts whose windup ends within this many seconds of the lock opening join it. */
export const ACTIVE_FRAME_LOCK_SHARE_WINDOW_SECONDS = 0.1;
/** Safety cap (tick seconds) on how long one lock may stay open. */
export const ACTIVE_FRAME_LOCK_MAX_TICK_SECONDS = 4;
/** Tag filter used at a release pause with no Combo: no ability carries it, so only Wait (with a move) is valid. */
export const ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG = '__activeFrameLockMoveOnly';

/** Stable id of one cast: `${unitId}|${abilityId}|${castTick ?? startTime}`. */
export function castKeyOf(unitId: string, active: { abilityId: string; castTick?: number; startTime: number }): string {
    return `${unitId}|${active.abilityId}|${active.castTick ?? active.startTime}`;
}

/** What the engine asks the controller (installed as `engine.activeFrameLockHooks`). */
export interface ActiveFrameLockHooks {
    isLockOpen(): boolean;
    /** True for actors that move during the open lock (casters still acting, children, struck units). */
    isLockMember(actorId: string): boolean;
    /** True while `unitId` is a caster of the open lock (or a player unit it struck): its order pauses are held until release. */
    isOrderPauseHeld(unitId: string): boolean;
}

/** One caster of an open lock. `done`: its own movement ended (dead, cast gone, or past `casterUntil`). */
export interface SerializedActiveFrameLockCaster {
    unitId: string;
    castKey: string;
    openAt: number;
    casterUntil: number;
    waitForChildren: boolean;
    done: boolean;
}

export interface SerializedActiveFrameLock {
    timeStopId: string;
    casters: SerializedActiveFrameLockCaster[];
    /** Units hit during the lock by a caster or a caster's projectile, in hit order. */
    struckUnitIds: string[];
}

export type ActiveFrameLockEndReason = 'settled' | 'cap';

export interface SerializedActiveFrameLockState {
    open: SerializedActiveFrameLock | null;
    lockedCastKeys: string[];
}
