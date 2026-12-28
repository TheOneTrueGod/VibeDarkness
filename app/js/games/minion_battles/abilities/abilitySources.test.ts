import { describe, expect, it } from 'vitest';
import './AbilityRegistry';
import { getAbility, registerAbilityForTest } from './AbilityRegistry';
import type { UnitAbilityRuntimeState } from '../game/units/unitTypes';
import { abilityBarSectionOf, abilitySourceOf, type AbilitySource } from './abilitySources';

const WEAPON: AbilitySource = { abilityId: 'test_weapon', slot: 'weapon', itemId: 'item_weapon' };
const UTILITY: AbilitySource = { abilityId: 'test_nested_parent', slot: 'utility', itemId: 'item_utility' };

registerAbilityForTest({
    ...getAbility('0112')!,
    id: UTILITY.abilityId,
    keywords: { nestedCard: { fallbackAbilityId: 'test_fallback' } },
});

function runtime(replacedAbilityId: string | null): UnitAbilityRuntimeState {
    return { currentUses: 1, maxUses: 1, recoveryChargesByType: {}, active: true, replacedAbilityId };
}

const unit = {
    abilitySources: [WEAPON, UTILITY],
    abilityRuntime: {
        test_swapped: runtime(WEAPON.abilityId),
        test_swapped_over_fallback: runtime('test_fallback'),
    },
};

describe('abilitySourceOf', () => {
    it('finds a direct source', () => {
        expect(abilitySourceOf(unit, WEAPON.abilityId)).toEqual(WEAPON);
        expect(abilityBarSectionOf(unit, WEAPON.abilityId)).toBe('weapon');
    });

    it('counts a swapped-in ability as the one it replaced', () => {
        expect(abilitySourceOf(unit, 'test_swapped')).toEqual(WEAPON);
        expect(abilityBarSectionOf(unit, 'test_swapped')).toBe('weapon');
    });

    it("counts a nested card's fallback as the parent", () => {
        expect(abilitySourceOf(unit, 'test_fallback')).toEqual(UTILITY);
        expect(abilityBarSectionOf(unit, 'test_fallback')).toBe('utility');
        expect(abilitySourceOf(unit, 'test_swapped_over_fallback')).toEqual(UTILITY);
    });

    it('treats an ability with no source as a power', () => {
        expect(abilitySourceOf(unit, 'test_unknown')).toBeNull();
        expect(abilityBarSectionOf(unit, 'test_unknown')).toBe('power');
    });
});
