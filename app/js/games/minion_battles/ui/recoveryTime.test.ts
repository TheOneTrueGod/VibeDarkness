import { describe, expect, it } from 'vitest';
import { formatRecoveryCountdown, formatRecoverySeconds } from './recoveryTime';

describe('recovery time text', () => {
    it('counts down in seconds, then in tenths below 2 seconds', () => {
        expect(formatRecoveryCountdown(7.4)).toBe('7');
        expect(formatRecoveryCountdown(2)).toBe('2');
        expect(formatRecoveryCountdown(1.44)).toBe('1.4');
        expect(formatRecoveryCountdown(0)).toBe('0.0');
    });

    it('writes the time per use without a trailing zero', () => {
        expect(formatRecoverySeconds(2.5)).toBe('2.5s');
        expect(formatRecoverySeconds(10)).toBe('10s');
        expect(formatRecoverySeconds(10 / 3)).toBe('3.3s');
    });
});
