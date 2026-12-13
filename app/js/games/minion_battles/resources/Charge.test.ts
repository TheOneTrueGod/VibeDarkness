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

        charge.onRoundStart({} as Unit, engineAtRound(3));
        expect(charge.current).toBe(CHARGE_MAX);
    });

    it('holds three, recovers three, and draws as orbs', () => {
        const charge = new Charge();
        expect(charge.max).toBe(3);
        expect(charge.perRoundGain).toBe(3);
        expect(charge.barStyle).toBe('pips');
    });

    it('recovers as much as its max, so a higher max recovers more', () => {
        const charge = new Charge();
        charge.max += 1;
        expect(charge.perRoundGain).toBe(4);
        charge.onRoundStart({} as Unit, engineAtRound(2));
        expect(charge.current).toBe(4);
    });
});
