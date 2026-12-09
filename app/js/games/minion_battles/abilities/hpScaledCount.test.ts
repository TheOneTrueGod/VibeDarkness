import { describe, expect, it } from 'vitest';
import { resolveHpScaledCount } from './hpScaledCount';

const at = (hpFraction: number) => ({ hp: 100 * hpFraction, maxHp: 100 });

describe('resolveHpScaledCount', () => {
    it('passes a plain number through', () => {
        expect(resolveHpScaledCount(5, at(0.1))).toBe(5);
    });

    it('picks the value for each equal band of lost health, reaching the last before death', () => {
        const ramp = { byLostHp: [2, 4, 6, 8] };
        expect(resolveHpScaledCount(ramp, at(1))).toBe(2);
        expect(resolveHpScaledCount(ramp, at(0.8))).toBe(2);
        expect(resolveHpScaledCount(ramp, at(0.7))).toBe(4);
        expect(resolveHpScaledCount(ramp, at(0.5))).toBe(6);
        expect(resolveHpScaledCount(ramp, at(0.2))).toBe(8);
        expect(resolveHpScaledCount(ramp, at(0))).toBe(8);
    });

    it('uses uneven bands when bandStarts is given, switching exactly on the boundary', () => {
        const ramp = { byLostHp: [4, 5, 6, 8], bandStarts: [0.1, 0.25, 0.45] };
        expect(resolveHpScaledCount(ramp, at(1))).toBe(4);
        expect(resolveHpScaledCount(ramp, at(0.91))).toBe(4);
        expect(resolveHpScaledCount(ramp, at(0.9))).toBe(5);
        expect(resolveHpScaledCount(ramp, at(0.75))).toBe(6);
        expect(resolveHpScaledCount(ramp, at(0.55))).toBe(8);
        expect(resolveHpScaledCount(ramp, at(0))).toBe(8);
    });

    it('treats a unit without max HP as unhurt', () => {
        expect(resolveHpScaledCount({ byLostHp: [2, 4] }, { hp: 0, maxHp: 0 })).toBe(2);
    });
});
