/**
 * AbilityTooltipComplexitySelect - labelled dropdown for the player's Ability Tooltip Complexity
 * (`ui/abilityTooltipComplexity.ts`). Shared by the campaign-home / lobby settings gear (`SettingsMenu`)
 * and the battle turn plaque's Options card (`BattleOptionsCard`), so both edit the same saved setting.
 */

import React, { useId } from 'react';
import {
    ABILITY_TOOLTIP_COMPLEXITY_OPTIONS,
    isAbilityTooltipComplexity,
    setAbilityTooltipComplexity,
    useStoredAbilityTooltipComplexity,
} from '../abilityTooltipComplexity';

interface AbilityTooltipComplexitySelectProps {
    /** Optional line under the label. */
    description?: string;
    testId?: string;
}

export default function AbilityTooltipComplexitySelect({ description, testId }: AbilityTooltipComplexitySelectProps) {
    const complexity = useStoredAbilityTooltipComplexity();
    const selectId = useId();
    return (
        <div>
            <label htmlFor={selectId} className="mb-1 block text-sm font-semibold leading-snug text-gray-100">
                Ability Tooltip Complexity
            </label>
            {description && <p className="mb-1.5 text-[11px] leading-snug text-gray-400">{description}</p>}
            <select
                id={selectId}
                data-testid={testId}
                className="w-full rounded border border-border-custom bg-surface px-2 py-1.5 text-sm text-white focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                value={complexity}
                onChange={(e) => {
                    if (isAbilityTooltipComplexity(e.target.value)) setAbilityTooltipComplexity(e.target.value);
                }}
            >
                {ABILITY_TOOLTIP_COMPLEXITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                        {opt.label}
                    </option>
                ))}
            </select>
        </div>
    );
}
