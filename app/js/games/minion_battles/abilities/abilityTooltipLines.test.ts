import { describe, expect, it } from 'vitest';
import './AbilityRegistry';
import { getAbility } from './AbilityRegistry';
import { getAbilityTooltipLines, REQUIRES_FREE_SPIRIT_TOOLTIP_LINE } from './abilityTooltipLines';
import { SicEmAbility } from '../card_defs/07_command_core/0704_SicEm/0704Ability';
import { BramblePatchCommandAbility_0707 } from '../card_defs/07_command_core/0707_BramblePatchCommand/0707Ability';
import { SPIRIT_STORM_ABILITY_ID } from '../card_defs/07_command_core/0713_SpiritStorm/0713Ability';
import { FLING_THORN_COMMAND_ID } from '../card_defs/07_command_core/0714_FlingThornCommand/0714Ability';
import { ORDER_ATTACK_ABILITY_ID } from '../card_defs/07_command_core/0708_OrderAttack/0708Ability';
import { GUARD_ABILITY_ID } from '../card_defs/07_command_core/0712_Guard/0712Ability';

describe('getAbilityTooltipLines', () => {
    it.each([SicEmAbility.id, BramblePatchCommandAbility_0707.id, SPIRIT_STORM_ABILITY_ID, FLING_THORN_COMMAND_ID, GUARD_ABILITY_ID])(
        'appends the free-spirit line for requireFree ability %s',
        (id) => {
            const ability = getAbility(id)!;
            const lines = getAbilityTooltipLines(ability);
            const own = ability.getTooltipText();
            // The free-spirit line is the first derived line (others, e.g. Swift, may follow it).
            expect(lines.slice(0, own.length)).toEqual(own);
            expect(lines[own.length]).toBe(REQUIRES_FREE_SPIRIT_TOOLTIP_LINE);
        },
    );

    it('adds nothing for Order: Attack', () => {
        const ability = getAbility(ORDER_ATTACK_ABILITY_ID)!;
        expect(getAbilityTooltipLines(ability)).toEqual(ability.getTooltipText());
        expect(getAbilityTooltipLines(ability)).not.toContain(REQUIRES_FREE_SPIRIT_TOOLTIP_LINE);
    });
});
