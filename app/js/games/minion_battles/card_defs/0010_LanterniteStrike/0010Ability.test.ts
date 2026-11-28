import { describe, expect, it } from 'vitest';
// Load AbilityRegistry before ability modules so CastBehaviours finishes exporting
// before ability modules call it at load time.
import { getAbility } from '../../abilities/AbilityRegistry';
import { getAbilityUseConfig } from '../../abilities/abilityUses';
import { LANTERNITE_STRIKE_ATTACKS_PER_ROUND, LanterniteStrikeAbility } from './0010Ability';

void getAbility;

describe('Lanternite Strike attacks per round', () => {
    it('banks three strikes and refills them each round', () => {
        expect(LANTERNITE_STRIKE_ATTACKS_PER_ROUND).toBe(3);
        expect(LanterniteStrikeAbility.maxUses).toBe(LANTERNITE_STRIKE_ATTACKS_PER_ROUND);
        expect(LanterniteStrikeAbility.recoveries).toEqual([
            { chargeType: 'staminaCharge', chargesPerRecovery: 1, usesRecovered: LANTERNITE_STRIKE_ATTACKS_PER_ROUND },
        ]);
        expect(LanterniteStrikeAbility.aiSettings?.maxUsesPerRound).toBe(LANTERNITE_STRIKE_ATTACKS_PER_ROUND);

        const config = getAbilityUseConfig(LanterniteStrikeAbility.id);
        expect(config.maxUses).toBe(LANTERNITE_STRIKE_ATTACKS_PER_ROUND);
        expect(config.refillsEachRound).toBe(true);
    });
});
