import { describe, expect, it } from 'vitest';
import { defineAbility } from './defineAbility';
import { AbilityPhase } from './abilityTimings';
import { AbilityState, type AbilityStateEntry, type AbilityStatic } from './Ability';
import { registerAbilityForTest } from './AbilityRegistry';
import { getAbilityTooltipLines } from './abilityTooltipLines';
import { keywordGlossaryEntries } from './keywords/keywordRegistry';
import { Unit } from '../game/units/Unit';
import { getUnitEffectiveSpeed } from '../game/units/unitAbilityQueries';
import {
    DEFAULT_WINDUP_MOVEMENT,
    getWindupMovementMultiplier,
    isSwiftAbility,
    SWIFT_KEYWORD_TOOLTIP_LINE,
    WINDUP_MOVEMENT_MULTIPLIERS,
    type WindupMovementPreset,
} from './windupMovement';

const SPEED = 100;

function makeAbility(id: string, extra: Partial<Parameters<typeof defineAbility>[0]> = {}): AbilityStatic {
    const ability = defineAbility({
        id,
        name: id,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 1,
        targets: [],
        abilityTimings: [
            { id: 'windup', start: 0, end: 1, abilityPhase: AbilityPhase.Windup },
            { id: 'cooldown', start: 1, end: 2, abilityPhase: AbilityPhase.Cooldown },
        ],
        getTooltipText: () => ['Test ability'],
        getRange: () => ({ minRange: 0, maxRange: 100 }),
        ...extra,
    });
    registerAbilityForTest(ability);
    return ability;
}

function castingUnit(abilityId: string): Unit {
    const unit = new Unit({
        id: 'caster',
        x: 0,
        y: 0,
        hp: 100,
        maxHp: 100,
        speed: SPEED,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'player',
        name: 'Caster',
        abilities: [abilityId],
    });
    unit.activeAbilities = [{ abilityId, startTime: 0, targets: [] } as never];
    return unit;
}

describe('windup movement presets', () => {
    it.each(Object.entries(WINDUP_MOVEMENT_MULTIPLIERS) as [WindupMovementPreset, number][])(
        '%s gives %s inside the window and full speed outside it',
        (preset, multiplier) => {
            const ability = { prefireTime: 1, windupMovement: preset };
            expect(getWindupMovementMultiplier(ability, 0)).toBe(multiplier);
            expect(getWindupMovementMultiplier(ability, 0.99)).toBe(multiplier);
            expect(getWindupMovementMultiplier(ability, 1)).toBe(1);
            expect(getWindupMovementMultiplier(ability, 5)).toBe(1);
        },
    );

    it('defaults to medium', () => {
        expect(DEFAULT_WINDUP_MOVEMENT).toBe('medium');
        expect(getWindupMovementMultiplier({ prefireTime: 1 }, 0.5)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.medium);
    });

    it('windupMovementFrom starts the lock later, and movementSpans add another window', () => {
        const afterSlide = {
            prefireTime: 0.5,
            windupMovement: 'stopped' as const,
            windupMovementFrom: 0.3,
            windupMovementUntil: 0.8,
        };
        expect(getWindupMovementMultiplier(afterSlide, 0.1)).toBe(1);
        expect(getWindupMovementMultiplier(afterSlide, 0.3)).toBe(0);
        expect(getWindupMovementMultiplier(afterSlide, 0.8)).toBe(1);

        const heavyThenStopped = {
            prefireTime: 0.5,
            windupMovement: 'heavy' as const,
            movementSpans: [{ preset: 'stopped' as const, from: 0.5, until: 0.9 }],
        };
        expect(getWindupMovementMultiplier(heavyThenStopped, 0.2)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.heavy);
        expect(getWindupMovementMultiplier(heavyThenStopped, 0.5)).toBe(0);
        expect(getWindupMovementMultiplier(heavyThenStopped, 0.9)).toBe(1);
        expect(isSwiftAbility(heavyThenStopped)).toBe(false);
    });

    it('a caster hook can lengthen the stopped window past the static spans', () => {
        const ability = makeAbility('wm_test_spans', {
            prefireTime: 0.5,
            windupMovement: 'heavy',
            movementSpans: [{ preset: 'stopped', from: 0.5, until: 0.8 }],
            getMovementSpans: () => [{ preset: 'stopped', from: 0.5, until: 1.4 }],
        });
        const unit = castingUnit(ability.id);
        expect(getUnitEffectiveSpeed(unit, 1)).toBe(0);
        expect(getUnitEffectiveSpeed(unit, 1.4)).toBe(SPEED);
    });

    it('getWindupMovementUntil lengthens the primary window for that caster', () => {
        const ability = makeAbility('wm_test_until', {
            prefireTime: 1,
            windupMovement: 'heavy',
            windupMovementUntil: 1,
            getWindupMovementUntil: () => 2,
        });
        const unit = castingUnit(ability.id);
        expect(getUnitEffectiveSpeed(unit, 1.5)).toBe(SPEED * WINDUP_MOVEMENT_MULTIPLIERS.heavy);
        expect(getUnitEffectiveSpeed(unit, 2)).toBe(SPEED);
    });

    it('windupMovementUntil overrides prefireTime as the window end', () => {
        const ability = { prefireTime: 1, windupMovement: 'stopped' as const, windupMovementUntil: 2 };
        expect(getWindupMovementMultiplier(ability, 1.5)).toBe(0);
        expect(getWindupMovementMultiplier(ability, 2)).toBe(1);
        const shorter = { prefireTime: 1, windupMovement: 'stopped' as const, windupMovementUntil: 0.5 };
        expect(getWindupMovementMultiplier(shorter, 0.75)).toBe(1);
    });

    it('defineAbility maps the deprecated movementLock onto stopped + windupMovementUntil', () => {
        const ability = makeAbility('wm_test_lock', { movementLock: { until: 1.5 } });
        expect(ability.windupMovement).toBe('stopped');
        expect(ability.windupMovementUntil).toBe(1.5);
        expect(getUnitEffectiveSpeed(castingUnit(ability.id), 1.2)).toBe(0);
        expect(getUnitEffectiveSpeed(castingUnit(ability.id), 1.6)).toBe(SPEED);
    });
});

describe('getUnitEffectiveSpeed with windup presets', () => {
    it('an ability with no preset runs at half speed mid-windup', () => {
        const ability = makeAbility('wm_test_default');
        expect(getUnitEffectiveSpeed(castingUnit(ability.id), 0.5)).toBe(SPEED * 0.5);
        expect(getUnitEffectiveSpeed(castingUnit(ability.id), 1.2)).toBe(SPEED);
    });

    it('swift keeps full speed', () => {
        const ability = makeAbility('wm_test_swift', { windupMovement: 'swift' });
        expect(getUnitEffectiveSpeed(castingUnit(ability.id), 0.5)).toBe(SPEED);
    });

    it('the lower of the preset and a custom MOVEMENT_PENALTY state wins', () => {
        const custom = (amount: number) => (): AbilityStateEntry[] => [
            { state: AbilityState.MOVEMENT_PENALTY, data: { amount } },
        ];
        const lowerCustom = makeAbility('wm_test_custom_low', { windupMovement: 'medium', getAbilityStates: custom(0.1) });
        expect(getUnitEffectiveSpeed(castingUnit(lowerCustom.id), 0.5)).toBeCloseTo(SPEED * 0.1);
        const lowerPreset = makeAbility('wm_test_custom_high', { windupMovement: 'heavy', getAbilityStates: custom(0.9) });
        expect(getUnitEffectiveSpeed(castingUnit(lowerPreset.id), 0.5)).toBeCloseTo(SPEED * 0.25);
    });
});

describe('Swift keyword', () => {
    it('shows only for swift abilities with a window', () => {
        const swift = makeAbility('wm_test_tip_swift', { windupMovement: 'swift' });
        const medium = makeAbility('wm_test_tip_medium');
        const noWindow = makeAbility('wm_test_tip_nowindow', { windupMovement: 'swift', prefireTime: 0 });
        expect(isSwiftAbility(swift)).toBe(true);
        expect(getAbilityTooltipLines(swift)).toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
        expect(getAbilityTooltipLines(medium)).not.toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
        expect(getAbilityTooltipLines(noWindow)).not.toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
    });

    it('has glossary cards for Swift and Darkness N', () => {
        expect(keywordGlossaryEntries(['Swift']).map((e) => e.title)).toEqual(['Swift']);
        expect(keywordGlossaryEntries(['Darkness 1']).map((e) => e.title)).toEqual(['Darkness']);
    });
});
