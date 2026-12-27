import { describe, expect, it } from 'vitest';
import { createUnitFromSpawnConfig } from '../../units';
import { ENEMY_COURT_CRYSTAL, ENEMY_COURT_MAGICIAN } from '../../../constants/enemyConstants';
import { EventBus } from '../../EventBus';
import { peekHpStepState } from '../../units/components/hpStepComponent';
import { resolveStepShield } from '../../units/unitRenderOptions';
import { advanceStepShieldForming, STEP_SHIELD_GROW_SEC, stepShieldGrowth } from './stepShieldVisual';

const TRIGGER = 'mirrorSwap';

function makeUnit(def: typeof ENEMY_COURT_MAGICIAN) {
    return createUnitFromSpawnConfig({ ...def, ownerId: 'ai' } as never, new EventBus());
}

describe('step shield', () => {
    it('is up from the start and gone once no step is left', () => {
        const mage = makeUnit(ENEMY_COURT_MAGICIAN);
        expect(resolveStepShield(mage)).toMatchObject({ steps: 0, castPending: false });
        const state = peekHpStepState(mage)!;
        state.reached[TRIGGER] = 8;
        expect(resolveStepShield(mage)?.steps).toBe(8);
        // The last step's own cast is still owed, then nothing is.
        state.reached[TRIGGER] = 9;
        state.pending = [TRIGGER];
        expect(resolveStepShield(mage)).toMatchObject({ castPending: true });
        state.pending = [];
        expect(resolveStepShield(mage)).toBeNull();
    });

    it('is not drawn for a unit without the option', () => {
        expect(resolveStepShield(makeUnit(ENEMY_COURT_CRYSTAL))).toBeNull();
    });

    it('forms again after a step, once its cast has gone off', () => {
        const first = advanceStepShieldForming(undefined, { steps: 0, castPending: false }, 10);
        expect(first.startSec).toBe(10);
        expect(advanceStepShieldForming(first, { steps: 0, castPending: false }, 11)).toBe(first);
        expect(advanceStepShieldForming(first, { steps: 1, castPending: true }, 12)).toBe(first);
        expect(advanceStepShieldForming(first, { steps: 1, castPending: false }, 13)).toEqual({ steps: 1, startSec: 13 });
    });

    it('grows from nothing to full over its forming time', () => {
        expect(stepShieldGrowth(0)).toBe(0);
        expect(stepShieldGrowth(STEP_SHIELD_GROW_SEC / 2)).toBeGreaterThan(0.4);
        expect(stepShieldGrowth(STEP_SHIELD_GROW_SEC)).toBe(1);
        expect(stepShieldGrowth(60)).toBe(1);
    });
});
