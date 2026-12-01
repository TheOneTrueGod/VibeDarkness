import { describe, it, expect } from 'vitest';
import { Unit } from './Unit';
import { applyHeal } from './unitHeal';

function makeUnit(overrides: Partial<ConstructorParameters<typeof Unit>[0]> = {}): Unit {
    return new Unit({
        id: 'u1',
        x: 0,
        y: 0,
        hp: 40,
        maxHp: 40,
        speed: 100,
        teamId: 'player',
        ownerId: 'ai',
        characterId: 'target_dummy',
        name: 'Dog',
        ...overrides,
    });
}

describe('applyHeal', () => {
    it('heals without adding injury', () => {
        const unit = makeUnit({ hp: 50, maxHp: 100, ownerId: 'p1' });
        expect(applyHeal(unit, 20)).toBe(20);
        expect(unit.hp).toBe(70);
        expect(unit.hpInjury).toBe(0);
    });

    it('stops at the effective max HP left by injury', () => {
        const unit = makeUnit({ hp: 50, maxHp: 100 });
        unit.hpInjury = 30;
        expect(applyHeal(unit, 50)).toBe(20);
        expect(unit.hp).toBe(70);
        expect(unit.hpInjury).toBe(30);
    });

    it('healing a unit at its effective max returns 0', () => {
        const unit = makeUnit({ hp: 100, maxHp: 100 });
        expect(applyHeal(unit, 20)).toBe(0);
        expect(unit.hp).toBe(100);
    });

    it('is a no-op on a dead unit', () => {
        const unit = makeUnit({ hp: 0, maxHp: 100 });
        const actual = applyHeal(unit, 20);
        expect(actual).toBe(0);
        expect(unit.hp).toBe(0);
        expect(unit.hpInjury).toBe(0);
    });

    it('is a no-op for non-positive heal amounts', () => {
        const unit = makeUnit({ hp: 50, maxHp: 100 });
        expect(applyHeal(unit, 0)).toBe(0);
        expect(applyHeal(unit, -5)).toBe(0);
        expect(unit.hp).toBe(50);
    });
});
