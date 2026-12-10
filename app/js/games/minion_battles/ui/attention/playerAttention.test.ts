import { describe, expect, it } from 'vitest';
import { attentionLevel, attentionStage, heldAttentionStage, msUntilNextStage, quietMs } from './playerAttention';

const base = { armedAt: 1000, lastActivityAt: null, pageAway: false, thresholdsMs: [0, 4000, 10_000] };

describe('attentionStage', () => {
    it('starts on the first stage and climbs as the player stays quiet', () => {
        expect(attentionStage({ ...base, now: 1000 })).toBe(0);
        expect(attentionStage({ ...base, now: 4999 })).toBe(0);
        expect(attentionStage({ ...base, now: 5000 })).toBe(1);
        expect(attentionStage({ ...base, now: 11_000 })).toBe(2);
    });

    it('is -1 before a first threshold above zero', () => {
        expect(attentionStage({ ...base, thresholdsMs: [4000], now: 2000 })).toBe(-1);
    });

    it('restarts the quiet time on activity after arming, and ignores activity from before it', () => {
        expect(attentionStage({ ...base, now: 6000, lastActivityAt: 3000 })).toBe(0);
        expect(attentionStage({ ...base, now: 6000, lastActivityAt: 500 })).toBe(1);
        expect(quietMs({ now: 6000, armedAt: 1000, lastActivityAt: 3000 })).toBe(3000);
    });

    it('jumps to the last stage at once when the page is hidden or unfocused', () => {
        expect(attentionStage({ ...base, now: 1001, pageAway: true })).toBe(2);
    });
});

describe('msUntilNextStage', () => {
    it('counts down to the next threshold, and is null on the last stage or when away', () => {
        expect(msUntilNextStage({ ...base, now: 2000 })).toBe(3000);
        expect(msUntilNextStage({ ...base, now: 6000 })).toBe(5000);
        expect(msUntilNextStage({ ...base, now: 11_000 })).toBeNull();
        expect(msUntilNextStage({ ...base, now: 2000, pageAway: true })).toBeNull();
    });
});

describe('heldAttentionStage', () => {
    it('keeps a shown stage up for minPromptMs after activity resumes', () => {
        expect(heldAttentionStage(0, 2, 10_000, 10_500, 1200)).toBe(2);
        expect(heldAttentionStage(0, 2, 10_000, 11_200, 1200)).toBe(0);
    });

    it('never delays a stage from rising', () => {
        expect(heldAttentionStage(1, 0, null, 0, 1200)).toBe(1);
        expect(heldAttentionStage(2, 1, 10_000, 10_001, 1200)).toBe(2);
    });
});

describe('attentionLevel', () => {
    it('maps one idle threshold to attentive / idle / away', () => {
        const one = { armedAt: 1000, lastActivityAt: null, pageAway: false, idleMs: 4000 };
        expect(attentionLevel({ ...one, now: 4999 })).toBe('attentive');
        expect(attentionLevel({ ...one, now: 5000 })).toBe('idle');
        expect(attentionLevel({ ...one, now: 1001, pageAway: true })).toBe('away');
    });
});
