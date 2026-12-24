import { describe, it, expect } from 'vitest';
import {
    BASE_PACE_MAX,
    BASE_PACE_MIN,
    DEFAULT_BATTLE_RULES,
    isDefaultBattleRules,
    parseBattleRules,
    serializeBattleRules,
} from './battleRules';
import { castKeyOf } from '../abilities/activeFrameLockTypes';
import { getActiveFrameLockModifiers, getActiveFrameLockOverride } from '../balance/activeFrameLockTuning';

describe('battleRules', () => {
    it('falls back to defaults for missing or mistyped input', () => {
        expect(parseBattleRules(undefined)).toBe(DEFAULT_BATTLE_RULES);
        expect(parseBattleRules('x')).toBe(DEFAULT_BATTLE_RULES);
        expect(parseBattleRules({ activeFrameLock: 'yes' })).toBe(DEFAULT_BATTLE_RULES);
        expect(parseBattleRules({ realTime: 1, basePace: '0.5' })).toBe(DEFAULT_BATTLE_RULES);
        expect(parseBattleRules({ basePace: Number.NaN })).toBe(DEFAULT_BATTLE_RULES);
    });
    it('parses valid values', () => {
        expect(parseBattleRules({ activeFrameLock: true })).toEqual({
            activeFrameLock: true,
            realTime: false,
            basePace: 1,
        });
        expect(parseBattleRules({ realTime: true, basePace: 0.5 })).toEqual({
            activeFrameLock: false,
            realTime: true,
            basePace: 0.5,
        });
    });
    it('clamps basePace to its range', () => {
        expect(parseBattleRules({ basePace: 0 }).basePace).toBe(BASE_PACE_MIN);
        expect(parseBattleRules({ basePace: 4 }).basePace).toBe(BASE_PACE_MAX);
    });
    it('forces the lock off in real time', () => {
        expect(parseBattleRules({ activeFrameLock: true, realTime: true }).activeFrameLock).toBe(false);
    });
    it('detects defaults', () => {
        expect(isDefaultBattleRules(DEFAULT_BATTLE_RULES)).toBe(true);
        expect(isDefaultBattleRules(parseBattleRules({ activeFrameLock: true }))).toBe(false);
        expect(isDefaultBattleRules(parseBattleRules({ realTime: true }))).toBe(false);
        expect(isDefaultBattleRules(parseBattleRules({ basePace: 0.5 }))).toBe(false);
        expect(Object.isFrozen(DEFAULT_BATTLE_RULES)).toBe(true);
    });
    it('serializes only the non-default fields', () => {
        expect(serializeBattleRules(DEFAULT_BATTLE_RULES)).toEqual({});
        expect(serializeBattleRules(parseBattleRules({ activeFrameLock: true }))).toEqual({ activeFrameLock: true });
        expect(serializeBattleRules(parseBattleRules({ realTime: true, basePace: 0.5 }))).toEqual({
            realTime: true,
            basePace: 0.5,
        });
    });
});

describe('castKeyOf', () => {
    it('prefers castTick over startTime', () => {
        expect(castKeyOf('u1', { abilityId: 'a', castTick: 7, startTime: 1.5 })).toBe('u1|a|7');
        expect(castKeyOf('u1', { abilityId: 'a', startTime: 1.5 })).toBe('u1|a|1.5');
    });
});

describe('activeFrameLockTuning', () => {
    it('returns nothing on an empty table', () => {
        expect(getActiveFrameLockOverride('0537', ['x'])).toBeUndefined();
        expect(getActiveFrameLockModifiers('0537', ['x'])).toEqual([]);
    });
});
