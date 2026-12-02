/**
 * Combo-dependent resource costs: `comboCostDiscount` (cheaper deeper in a chain) and `comboFollowUpCost`
 * (a toll paid by whatever combos out of an ability), as `getAbilityResourceCosts` resolves them.
 */
import { describe, expect, it } from 'vitest';
import {
    comboCostContextOfCast,
    comboCostDiscountFor,
    getAbilityResourceCosts,
    nextCastComboCostContext,
    refundAbilityCost,
    type AbilityStatic,
} from './Ability';
import { registerAbilityForTest } from './AbilityRegistry';
import type { Unit } from '../game/units/Unit';
import type { ActiveAbility } from '../game/types';

const TOLL_ID = 'test_combo_toll';
const DISCOUNTED_ID = 'test_combo_discounted';

const tollAbility = {
    id: TOLL_ID,
    resourceCost: null,
    comboFollowUpCost: { resourceId: 'wind', amount: 1 },
} as unknown as AbilityStatic;

const discounted = {
    id: DISCOUNTED_ID,
    resourceCost: { resourceId: 'wind', amount: 3 },
    comboCostDiscount: { ratio: 1 },
    abilityTimings: [{ id: 'cast', start: 0, end: 1 }],
} as unknown as AbilityStatic;

registerAbilityForTest(tollAbility);

function fakeUnit(fields: Partial<Unit> = {}): Unit {
    const wind = { current: 0, add(n: number) { this.current += n; } };
    return {
        abilityModifiers: {},
        activeAbilities: [],
        getResource: (id: string) => (id === 'wind' ? wind : undefined),
        ...fields,
    } as unknown as Unit;
}

describe('comboCostDiscountFor', () => {
    it('takes ratio off per earlier hit, rounded down', () => {
        const perHit = { ratio: 1 };
        expect([1, 2, 3, 4].map((c) => comboCostDiscountFor(perHit, c))).toEqual([0, 1, 2, 3]);
        const perTwo = { ratio: 0.5 };
        expect([1, 2, 3, 4, 5].map((c) => comboCostDiscountFor(perTwo, c))).toEqual([0, 0, 1, 1, 2]);
    });

    it('ignores the first startsAfterHits hits', () => {
        const afterTwo = { ratio: 1, startsAfterHits: 2 };
        expect([1, 2, 3, 4, 5].map((c) => comboCostDiscountFor(afterTwo, c))).toEqual([0, 0, 0, 1, 2]);
    });
});

describe('getAbilityResourceCosts with a combo place', () => {
    it('discounts by chain depth and never goes below 0', () => {
        const amounts = [1, 2, 3, 4, 5].map((comboCount) =>
            getAbilityResourceCosts(discounted, undefined, { comboCount })[0]!.amount);
        expect(amounts).toEqual([3, 2, 1, 0, 0]);
    });

    it("adds the previous link's combo toll, merged into the same resource", () => {
        const costs = getAbilityResourceCosts(discounted, undefined, { comboCount: 2, previousAbilityId: TOLL_ID });
        expect(costs).toEqual([{ resourceId: 'wind', amount: 3 }]);
    });

    it('charges the toll on a free follow-up as its own cost', () => {
        const free = { id: 'free', resourceCost: null } as unknown as AbilityStatic;
        expect(getAbilityResourceCosts(free, undefined, { comboCount: 2, previousAbilityId: TOLL_ID }))
            .toEqual([{ resourceId: 'wind', amount: 1 }]);
        expect(getAbilityResourceCosts(free, undefined, null)).toEqual([]);
    });

    it('charges the toll only on a follow-up the previous ability can combo into', () => {
        const classedToll = {
            id: 'test_classed_toll',
            resourceCost: null,
            comboFollowUpCost: { resourceId: 'wind', amount: 1 },
            combosInto: ['B', 'C'],
        } as unknown as AbilityStatic;
        const nothingFollows = {
            id: 'test_nothing_follows',
            resourceCost: null,
            comboFollowUpCost: { resourceId: 'wind', amount: 1 },
            combosInto: [],
        } as unknown as AbilityStatic;
        registerAbilityForTest(classedToll);
        registerAbilityForTest(nothingFollows);
        const sword = { id: 'sword', resourceCost: null } as unknown as AbilityStatic;
        const blade = { id: 'blade', resourceCost: null, comboClass: 'B' } as unknown as AbilityStatic;
        const fromSlash = { comboCount: 2, previousAbilityId: 'test_classed_toll' };
        // No combo class: not a legal follow-up, so the hand does not show the toll.
        expect(getAbilityResourceCosts(sword, undefined, fromSlash)).toEqual([]);
        expect(getAbilityResourceCosts(blade, undefined, fromSlash)).toEqual([{ resourceId: 'wind', amount: 1 }]);
        expect(getAbilityResourceCosts(blade, undefined, { comboCount: 2, previousAbilityId: 'test_nothing_follows' })).toEqual([]);
        // No combosInto: the window takes any ability, so the toll still applies.
        expect(getAbilityResourceCosts(sword, undefined, { comboCount: 2, previousAbilityId: TOLL_ID }))
            .toEqual([{ resourceId: 'wind', amount: 1 }]);
    });

    it('prices the next cast from a cast paused at its combo window', () => {
        const paused = { abilityId: TOLL_ID, comboCount: 1, conditionalCancelPaused: true } as ActiveAbility;
        const unit = fakeUnit({ activeAbilities: [paused] });
        expect(nextCastComboCostContext(unit)).toEqual({ comboCount: 2, previousAbilityId: TOLL_ID });
        expect(getAbilityResourceCosts(discounted, unit)).toEqual([{ resourceId: 'wind', amount: 3 }]);
        // A fresh cast (no pause) pays full price and no toll.
        expect(getAbilityResourceCosts(discounted, fakeUnit())).toEqual([{ resourceId: 'wind', amount: 3 }]);
        expect(getAbilityResourceCosts(discounted, fakeUnit(), null)).toEqual([{ resourceId: 'wind', amount: 3 }]);
    });

    it('prices the next cast from a chosen follow-up (pendingComboCount)', () => {
        const unit = fakeUnit({ pendingComboCount: 3, pendingComboChainIds: ['x', TOLL_ID] } as Partial<Unit>);
        expect(getAbilityResourceCosts(discounted, unit)).toEqual([{ resourceId: 'wind', amount: 2 }]);
    });

    it('refunds a cast at the price it was cast at', () => {
        const cast = { comboCount: 2, comboChainIds: [TOLL_ID] };
        expect(comboCostContextOfCast(cast)).toEqual({ comboCount: 2, previousAbilityId: TOLL_ID });
        const unit = fakeUnit();
        refundAbilityCost(unit, discounted, 0, cast);
        expect(unit.getResource('wind')!.current).toBe(3);
    });
});
