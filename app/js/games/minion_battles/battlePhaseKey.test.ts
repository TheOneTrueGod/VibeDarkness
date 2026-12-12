import { describe, expect, it } from 'vitest';
import { battlePhaseKey } from './battlePhaseKey';

describe('battlePhaseKey', () => {
    it('changes on each restart even when the reset state has no checkpoint fields', () => {
        // The server strips synchash/gameTick on every restart, so only the counter differs.
        const afterFirstRestart = battlePhaseKey({ gamePhase: 'battle', battleRestartCount: 1 });
        const afterSecondRestart = battlePhaseKey({ gamePhase: 'battle', battleRestartCount: 2 });
        expect(afterSecondRestart).not.toBe(afterFirstRestart);
    });

    it('stays the same when a checkpoint arrives, so the battle does not reload', () => {
        const atPhaseChange = battlePhaseKey({ gamePhase: 'battle' });
        const afterInitialSave = battlePhaseKey({ gamePhase: 'battle', synchash: 'a', gameTick: 0 });
        const afterLaterFetch = battlePhaseKey({ gamePhase: 'battle', synchash: 'b', gameTick: 20 });
        expect(afterInitialSave).toBe(atPhaseChange);
        expect(afterLaterFetch).toBe(atPhaseChange);
    });

    it('handles a missing state', () => {
        expect(battlePhaseKey(null)).toBe(battlePhaseKey(undefined));
    });
});
