import { describe, expect, it } from 'vitest';
import { getAbilityTheme, getThemeById } from './abilityTheme';
import { ABILITY_GROUP_THEMES, WIND_GRAY } from './abilityThemes';
import { AbilityGroupId } from '../card_defs/AbilityGroupId';

describe('winddancer theme', () => {
    it('resolves group 17 and its abilities to the winddancer theme', () => {
        expect(AbilityGroupId.Winddancer).toBe(17);
        expect(ABILITY_GROUP_THEMES[AbilityGroupId.Winddancer]?.id).toBe('winddancer');
        expect(getAbilityTheme('1701').id).toBe('winddancer');
        expect(getThemeById('winddancer').primary).toBe('#16a34a');
    });

    it('exports the wind gray as a hex colour', () => {
        expect(WIND_GRAY).toMatch(/^#[0-9a-f]{6}$/i);
    });
});
