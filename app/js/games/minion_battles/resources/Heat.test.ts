import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../game/EngineContext';
import type { Unit } from '../game/units/Unit';
import { refundAbilityCost, spendAbilityCost, type AbilityStatic } from '../abilities/Ability';
import { Charge, CHARGE_MAX } from './Charge';
import { Heat, HEAT_DISSIPATION_PER_ROUND } from './Heat';
import { linkReservedSlots, type Resource } from './Resource';
import { ResourceId } from './resourceIds';
import { AbilityPhase } from '../abilities/abilityTimings';

function linked(chargeCurrent: number, heatCurrent = 0): { charge: Charge; heat: Heat } {
    const charge = new Charge();
    const heat = new Heat();
    linkReservedSlots([heat, charge]);
    charge.current = chargeCurrent;
    heat.current = heatCurrent;
    return { charge, heat };
}

/** Just enough of a unit for the cost helpers. */
function unitWith(resources: Resource[]): Unit {
    return { getResource: (id: string) => resources.find((r) => r.id === id), abilityModifiers: {} } as unknown as Unit;
}

const CHARGE_AND_HEAT = {
    id: 'test_charge_and_heat',
    abilityTimings: [{ id: 'cast', start: 0, end: 1, abilityPhase: AbilityPhase.Active }],
    resourceCost: null,
    // Heat listed first: payment order must not depend on listing order.
    resourceCosts: [
        { resourceId: ResourceId.Heat, amount: 1 },
        { resourceId: ResourceId.Charge, amount: 1 },
    ],
} as unknown as AbilityStatic;

describe('Heat', () => {
    it('is inverted: paying raises it, recovering lowers it to no less than 0', () => {
        const { heat } = linked(0);
        expect(heat.spend(2)).toBe(true);
        expect(heat.current).toBe(2);
        heat.add(1);
        expect(heat.current).toBe(1);
        heat.add(5);
        expect(heat.current).toBe(0);
    });

    it('each point takes a Charge slot: Charge capacity falls and Charge above it is lost', () => {
        const { charge, heat } = linked(CHARGE_MAX);
        expect(charge.capacity).toBe(CHARGE_MAX);
        heat.spend(1);
        expect(charge.capacity).toBe(CHARGE_MAX - 1);
        expect(charge.current).toBe(CHARGE_MAX - 1);
        charge.add(5);
        expect(charge.current).toBe(CHARGE_MAX - 1);
        expect(charge.reservedSlots).toMatchObject({ id: ResourceId.Heat, count: 1, pipShape: 'flame' });
    });

    it('can only be paid while it has room under Charge max', () => {
        const { heat, charge } = linked(0, CHARGE_MAX - 1);
        expect(heat.canAfford(1)).toBe(true);
        expect(heat.canAfford(2)).toBe(false);
        charge.max += 1;
        expect(heat.canAfford(2)).toBe(true);
    });

    it('cannot be paid without a Charge to take slots from', () => {
        const heat = new Heat();
        expect(heat.canAfford(1)).toBe(false);
    });

    it('dissipates one per round', () => {
        const { heat } = linked(0, 3);
        heat.onRoundStart({} as Unit, { roundNumber: 2 } as EngineContext);
        expect(heat.current).toBe(3 - HEAT_DISSIPATION_PER_ROUND);
        expect(heat.roundStartOrder ?? 0).toBeLessThan(new Charge().roundStartOrder ?? 0);
    });

    it('an ability costing Charge and Heat pays Charge first, and refunds Heat first', () => {
        const { charge, heat } = linked(CHARGE_MAX);
        const unit = unitWith([heat, charge]);
        expect(spendAbilityCost(unit, CHARGE_AND_HEAT)).toBe(true);
        // Full bar: one Charge spent, its slot now holds Heat; no Charge lost.
        expect(charge.current).toBe(CHARGE_MAX - 1);
        expect(heat.current).toBe(1);
        refundAbilityCost(unit, CHARGE_AND_HEAT, 0);
        expect(heat.current).toBe(0);
        expect(charge.current).toBe(CHARGE_MAX);
    });
});
