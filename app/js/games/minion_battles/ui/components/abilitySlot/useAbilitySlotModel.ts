/** What an ability slot knows, apart from how it is drawn: costs, uses, recovery, modes, tooltip and presses. */
import { useCallback } from 'react';
import { getAbilityResourceCosts } from '../../../abilities/Ability';
import { getAbilityModifier, getLocalPlayerUnitFromGameState } from '../../../abilities/abilityModifierHelpers';
import { getAbilityReach } from '../../../abilities/abilityReach';
import { getAbilityTooltipLines } from '../../../abilities/abilityTooltipLines';
import { getAbilityUseConfig, getRecoveryProgress } from '../../../abilities/abilityUses';
import { simplifiedAbilityTimelineFor } from '../../../abilities/simplifiedAbilityTimeline';
import type { Unit } from '../../../game/units/Unit';
import {
    useAbilityUseChargeAnimation,
    type AbilityChargeAnimRule,
    type AnimatedChargeDisplay,
} from '../../abilityUseChargeAnimation';
import { getUseDiamondStates } from '../abilityUseDiamondStates';
import { RECOVERY_CHARGE_DEFINITIONS } from '../recoveryChargeDefinitions';
import type { SlotCost } from './costRows';
import { usesHandModeStrip } from './slotSizes';
import type { AbilitySlotModel, AbilitySlotStateProps, ChargeRow, SlotTone } from './slotTypes';

/** The badges' costs. Display only: HP is not a generic resource, so never feed this back into affordability or spending. */
function displayCosts({ ability, gameState, disabledReason }: AbilitySlotStateProps, localUnit: Unit | undefined): SlotCost[] {
    // In battle this is the price of casting it now: at a combo window that includes the paused cast's
    // combo toll and this card's combo discount, so the pips change as the chain grows.
    const costs = getAbilityResourceCosts(ability, localUnit);
    // Battle costs already include the unit's resourceCostFlat. Out of battle (research
    // hover, Prepare) the same flat comes from the research snapshot on gameState.
    const bagCostFlat = localUnit
        ? 0
        : (getAbilityModifier(gameState, undefined, ability.id).resourceCostFlat ?? 0);
    const adjusted = costs.map(({ resourceId, amount }, index) => ({ resourceId, amount: index === 0 ? amount + bagCostFlat : amount }));
    const withHp = ability.hpCost ? [...adjusted, { resourceId: 'hp', amount: ability.hpCost }] : adjusted;
    const short = disabledReason?.reason_id === 'cannot_afford' ? disabledReason : null;
    return withHp
        // A cost brought to 0 (research flat, combo discount) draws no badge.
        .filter((cost) => cost.amount > 0)
        .map((cost) => ({ ...cost, missing: short !== null && (short.resourceId ?? cost.resourceId) === cost.resourceId }));
}

/** Fill of pip `i` on the animated (first) recovery rule. */
function animatedPip(anim: AnimatedChargeDisplay, i: number): number {
    if (anim.fillingSegmentIndex === i) return anim.fillProgress * 100;
    if (anim.drainingSegmentIndex === i) return anim.drainProgress * 100;
    return i < anim.chargeFloor ? 100 : 0;
}

export function useAbilitySlotModel(props: AbilitySlotStateProps): AbilitySlotModel {
    const {
        ability,
        runtime,
        isSelected,
        isActive = false,
        disabledReason,
        rewindUses = null,
        onSelect,
        isHovered,
        isMobile,
        showMobileDescription,
        onMobileDescriptionToggle,
        gameState,
        onPrimaryRecoveryPillRef,
        abilityModes,
        currentAbilityMode,
        modeUnavailableReasons,
        availableModes,
        onSetAbilityMode,
        modeStripInteractive = false,
        liftOnHover = true,
        comboLink = null,
        hotkeyLabel,
    } = props;
    const isDisabled = disabledReason !== null;

    const press = useCallback(() => {
        if (isDisabled) return;
        if (isMobile && !showMobileDescription) {
            // First tap on mobile: show description
            onMobileDescriptionToggle();
            return;
        }
        // Desktop click or second mobile tap: select card
        onSelect();
    }, [isDisabled, isMobile, showMobileDescription, onSelect, onMobileDescriptionToggle]);

    const localUnit = getLocalPlayerUnitFromGameState(gameState);

    const rules = getAbilityUseConfig(ability.id).recoveries;
    const firstRule: AbilityChargeAnimRule | undefined = rules[0];
    const anim = useAbilityUseChargeAnimation(ability.id, runtime, firstRule);
    const usesLeft = Math.max(0, anim.uses);
    const maxUses = Math.max(1, anim.maxUses);
    const uses = getUseDiamondStates(usesLeft, maxUses, rewindUses);
    const chargeRows: ChargeRow[] = usesLeft >= maxUses ? [] : rules.map((rule, ruleIndex) => ({
        key: `${rule.chargeType}-${rule.chargesPerRecovery}`,
        chargeType: rule.chargeType,
        title: RECOVERY_CHARGE_DEFINITIONS[rule.chargeType].rowExplanation,
        pips: Array.from({ length: Math.max(1, rule.chargesPerRecovery) }, (_, i) => {
            if (ruleIndex === 0) return animatedPip(anim, i);
            return i < (runtime.recoveryChargesByType[rule.chargeType] ?? 0) ? 100 : 0;
        }),
    }));

    const stripModes = availableModes ?? abilityModes?.modes ?? [];
    const showModeStrip = usesHandModeStrip(abilityModes) && stripModes.length >= 2;

    let tone: SlotTone = 'idle';
    if (isSelected) tone = 'selected';
    else if (isHovered && !isDisabled) tone = 'hovered';
    else if (isActive) tone = 'active';
    else if (isDisabled) tone = 'disabled';

    return {
        ability,
        tone,
        isSpecial: ability.actionChannel === 'special',
        isDisabled,
        isOff: isDisabled && disabledReason.reason_id !== 'no_uses_remaining',
        liftOnHover,
        costs: displayCosts(props, localUnit),
        uses,
        usesLabel: `${uses.filter((state) => state === 'filled').length} of ${uses.length} uses`,
        // Not dimmed when only the rewind removes the uses: the red marks are the point.
        usesDimmed: isDisabled && disabledReason.reason_id !== 'unusable_at_rewind',
        recovery: getRecoveryProgress(ability.id, runtime),
        chargeRows,
        onPrimaryRecoveryPillRef,
        modeStrip: showModeStrip && abilityModes && onSetAbilityMode ? {
            modes: stripModes,
            currentMode: currentAbilityMode,
            unavailableReasons: modeUnavailableReasons,
            labels: abilityModes.modeLabels,
            descriptions: abilityModes.modeDescriptions,
            onSelectMode: onSetAbilityMode,
            interactive: modeStripInteractive,
            testIdSuffix: ability.id,
        } : null,
        comboLink,
        hotkeyLabel,
        tooltip: {
            title: ability.name,
            lines: getAbilityTooltipLines(ability, gameState),
            flavorText: ability.flavorText,
            timeline: simplifiedAbilityTimelineFor(ability, localUnit, gameState),
            reach: getAbilityReach(ability, gameState, localUnit),
            disabledReason: disabledReason ?? undefined,
        },
        press,
    };
}
