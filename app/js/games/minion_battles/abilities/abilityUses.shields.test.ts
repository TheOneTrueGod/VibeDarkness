import { describe, it, expect } from 'vitest';
import { getAbilityUseConfig } from './abilityUses';
import { ROUND_DURATION } from '../game/gameConstants';
import { SWORD_BASE_MAX_USES } from '../card_defs/0112_SwingSword/0112Ability';
import { SWING_BAT_MAX_USES } from '../card_defs/0115_SwingBat/0115Ability';
import { THROW_KNIFE_MAX_USES } from '../card_defs/0109_ThrowKnife/0109Ability';
import { THROW_ROCK_MAX_USES } from '../card_defs/0107_ThrowRock/0107Ability';

describe('shield ability use configs', () => {
    it.each([
        ['0104', 'Raise Shield'],
        ['0106', 'Laser Shield'],
        ['0113', 'Absorption Shield'],
    ] as const)('gives %s (%s) three max uses (base + two extra)', (id, _name) => {
        expect(getAbilityUseConfig(id).maxUses).toBe(3);
    });

    it('gives 0110 (Shining Block) two max uses', () => {
        expect(getAbilityUseConfig('0110').maxUses).toBe(2);
    });
});

describe('migrated ability use configs', () => {
    it('gives Swing Bat, Swing Sword, Throw Knife, and Throw Rock their base use counts', () => {
        expect(getAbilityUseConfig('0115').maxUses).toBe(SWING_BAT_MAX_USES);
        expect(getAbilityUseConfig('0112').maxUses).toBe(SWORD_BASE_MAX_USES);
        expect(getAbilityUseConfig('throw_knife').maxUses).toBe(THROW_KNIFE_MAX_USES);
        expect(getAbilityUseConfig('throw_rock').maxUses).toBe(THROW_ROCK_MAX_USES);
    });

    it('gives Energy Blast zero starting uses and energy-charge recovery', () => {
        const config = getAbilityUseConfig('0114');
        expect(config.maxUses).toBe(1);
        expect(config.startingUses).toBe(0);
        expect(config.recoveries).toEqual([
            { chargeType: 'energyCharge', chargesPerRecovery: 3, usesRecovered: 1 },
        ]);
    });

    it('recovers Throw Charged Rock and Throw Rock slower than a full set a round', () => {
        for (const id of ['throw_charged_rock', 'throw_rock']) {
            const config = getAbilityUseConfig(id);
            expect(config.recoverySeconds).toBeGreaterThan(ROUND_DURATION / config.maxUses);
        }
    });
});

describe('default ability use config fallback', () => {
    it('recovers one use a round for abilities with no use settings', () => {
        const config = getAbilityUseConfig('wait');
        expect(config.maxUses).toBe(1);
        expect(config.startingUses).toBeUndefined();
        expect(config.recoverySeconds).toBe(ROUND_DURATION);
        expect(config.recoveries).toEqual([]);
    });
});
