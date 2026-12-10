import { afterEach, describe, expect, it } from 'vitest';
import { isTurnPromptEnabled, setTurnPromptEnabled, subscribeTurnPromptEnabled } from './featureFlags';

describe('turn prompt option', () => {
    afterEach(() => setTurnPromptEnabled(true));

    it('is on by default', () => {
        expect(isTurnPromptEnabled()).toBe(true);
    });

    it('can be switched off, and tells subscribers', () => {
        let calls = 0;
        const unsubscribe = subscribeTurnPromptEnabled(() => calls++);
        setTurnPromptEnabled(false);
        expect(isTurnPromptEnabled()).toBe(false);
        expect(calls).toBeGreaterThan(0);
        unsubscribe();
    });
});
