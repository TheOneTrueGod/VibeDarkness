/**
 * Active Frame Time Lock presentation helpers (browser plan 0017; `docs/plans/active-frame-time-lock.md` Step 10).
 *
 * Pure and read-only: renderers and UI ask these questions through the generic `engine.activeFrameLockHooks`
 * (null with the rule off, so every helper answers "no lock"). Nothing here mutates the engine.
 */
import { ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG, type ActiveFrameLockHooks } from '../../abilities/activeFrameLockTypes';

/** Multiplies a unit's or projectile's colours while a lock freezes it: a cool grey. Members keep 0xffffff. */
export const LOCK_FROZEN_TINT = 0x9aa5b8;
/** Untinted colour (a lock member, or no lock). */
export const LOCK_MEMBER_TINT = 0xffffff;
/** Vignette colour (cool blue-grey) and its peak alpha at the screen edge. */
export const LOCK_VIGNETTE_COLOR = 0x0b1220;
export const LOCK_VIGNETTE_MAX_ALPHA = 0.55;
/** Seconds (wall clock) the vignette takes to fade in and out. */
export const LOCK_VIGNETTE_FADE_SECONDS = 0.25;
/** Timeline row opacity for a unit frozen by the lock. */
export const LOCK_FROZEN_ROW_OPACITY = 0.45;
/** Small label shown on the timeline while a lock is open. */
export const LOCK_TIMELINE_LABEL = 'Time lock';
/** Title of the release decision (the plaque reads this in place of "Your Turn"). */
export const LOCK_RELEASE_LABEL = 'Lock released';
export const LOCK_RELEASE_PROMPT = 'Lock released: pick a combo or a move';

/** The slice of the engine the helpers read. */
export interface LockPresentationEngine {
    readonly activeFrameLockHooks: ActiveFrameLockHooks | null;
}

/** The fields of a cast the release-decision helpers read. */
export interface LockReleaseCastFields {
    conditionalCancelPaused?: boolean;
    decisionPointConsumed?: boolean;
    conditionalCancelTagFilter?: readonly string[];
}

/** True while a lock is open. */
export function isLockOpen(engine: LockPresentationEngine | null | undefined): boolean {
    return engine?.activeFrameLockHooks?.isLockOpen() ?? false;
}

/** True when a lock is open and `actorId` is not one of the actors still moving in it. */
export function isFrozenByLock(engine: LockPresentationEngine | null | undefined, actorId: string): boolean {
    const hooks = engine?.activeFrameLockHooks;
    if (!hooks || !hooks.isLockOpen()) return false;
    return !hooks.isLockMember(actorId);
}

/** Tint for an actor: grey while the lock freezes it, white otherwise. */
export function lockTintFor(engine: LockPresentationEngine | null | undefined, actorId: string): number {
    return isFrozenByLock(engine, actorId) ? LOCK_FROZEN_TINT : LOCK_MEMBER_TINT;
}

/** Timeline row opacity for a unit: dimmed while the lock freezes it. */
export function lockRowOpacity(engine: LockPresentationEngine | null | undefined, unitId: string): number {
    return isFrozenByLock(engine, unitId) ? LOCK_FROZEN_ROW_OPACITY : 1;
}

/**
 * A cast parked at the lock's release pause: the lock controller sets `decisionPointConsumed` together with
 * `conditionalCancelPaused`, and nothing else does while the rule is on.
 */
export function isLockReleaseDecision(active: LockReleaseCastFields | null | undefined): boolean {
    return !!active && active.conditionalCancelPaused === true && active.decisionPointConsumed === true;
}

/** True when the release pause offers no follow-up (only a move point or Wait). */
export function isNoFollowUpFilter(filter: readonly string[] | undefined): boolean {
    return filter?.length === 1 && filter[0] === ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG;
}

/** Plaque label for a release decision, or null when the cast is not at one. */
export function lockReleasePauseLabel(
    active: LockReleaseCastFields | null | undefined,
): { text: string; title: string } | null {
    if (!isLockReleaseDecision(active)) return null;
    return {
        text: LOCK_RELEASE_LABEL,
        title: isNoFollowUpFilter(active?.conditionalCancelTagFilter)
            ? `${LOCK_RELEASE_PROMPT} (no combo is available: move or Wait)`
            : LOCK_RELEASE_PROMPT,
    };
}

/** Vignette alpha after `dt` seconds of fading toward open (1) or closed (0). Result 0..1 (a fraction of the peak). */
export function stepVignetteLevel(level: number, open: boolean, dt: number): number {
    const step = dt / LOCK_VIGNETTE_FADE_SECONDS;
    return open ? Math.min(1, level + step) : Math.max(0, level - step);
}
