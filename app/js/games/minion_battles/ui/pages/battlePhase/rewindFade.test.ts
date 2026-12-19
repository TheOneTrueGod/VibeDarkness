import { describe, expect, it } from 'vitest';
import { REWIND_OVERLAY_FADE_MS, REWIND_OVERLAY_QUICK_FADE_MS, rewindFadeMsForReason } from './rewindFade';

describe('rewindFadeMsForReason', () => {
    it('uses the quickest fade for swap rewinds', () => {
        expect(rewindFadeMsForReason('swap')).toBe(REWIND_OVERLAY_QUICK_FADE_MS);
        expect(REWIND_OVERLAY_QUICK_FADE_MS).toBeLessThan(rewindFadeMsForReason('rollback'));
        expect(REWIND_OVERLAY_QUICK_FADE_MS).toBeLessThan(rewindFadeMsForReason('turn_committed'));
    });

    it('keeps rollback and turn_committed fades well under a second', () => {
        expect(rewindFadeMsForReason('rollback')).toBe(REWIND_OVERLAY_FADE_MS);
        expect(rewindFadeMsForReason('turn_committed')).toBe(REWIND_OVERLAY_FADE_MS);
        expect(REWIND_OVERLAY_FADE_MS).toBeLessThan(500);
    });
});
