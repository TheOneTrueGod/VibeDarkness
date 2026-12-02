/**
 * The shared tooltip line builder: an ability's own `getTooltipText` lines plus lines derived from its
 * def fields, so a rule set on the def shows up on every card that uses it with no card text edits.
 * UI that renders an ability tooltip calls `getAbilityTooltipLines`, not `getTooltipText` directly.
 */

import type { AbilityStatic } from './Ability';
import { isSwiftAbility, SWIFT_KEYWORD_TOOLTIP_LINE } from './windupMovement';
import { getAbilityModifier } from './abilityModifierHelpers';
import { buildTagDescriptionLines } from './abilityTagCatalog';
import { abilityComboGrant } from './comboCancel/comboGrant';
import { comboClassTooltipLine } from './comboCancel/comboClasses';

/** Derived from `abilitySource.requireFree` (see `PetAbilitySource`). */
export const REQUIRES_FREE_SPIRIT_TOOLTIP_LINE = 'Requires an unoccupied spirit animal.';

/** Tooltip lines that come from def fields rather than card text. */
export function getDerivedAbilityTooltipLines(
    ability: Pick<
        AbilityStatic,
        | 'abilitySource'
        | 'id'
        | 'innateCombo'
        | 'comboClass'
        | 'combosInto'
        | 'prefireTime'
        | 'windupMovement'
        | 'windupMovementFrom'
        | 'windupMovementUntil'
        | 'movementSpans'
    >,
    gameState?: unknown,
): string[] {
    const lines: string[] = [];
    if (ability.abilitySource?.requireFree) lines.push(REQUIRES_FREE_SPIRIT_TOOLTIP_LINE);
    if (isSwiftAbility(ability)) lines.push(SWIFT_KEYWORD_TOOLTIP_LINE);
    // Research Combo merged with the Combo built into the card (`innateCombo`).
    const grant = ability.id ? abilityComboGrant(ability, getAbilityModifier(gameState, undefined, ability.id)) : null;
    if (ability.comboClass) {
        // One line for a classed card: "Combo A into B or C. Limit 1" (`comboCancel/comboClasses.ts`).
        lines.push(comboClassTooltipLine(ability, grant === null ? undefined : grant.max === null ? null : grant.max - 1));
    } else if (grant) {
        // Bounded Combo shows its magnitude (chained casts after the first); unlimited is bare.
        lines.push(...buildTagDescriptionLines(
            ['Combo'],
            grant.max === null ? undefined : { Combo: grant.max - 1 },
        ));
    }
    return lines;
}

/** The card's own tooltip lines followed by its derived lines. */
export function getAbilityTooltipLines(ability: AbilityStatic, gameState?: unknown): string[] {
    return [...ability.getTooltipText(gameState), ...getDerivedAbilityTooltipLines(ability, gameState)];
}
