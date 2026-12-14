import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../game/EngineContext';
import type { Unit } from '../game/units/Unit';
import { Charge, CHARGE_MAX, CHARGE_MISSION_START, CHARGE_PER_ROUND } from './Charge';

function engineAtRound(roundNumber: number): EngineContext {
    return { roundNumber } as EngineContext;
}

describe('Charge', () => {
    it('does not recover on round 1, then recovers and clamps', () => {
        const charge = new Charge();
        charge.add(CHARGE_MISSION_START);
        charge.onRoundStart({} as Unit, engineAtRound(1));
        expect(charge.current).toBe(CHARGE_MISSION_START);

        charge.onRoundStart({} as Unit, engineAtRound(2));
        expect(charge.current).toBe(Math.min(CHARGE_MAX, CHARGE_MISSION_START + CHARGE_PER_ROUND));

        for (let round = 3; round < 10; round++) charge.onRoundStart({} as Unit, engineAtRound(round));
        expect(charge.current).toBe(CHARGE_MAX);
    });

    it('holds four, starts with three, recovers one, and draws as orbs', () => {
        const charge = new Charge();
        expect(charge.max).toBe(4);
        expect(CHARGE_MISSION_START).toBe(3);
        expect(charge.perRoundGain).toBe(1);
        expect(charge.barStyle).toBe('pips');
    });

    it('a higher max does not raise recovery', () => {
        const charge = new Charge();
        charge.max += 1;
        expect(charge.perRoundGain).toBe(CHARGE_PER_ROUND);
        charge.onRoundStart({} as Unit, engineAtRound(2));
        expect(charge.current).toBe(CHARGE_PER_ROUND);
    });
});
