import { describe, expect, it } from 'vitest';
import { battlePhaseKey } from './battlePhaseKey';

describe('battlePhaseKey', () => {
    it('changes on each restart even when the reset state has no checkpoint fields', () => {
        // The server strips synchash/gameTick on every restart, so only the counter differs.
        const afterFirstRestart = battlePhaseKey({ gamePhase: 'battle', battleRestartCount: 1 });
        const afterSecondRestart = battlePhaseKey({ gamePhase: 'battle', battleRestartCount: 2 });
        expect(afterSecondRestart).not.toBe(afterFirstRestart);
    });

    it('changes when a new checkpoint arrives', () => {
        expect(battlePhaseKey({ synchash: 'a' })).not.toBe(battlePhaseKey({ synchash: 'b' }));
        expect(battlePhaseKey({ gameTick: 10 })).not.toBe(battlePhaseKey({ gameTick: 20 }));
    });

    it('stays the same for the same restart and checkpoint', () => {
        const state = { battleRestartCount: 3, synchash: 'abc', gameTick: 40 };
        expect(battlePhaseKey({ ...state })).toBe(battlePhaseKey({ ...state }));
    });

    it('handles a missing state', () => {
        expect(battlePhaseKey(null)).toBe(battlePhaseKey(undefined));
    });
});
