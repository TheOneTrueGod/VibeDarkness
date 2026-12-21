import { describe, it, expect } from 'vitest';
import { DEFAULT_BATTLE_RULES, isDefaultBattleRules, parseBattleRules } from './battleRules';
import { castKeyOf } from '../abilities/activeFrameLockTypes';
import { getActiveFrameLockModifiers, getActiveFrameLockOverride } from '../balance/activeFrameLockTuning';

describe('battleRules', () => {
    it('falls back to defaults for missing or mistyped input', () => {
        expect(parseBattleRules(undefined)).toBe(DEFAULT_BATTLE_RULES);
        expect(parseBattleRules('x')).toBe(DEFAULT_BATTLE_RULES);
        expect(parseBattleRules({ activeFrameLock: 'yes' })).toEqual({ activeFrameLock: false });
    });
    it('parses valid values', () => {
        expect(parseBattleRules({ activeFrameLock: true })).toEqual({ activeFrameLock: true });
    });
    it('detects defaults', () => {
        expect(isDefaultBattleRules(DEFAULT_BATTLE_RULES)).toBe(true);
        expect(isDefaultBattleRules({ activeFrameLock: true })).toBe(false);
        expect(Object.isFrozen(DEFAULT_BATTLE_RULES)).toBe(true);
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
