import { describe, expect, it } from 'vitest';
import { DEFAULT_CHARACTER_MAX_HUNGER } from './characterHunger';
import {
    PLAYER_BASE_HP,
    PLAYER_FOOD_HP,
    applyFightStartHunger,
    describeHungerPenalty,
    getHungerPenalty,
} from './hungerHealth';

const MAX = DEFAULT_CHARACTER_MAX_HUNGER;
const FED_HP = PLAYER_BASE_HP + PLAYER_FOOD_HP;

function makeUnit() {
    return { maxHp: FED_HP, hp: FED_HP, hungerPenalty: 0 };
}

describe('getHungerPenalty', () => {
    it('has no penalty with any food', () => {
        expect(getHungerPenalty(MAX, MAX)).toBe(0);
        expect(getHungerPenalty(1, MAX)).toBe(0);
    });

    it('takes off the food bonus with no food', () => {
        expect(getHungerPenalty(0, MAX)).toBe(PLAYER_FOOD_HP);
    });
});

describe('describeHungerPenalty', () => {
    it('describes the missing bonus for the in-battle panel', () => {
        expect(describeHungerPenalty(10)).toBe('No food: \u221210 max health');
        expect(describeHungerPenalty(0)).toBeNull();
    });
});

describe('applyFightStartHunger', () => {
    it('leaves a fed unit untouched', () => {
        const unit = makeUnit();
        applyFightStartHunger(unit, 1, MAX);
        expect(unit).toEqual({ maxHp: FED_HP, hp: FED_HP, hungerPenalty: 0 });
    });

    it('starts a unit with no food at base health', () => {
        const unit = makeUnit();
        applyFightStartHunger(unit, 0, MAX);
        expect(unit).toEqual({ maxHp: PLAYER_BASE_HP, hp: PLAYER_BASE_HP, hungerPenalty: PLAYER_FOOD_HP });
    });

    it('never drops below 1 max health', () => {
        const unit = { maxHp: 1, hp: 1, hungerPenalty: 0 };
        applyFightStartHunger(unit, 0, MAX);
        expect(unit.maxHp).toBe(1);
        expect(unit.hp).toBe(1);
    });
});
