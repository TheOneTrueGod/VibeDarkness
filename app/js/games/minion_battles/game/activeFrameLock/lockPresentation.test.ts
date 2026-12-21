import { describe, expect, it } from 'vitest';
import { ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG, type ActiveFrameLockHooks } from '../../abilities/activeFrameLockTypes';
import {
    LOCK_FROZEN_ROW_OPACITY,
    LOCK_FROZEN_TINT,
    LOCK_MEMBER_TINT,
    isFrozenByLock,
    isLockOpen,
    isLockMoveOnlyRelease,
    isLockReleaseDecision,
    isNoFollowUpFilter,
    lockRowOpacity,
    lockTintFor,
    stepVignetteLevel,
} from './lockPresentation';

function engineWith(open: boolean, members: string[]) {
    const hooks: ActiveFrameLockHooks = {
        isLockOpen: () => open,
        isLockMember: (id) => members.includes(id),
        isOrderPauseHeld: () => false,
    };
    return { activeFrameLockHooks: hooks };
}

describe('lockPresentation', () => {
    it('frozen only while a lock is open and the actor is not a member', () => {
        expect(isFrozenByLock(engineWith(true, ['a']), 'b')).toBe(true);
        expect(isFrozenByLock(engineWith(true, ['a']), 'a')).toBe(false);
        expect(isFrozenByLock(engineWith(false, []), 'b')).toBe(false);
    });

    it('answers "no lock" with no hooks or no engine', () => {
        expect(isFrozenByLock({ activeFrameLockHooks: null }, 'a')).toBe(false);
        expect(isFrozenByLock(null, 'a')).toBe(false);
        expect(isLockOpen(undefined)).toBe(false);
        expect(isLockOpen(engineWith(true, []))).toBe(true);
    });

    it('tints and dims frozen actors only', () => {
        const engine = engineWith(true, ['a']);
        expect(lockTintFor(engine, 'b')).toBe(LOCK_FROZEN_TINT);
        expect(lockTintFor(engine, 'a')).toBe(LOCK_MEMBER_TINT);
        expect(lockRowOpacity(engine, 'b')).toBe(LOCK_FROZEN_ROW_OPACITY);
        expect(lockRowOpacity(engine, 'a')).toBe(1);
    });

    it('recognises a release decision', () => {
        expect(isLockReleaseDecision({ conditionalCancelPaused: true, decisionPointConsumed: true })).toBe(true);
        expect(isLockReleaseDecision({ conditionalCancelPaused: true })).toBe(false);
        expect(isLockReleaseDecision({ decisionPointConsumed: true })).toBe(false);
        expect(isLockReleaseDecision(undefined)).toBe(false);
    });

    it('recognises a move-only release (no follow-up offered)', () => {
        expect(isLockMoveOnlyRelease({
            conditionalCancelPaused: true,
            decisionPointConsumed: true,
            conditionalCancelTagFilter: [ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG],
        })).toBe(true);
        expect(isLockMoveOnlyRelease({
            conditionalCancelPaused: true,
            decisionPointConsumed: true,
            conditionalCancelTagFilter: ['Combo'],
        })).toBe(false);
        expect(isLockMoveOnlyRelease({
            conditionalCancelPaused: true,
            conditionalCancelTagFilter: [ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG],
        })).toBe(false);
        expect(isNoFollowUpFilter([ACTIVE_FRAME_LOCK_NO_FOLLOW_UP_TAG])).toBe(true);
        expect(isNoFollowUpFilter(['Combo'])).toBe(false);
        expect(isNoFollowUpFilter(undefined)).toBe(false);
    });

    it('eases the vignette level within 0..1', () => {
        expect(stepVignetteLevel(0, true, 0.1)).toBeGreaterThan(0);
        expect(stepVignetteLevel(0.9, true, 10)).toBe(1);
        expect(stepVignetteLevel(0.1, false, 10)).toBe(0);
        expect(stepVignetteLevel(1, false, 0.05)).toBeLessThan(1);
    });
});
