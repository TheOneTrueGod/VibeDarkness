import { describe, expect, it } from 'vitest';
import './AbilityRegistry';
import { getAbility } from './AbilityRegistry';
import { abilityReachIsEmpty, getAbilityReach } from './abilityReach';
import type { Unit } from '../game/units/Unit';
import type { AbilityModifier } from '../../../researchTrees/types';
import { LIGHT_BLAST_MAX_RANGE } from '../card_defs/08_light_core/0801_LightBlast/0801Ability';
import { LIGHT_BLAST_RADIUS } from '../card_defs/08_light_core/0801_LightBlast/0801Constants';
import {
    GRAVITY_LOCUS_FIELD_RADIUS,
    GRAVITY_LOCUS_MAX_RANGE,
    GRAVITY_LOCUS_WIDE_WIDTH_MULT,
} from '../card_defs/09_gravity_core/gravityConstants';

function casterWith(abilityId: string, mod: AbilityModifier): Unit {
    return { x: 0, y: 0, radius: 20, abilityModifiers: { [abilityId]: mod } } as unknown as Unit;
}

describe('getAbilityReach', () => {
    it('reads range, circle area and targets from a ground AoE hitbox', () => {
        const lightBlast = getAbility('0801')!;
        const reach = getAbilityReach(lightBlast);
        expect(reach.range).toBe(LIGHT_BLAST_MAX_RANGE);
        expect(reach.area).toEqual({ shape: 'circle', radius: LIGHT_BLAST_RADIUS });
        expect(reach.targets).toBeGreaterThan(1);
    });

    it('applies research through the hitbox resolver', () => {
        const lightBlast = getAbility('0801')!;
        const reach = getAbilityReach(lightBlast, undefined, casterWith('0801', { rangeMult: 2 }));
        expect(reach.area?.radius).toBe(LIGHT_BLAST_RADIUS * 2);
    });

    it('uses a declared reach where the hitbox has none (Gravity Locus field), grown by Wide Locus', () => {
        const locus = getAbility('0901')!;
        const base = getAbilityReach(locus);
        expect(base.range).toBe(GRAVITY_LOCUS_MAX_RANGE);
        expect(base.area).toEqual({ shape: 'circle', radius: GRAVITY_LOCUS_FIELD_RADIUS });
        expect(base.targets).toBe('all');

        const wide = getAbilityReach(locus, undefined, casterWith('0901', { widthMult: GRAVITY_LOCUS_WIDE_WIDTH_MULT }));
        expect(wide.area?.radius).toBeCloseTo(GRAVITY_LOCUS_FIELD_RADIUS * GRAVITY_LOCUS_WIDE_WIDTH_MULT);
    });

    it('shows the target count of a multi-target strike, with research', () => {
        const windSlash = getAbility('1703')!;
        const base = getAbilityReach(windSlash).targets as number;
        expect(base).toBeGreaterThan(1);
        expect(getAbilityReach(windSlash, undefined, casterWith('1703', { maxTargetsFlat: 2 })).targets).toBe(base + 2);
    });

    it('shows no area or target count for a single-target melee strike', () => {
        const swingStick = getAbility('0103')!;
        const reach = getAbilityReach(swingStick);
        expect(reach.area).toBeUndefined();
        expect(reach.targets).toBeUndefined();
        expect(reach.range).toBeGreaterThan(0);
        expect(abilityReachIsEmpty(reach)).toBe(false);
    });
});
