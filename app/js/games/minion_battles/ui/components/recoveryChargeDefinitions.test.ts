import { describe, expect, it } from 'vitest';
import { describeChargeRequirement } from './recoveryChargeDefinitions';

describe('describeChargeRequirement', () => {
    it('states the charges a use needs and the per-round gain', () => {
        expect(describeChargeRequirement(
            { chargeType: 'lightCharge', chargesPerRecovery: 1, usesRecovered: 1 },
            1,
        )).toBe('Requires {1} Light charge. You gain {1} per round.');
    });

    it('pluralizes the requirement and reports zero per-round gain', () => {
        expect(describeChargeRequirement(
            { chargeType: 'energyCharge', chargesPerRecovery: 3, usesRecovered: 1 },
            0,
        )).toBe('Requires {3} Energy charges. You gain {0} per round.');
    });
});
