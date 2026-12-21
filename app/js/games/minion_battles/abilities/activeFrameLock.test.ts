import './AbilityRegistry';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbilityPhase, type AbilityTimingEntry } from './abilityTimings';
import type { ActiveFrameLockSpec } from './activeFrameLockTypes';
import {
    getActiveFrameLockTags,
    resolveActiveFrameLockSpec,
    resolveActiveFrameLockWindow,
    type ActiveFrameLockAbility,
} from './activeFrameLock';
import { RockSpikeAbility_0537 } from '../card_defs/05_earth_core/0537_RockSpike/0537Ability';
import { ROCK_SPIKE_AIM_END, ROCK_SPIKE_SLIDE_END_TIME } from '../card_defs/05_earth_core/earthCoreConstants';

/** The shipped tuning table is empty; tests swap in a lookup to check precedence. */
const tuning = vi.hoisted(() => ({
    override: vi.fn((_abilityId: string, _tags: readonly string[]): ActiveFrameLockSpec | false | undefined => undefined),
}));

vi.mock('../balance/activeFrameLockTuning', () => ({
    getActiveFrameLockOverride: tuning.override,
    getActiveFrameLockModifiers: () => [],
    ACTIVE_FRAME_LOCK_TUNING: [],
}));

afterEach(() => {
    tuning.override.mockReset();
    tuning.override.mockImplementation(() => undefined);
});

/** Windup 0.3 s → Active 0.2 s → Cooldown 0.5 s, as explicit intervals. */
function plainTimings(): AbilityTimingEntry[] {
    return [
        { id: 'windup', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup },
        { id: 'strike', start: 0.3, end: 0.5, abilityPhase: AbilityPhase.Active },
        { id: 'cooldown', start: 0.5, end: 1.0, abilityPhase: AbilityPhase.Cooldown },
    ];
}

function makeAbility(overrides: Partial<ActiveFrameLockAbility> = {}): ActiveFrameLockAbility {
    return { id: 'probe', abilityTimings: plainTimings(), ...overrides };
}

describe('resolveActiveFrameLockWindow', () => {
    it('opens at the strike and lets the caster act until it ends (windup → active → cooldown)', () => {
        expect(resolveActiveFrameLockWindow(makeAbility(), undefined, undefined)).toEqual({
            openAt: 0.3,
            casterUntil: 0.5,
            waitForChildren: true,
        });
    });

    it('reads legacy sequential rows the same way', () => {
        const ability = makeAbility({
            abilityTimings: [
                { duration: 0.3, abilityPhase: AbilityPhase.Windup },
                { duration: 0.2, abilityPhase: AbilityPhase.Active },
                { duration: 0.5, abilityPhase: AbilityPhase.Cooldown },
            ],
        });
        const window = resolveActiveFrameLockWindow(ability, undefined, undefined);
        expect(window?.openAt).toBeCloseTo(0.3, 9);
        expect(window?.casterUntil).toBeCloseTo(0.5, 9);
    });

    it('spans every strike interval, gaps included', () => {
        const ability = makeAbility({
            abilityTimings: [
                { id: 'windup', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
                { id: 'hit1', start: 0.2, end: 0.3, abilityPhase: AbilityPhase.Active },
                { id: 'gap', start: 0.3, end: 0.5, abilityPhase: AbilityPhase.Windup },
                { id: 'hit2', start: 0.5, end: 0.7, abilityPhase: AbilityPhase.Active },
                { id: 'cooldown', start: 0.7, end: 1.2, abilityPhase: AbilityPhase.Cooldown },
            ],
        });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)).toEqual({
            openAt: 0.2,
            casterUntil: 0.7,
            waitForChildren: true,
        });
    });

    it('is null for an ability with no Active interval', () => {
        const ability = makeAbility({
            abilityTimings: [
                { id: 'windup', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup },
                { id: 'cooldown', start: 0.3, end: 1.0, abilityPhase: AbilityPhase.Cooldown },
            ],
        });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)).toBeNull();
    });

    it('is null for an ability with no timings', () => {
        expect(resolveActiveFrameLockWindow(makeAbility({ abilityTimings: [] }), undefined, undefined)).toBeNull();
    });

    it('is null when the ability opts out with `activeFrameLock: false` or the `none` preset', () => {
        expect(resolveActiveFrameLockWindow(makeAbility({ activeFrameLock: false }), undefined, undefined)).toBeNull();
        expect(
            resolveActiveFrameLockWindow(makeAbility({ activeFrameLock: { preset: 'none' } }), undefined, undefined),
        ).toBeNull();
    });

    it('`strikeOnly` keeps the window but does not wait for children', () => {
        expect(
            resolveActiveFrameLockWindow(makeAbility({ activeFrameLock: { preset: 'strikeOnly' } }), undefined, undefined),
        ).toEqual({ openAt: 0.3, casterUntil: 0.5, waitForChildren: false });
    });

    it('opens after the last select, and ignores strikes that end before it', () => {
        const ability = makeAbility({
            abilityTimings: [
                { id: 'early', start: 0, end: 0.1, abilityPhase: AbilityPhase.Active },
                {
                    id: 'pick',
                    start: 0.1,
                    end: 0.2,
                    abilityPhase: AbilityPhase.Active,
                    targetDef: { kind: 'select', label: 'aim', hitbox: { type: 'circle', radius: 10 } } as never,
                },
                { id: 'strike', start: 0.15, end: 0.6, abilityPhase: AbilityPhase.Active },
                { id: 'cooldown', start: 0.6, end: 1.0, abilityPhase: AbilityPhase.Cooldown },
            ],
        });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)).toEqual({
            openAt: 0.2,
            casterUntil: 0.6,
            waitForChildren: true,
        });
    });

    it('is null when every strike ends before the last select', () => {
        // The pick is an Active interval: a non-Active interval after the last Active one falls in the
        // coop tail, whose split drops `targetDef` (see `applyCoopTailSplit`), so no real pick sits there.
        const ability = makeAbility({
            abilityTimings: [
                { id: 'strike', start: 0, end: 0.2, abilityPhase: AbilityPhase.Active },
                {
                    id: 'pick',
                    start: 0.2,
                    end: 0.3,
                    abilityPhase: AbilityPhase.Active,
                    targetDef: { kind: 'select', label: 'aim', hitbox: { type: 'circle', radius: 10 } } as never,
                },
                { id: 'cooldown', start: 0.3, end: 1.0, abilityPhase: AbilityPhase.Cooldown },
            ],
        });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)).toBeNull();
    });

    it('interval-id overrides replace the open point and the caster end', () => {
        const ability = makeAbility({
            abilityTimings: [
                { id: 'windup', start: 0, end: 0.3, abilityPhase: AbilityPhase.Windup },
                { id: 'strike', start: 0.3, end: 0.5, abilityPhase: AbilityPhase.Active },
                { id: 'followThrough', start: 0.5, end: 0.8, abilityPhase: AbilityPhase.Windup },
                { id: 'cooldown', start: 0.8, end: 1.2, abilityPhase: AbilityPhase.Cooldown },
            ],
            activeFrameLock: { openAtIntervalId: 'windup', casterUntilIntervalId: 'followThrough' },
        });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)).toEqual({
            openAt: 0,
            casterUntil: 0.8,
            waitForChildren: true,
        });
    });

    it('ignores an unknown override id', () => {
        const ability = makeAbility({
            activeFrameLock: { openAtIntervalId: 'nope', casterUntilIntervalId: 'alsoNope' },
        });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)).toEqual({
            openAt: 0.3,
            casterUntil: 0.5,
            waitForChildren: true,
        });
    });

    it('finds an override interval by its authored id even after the coop tail split renames it', () => {
        // The cooldown after the last Active interval is split in two (`cooldown_tailA` + a coop piece).
        const ability = makeAbility({ activeFrameLock: { casterUntilIntervalId: 'cooldown' } });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)?.casterUntil).toBe(1.0);
    });

    it('is null when the overrides close the window before it opens', () => {
        const ability = makeAbility({ activeFrameLock: { openAtIntervalId: 'cooldown', casterUntilIntervalId: 'strike' } });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)).toBeNull();
    });

    it('passes the caster to per-cast timings', () => {
        const ability = makeAbility({
            getAbilityTimings: (caster) => {
                const slow = (caster as { slow?: boolean } | undefined)?.slow === true;
                return slow
                    ? [
                          { id: 'windup', start: 0, end: 0.6, abilityPhase: AbilityPhase.Windup },
                          { id: 'strike', start: 0.6, end: 0.9, abilityPhase: AbilityPhase.Active },
                          { id: 'cooldown', start: 0.9, end: 1.4, abilityPhase: AbilityPhase.Cooldown },
                      ]
                    : plainTimings();
            },
        });
        expect(resolveActiveFrameLockWindow(ability, { slow: true }, undefined)).toEqual({
            openAt: 0.6,
            casterUntil: 0.9,
            waitForChildren: true,
        });
        expect(resolveActiveFrameLockWindow(ability, { slow: false }, undefined)?.openAt).toBe(0.3);
    });

    it('does not mutate the ability', () => {
        const ability = makeAbility({ activeFrameLock: { preset: 'strikeOnly' } });
        const before = JSON.stringify(ability);
        resolveActiveFrameLockWindow(ability, undefined, undefined);
        expect(JSON.stringify(ability)).toBe(before);
    });

    it('Rock Spike (0537): opens when the direction pick ends, caster acts until the punch ends, waits for the rock', () => {
        expect(resolveActiveFrameLockWindow(RockSpikeAbility_0537, undefined, undefined)).toEqual({
            openAt: ROCK_SPIKE_AIM_END,
            casterUntil: ROCK_SPIKE_SLIDE_END_TIME,
            waitForChildren: true,
        });
    });
});

describe('resolveActiveFrameLockSpec precedence', () => {
    it('defaults to the default preset', () => {
        expect(resolveActiveFrameLockSpec(makeAbility())).toEqual({ spec: {}, source: 'default' });
    });

    it('uses the ability field when no tuning row matches', () => {
        const spec: ActiveFrameLockSpec = { preset: 'strikeOnly' };
        expect(resolveActiveFrameLockSpec(makeAbility({ activeFrameLock: spec }))).toEqual({ spec, source: 'ability' });
    });

    it('a tuning row wins over the ability field, and is looked up by id and tags', () => {
        tuning.override.mockImplementation(() => false);
        const ability = makeAbility({ activeFrameLock: { preset: 'strikeOnly' }, tags: ['melee'] });
        expect(resolveActiveFrameLockSpec(ability)).toEqual({ spec: false, source: 'tuning' });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)).toBeNull();
        expect(tuning.override).toHaveBeenCalledWith('probe', ['melee']);
    });

    it('a tuning spec replaces the ability spec', () => {
        tuning.override.mockImplementation(() => ({ preset: 'strikeOnly' }));
        const ability = makeAbility({ activeFrameLock: false });
        expect(resolveActiveFrameLockWindow(ability, undefined, undefined)).toEqual({
            openAt: 0.3,
            casterUntil: 0.5,
            waitForChildren: false,
        });
    });

    it('getActiveFrameLockTags reads the ability tags (empty when unset)', () => {
        expect(getActiveFrameLockTags(makeAbility())).toEqual([]);
        expect(getActiveFrameLockTags(makeAbility({ tags: ['melee', 'Combo'] }))).toEqual(['melee', 'Combo']);
    });
});
