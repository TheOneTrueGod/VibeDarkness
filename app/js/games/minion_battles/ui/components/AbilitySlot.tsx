/**
 * AbilitySlot - Renders a single ability in the player's ability bar.
 *
 * Shows the ability's title and image. Hover shows description (desktop),
 * tap shows description overlay (mobile).
 */

import React, { useCallback, useRef } from 'react';
import { getAbilityResourceCosts, type AbilityModesConfig, type AbilityStatic } from '../../abilities/Ability';
import { getAbilityModifier, getLocalPlayerUnitFromGameState } from '../../abilities/abilityModifierHelpers';
import type { UnitAbilityRuntimeState } from '../../game/units/Unit';
import { getAbilityUseConfig, getRecoveryProgress } from '../../abilities/abilityUses';
import { getAbilityTooltipLines } from '../../abilities/abilityTooltipLines';
import { simplifiedAbilityTimelineFor } from '../../abilities/simplifiedAbilityTimeline';
import { getAbilityReach } from '../../abilities/abilityReach';
import { useAbilityUseChargeAnimation, type AbilityChargeAnimRule } from '../abilityUseChargeAnimation';
import { ChargeIcon } from './ChargeIcon';
import { RECOVERY_CHARGE_DEFINITIONS } from './recoveryChargeDefinitions';
import { formatRecoveryCountdown } from '../recoveryTime';
import AbilityTooltip from './AbilityTooltip';
import {
    ResourceCostIcon,
    STACKED_ICON_OVERLAP_PX,
} from './resources/ResourceCostIcon';
import type { DisabledReason } from './abilityDisabledReason';
import {
    ABILITY_MODE_STRIP_GAP_PX,
    ABILITY_MODE_STRIP_HEIGHT_PX,
    ABILITY_SLOT_HEIGHT_PX,
    ABILITY_USE_DIAMOND_GAP_PX,
    ABILITY_USE_DIAMOND_SIZE_PX,
    ABILITY_USE_RECOVERING_SIZE_PX,
    abilityUseDiamondSizePx,
} from './battleUiSlots/battleBottomBarLayout';
import { AbilityModeStrip } from './AbilityModeStrip';
import { getUseDiamondStates, type UseDiamondState } from './abilityUseDiamondStates';
import { ensureSvgViewBox } from './abilityIconSvg';
import { ComboLinkBadge } from './ComboLinkBadge';
import type { ComboFollowUpStatus } from '../../abilities/comboCancel/comboFollowUpStatus';

/** Fixed card width in the ability bar (must match the card `width` style below). */
export const ABILITY_SLOT_WIDTH_PX = 108;
/** Battle card height ({@link ABILITY_SLOT_HEIGHT_PX}). */
export { ABILITY_SLOT_HEIGHT_PX };
export { ABILITY_SLOT_PREP_HEIGHT_PX } from './battleUiSlots/battleBottomBarLayout';
/** Horizontal gap between ability cards in the bar (`gap-2`). */
export const ABILITY_BAR_CARD_GAP_PX = 8;
/** Square box for ability art so every card icon renders at the same size. */
export const ABILITY_SLOT_ICON_SIZE_PX = 56;
/** Reserved name block: two tight 12px lines. */
const ABILITY_SLOT_NAME_LINE_COUNT = 2;
const ABILITY_SLOT_NAME_LINE_HEIGHT_EM = 1.25;

/** True when these modes render as the {@link AbilityModeStrip} under the card (not Wait's segmented-above style). */
export function usesHandModeStrip(abilityModes: AbilityModesConfig | undefined): boolean {
    return Boolean(abilityModes && abilityModes.toggleStyle !== 'segmentedAbove');
}

/** Extra height the mode strip (and its gap) adds below a card. */
export const ABILITY_MODE_STRIP_TOTAL_HEIGHT_PX = ABILITY_MODE_STRIP_HEIGHT_PX + ABILITY_MODE_STRIP_GAP_PX;
/** `border-2` on the card. Use diamonds are centered on this stroke. */
const ABILITY_SLOT_BORDER_PX = 2;

/** Outline of a use that exists now but not at the rewind target a click would cause. */
const USE_DIAMOND_GONE_AT_REWIND_COLOR = '#f87171';
/** Sweep behind the countdown on the use being recovered. */
const USE_RECOVERING_COLOR = '#0284c7';
/** Recovery circle radius in its 16 x 16 view box. */
const USE_CIRCLE_RADIUS = 7.4;

/**
 * Use pips along the bottom edge, left to right (see `getUseDiamondStates`). With `rewindUses` set, the
 * filled pips are the uses at the rewind target and live uses beyond them are hollow with a red outline.
 * The first empty pip shows the use being recovered (`recovery`).
 */
function AbilityUseDiamonds({ usesLeft, maxUses, dimmed, rewindUses = null, recovery }: {
    usesLeft: number;
    maxUses: number;
    dimmed: boolean;
    rewindUses?: number | null;
    recovery: { fraction: number; secondsLeft: number } | null;
}) {
    const states = getUseDiamondStates(usesLeft, maxUses, rewindUses);
    const filled = states.filter((st) => st === 'filled').length;
    const size = abilityUseDiamondSizePx(states.length, ABILITY_SLOT_WIDTH_PX);
    const recoveringIndex = recovery ? states.indexOf('empty') : -1;
    return (
        <div
            data-classname="AbilityUseDiamonds"
            className="pointer-events-none absolute bottom-0 left-1/2 z-20 flex items-center"
            style={{
                gap: ABILITY_USE_DIAMOND_GAP_PX,
                transform: `translate(-50%, calc(50% + ${ABILITY_SLOT_BORDER_PX / 2}px))`,
            }}
            role="img"
            aria-label={`${filled} of ${states.length} uses`}
        >
            {states.map((state, index) => (
                recovery && index === recoveringIndex
                    ? <RecoveringUseCircle key={index} {...recovery} />
                    : <UseDiamond key={index} state={state} size={size} dimmed={dimmed} />
            ))}
        </div>
    );
}

/** Sector of the recovery circle, clockwise from the top, in a 16 x 16 view box. */
function clockSweepPath(fraction: number): string {
    const radius = USE_CIRCLE_RADIUS;
    // A full turn has the same start and end point and would draw nothing.
    const angle = Math.min(0.9999, Math.max(0, fraction)) * Math.PI * 2;
    const x = 8 + radius * Math.sin(angle);
    const y = 8 - radius * Math.cos(angle);
    return `M8,8 L8,${8 - radius} A${radius},${radius} 0 ${angle > Math.PI ? 1 : 0} 1 ${x.toFixed(3)},${y.toFixed(3)} Z`;
}

/**
 * The use being recovered: a circle that fills like a clock hand, with the seconds left on top. It is a little
 * larger than the diamonds so the number is readable. Never dimmed: the wait matters most on a card with no uses.
 */
function RecoveringUseCircle({ fraction, secondsLeft }: { fraction: number; secondsLeft: number }) {
    const drawn = ABILITY_USE_RECOVERING_SIZE_PX;
    return (
        <div
            data-classname="RecoveringUseCircle"
            className="relative shrink-0"
            style={{
                width: drawn,
                height: drawn,
                // Its extra height stays out of the row, so the diamonds keep their place on the card edge.
                margin: `${(ABILITY_USE_DIAMOND_SIZE_PX - drawn) / 2}px 0`,
                // Keep its bottom level with a full-size pip, so the hand row does not clip it.
                top: (ABILITY_USE_DIAMOND_SIZE_PX - drawn) / 2,
            }}
        >
            <svg width={drawn} height={drawn} viewBox="0 0 16 16" aria-hidden>
                <circle cx={8} cy={8} r={USE_CIRCLE_RADIUS} fill="#000000" />
                <path d={clockSweepPath(fraction)} fill={USE_RECOVERING_COLOR} />
                <circle cx={8} cy={8} r={USE_CIRCLE_RADIUS} fill="none" stroke="#ffffff" strokeWidth={0.9} />
            </svg>
            <span
                className="absolute inset-0 flex items-center justify-center text-[11px] font-bold leading-none tabular-nums text-white"
                style={{ textShadow: '0 0 2px #000, 0 0 2px #000, 0 0 3px #000' }}
            >
                {formatRecoveryCountdown(secondsLeft)}
            </span>
        </div>
    );
}

function UseDiamond({ state, size, dimmed }: { state: UseDiamondState; size: number; dimmed: boolean }) {
    const goneAtRewind = state === 'goneAtRewind';
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            className={dimmed ? 'opacity-50' : undefined}
            aria-hidden
        >
            <polygon
                points="8,1.2 14.8,8 8,14.8 1.2,8"
                fill={state === 'filled' ? '#ffffff' : '#000000'}
                stroke={goneAtRewind ? USE_DIAMOND_GONE_AT_REWIND_COLOR : '#ffffff'}
                strokeWidth={goneAtRewind ? 2 : 1.2}
                strokeLinejoin="miter"
            />
        </svg>
    );
}

interface AbilitySlotProps {
    ability: AbilityStatic;
    runtime: UnitAbilityRuntimeState;
    isSelected: boolean;
    /** Whether this card is currently being used (ability executing). */
    isActive?: boolean;
    disabledReason: DisabledReason | null;
    /**
     * Uses at the rewind target while a click would rewind an ITS preview (`getRewindTargetUnit`); null
     * otherwise. The pips then show these uses, and red-outline live uses the rewind removes.
     */
    rewindUses?: number | null;
    onSelect: () => void;
    isHovered: boolean;
    onHoverChange: (hovered: boolean) => void;
    /** If true, use mobile touch behavior. */
    isMobile: boolean;
    /** For mobile: currently showing description overlay. */
    showMobileDescription: boolean;
    onMobileDescriptionToggle: () => void;
    onMobileDescriptionDismiss: () => void;
    /** Current game state for dynamic descriptions. */
    gameState?: unknown;
    /** Optional ref to the primary recovery pill row for external effects. */
    onPrimaryRecoveryPillRef?: (el: HTMLDivElement | null) => void;
    /** Per-cast modes; with `onSetAbilityMode` an always-visible mode strip is shown under the card. */
    abilityModes?: AbilityModesConfig;
    currentAbilityMode?: string;
    /** Mode id → why it can't be cast now (added to that segment's tooltip). */
    modeUnavailableReasons?: Readonly<Record<string, string>>;
    /** Modes shown on the strip (defaults to all of `abilityModes.modes`; locked modes are omitted). */
    availableModes?: readonly string[];
    /** Select a mode from the strip (never selects the card). Omit to render the card without a strip. */
    onSetAbilityMode?: (mode: string) => void;
    /** Strip buttons are only clickable when true (the player's turn); otherwise shown dimmed. */
    modeStripInteractive?: boolean;
    /** Override battle card height (Quest Prep / character-select use the shorter prep size). */
    heightPx?: number;
    /** Slide the card up on hover/select (battle hand). Off for Quest Prep / character-select previews. */
    liftOnHover?: boolean;
    /**
     * At a combo pause plane, what picking this card does to the combo ("COMBO 0/1" or "FINISHER"), drawn
     * between the icon and the name. Null / omitted: no badge (not at a combo pause, or the card is unusable).
     */
    comboLink?: ComboFollowUpStatus | null;
    /** Keyboard key that picks this card (real-time battles), drawn as a key badge on its top-left corner. */
    hotkeyLabel?: string;
}

export default function AbilitySlot({
    ability,
    runtime,
    isSelected,
    isActive = false,
    disabledReason,
    rewindUses = null,
    onSelect,
    isHovered,
    onHoverChange,
    isMobile,
    showMobileDescription,
    onMobileDescriptionToggle,
    onMobileDescriptionDismiss: _onMobileDescriptionDismiss,
    gameState,
    onPrimaryRecoveryPillRef,
    abilityModes,
    currentAbilityMode,
    modeUnavailableReasons,
    availableModes,
    onSetAbilityMode,
    modeStripInteractive = false,
    heightPx = ABILITY_SLOT_HEIGHT_PX,
    liftOnHover = true,
    comboLink = null,
    hotkeyLabel,
}: AbilitySlotProps) {
    const cardRef = useRef<HTMLDivElement | null>(null);
    const isDisabled = disabledReason !== null;

    const handleClick = useCallback(() => {
        if (isDisabled) return;
        if (isMobile && !showMobileDescription) {
            // First tap on mobile: show description
            onMobileDescriptionToggle();
            return;
        }
        // Desktop click or second mobile tap: select card
        onSelect();
    }, [isDisabled, isMobile, showMobileDescription, onSelect, onMobileDescriptionToggle]);

    const tooltipLines = getAbilityTooltipLines(ability, gameState);
    // Display-only: getAbilityResourceCosts() also drives real affordability/spend/refund
    // logic (unit.getResource(...)), and HP isn't a generic Resource — append it here
    // purely for the card badge, never feed this array back into the economy pipeline.
    const localUnit = getLocalPlayerUnitFromGameState(gameState);
    // In battle this is the price of casting it now: at a combo window that includes the paused cast's
    // combo toll and this card's combo discount, so the pips change as the chain grows.
    const costs = getAbilityResourceCosts(ability, localUnit ?? undefined);
    // Battle costs already include the unit's resourceCostFlat. Out of battle (research
    // hover, Prepare) the same flat comes from the research snapshot on gameState.
    const bagCostFlat = localUnit
        ? 0
        : (getAbilityModifier(gameState, undefined, ability.id).resourceCostFlat ?? 0);
    const adjustedCosts = bagCostFlat !== 0 && costs.length > 0
        ? costs.map((cost, index) => (
            index === 0 ? { ...cost, amount: cost.amount + bagCostFlat } : cost
        ))
        : costs;
    const withHp = ability.hpCost
        ? [...adjustedCosts, { resourceId: 'hp', amount: ability.hpCost }]
        : adjustedCosts;
    // A cost brought to 0 (research flat, combo discount) draws no badge.
    const displayCosts = withHp.filter((cost) => cost.amount > 0);
    const useConfig = getAbilityUseConfig(ability.id);
    const recoveryRules = useConfig.recoveries;
    const hasRecovery = recoveryRules.length > 0;
    const firstRule = recoveryRules[0];
    const animRule: AbilityChargeAnimRule | undefined = firstRule
        ? {
              chargeType: firstRule.chargeType,
              chargesPerRecovery: firstRule.chargesPerRecovery,
              usesRecovered: firstRule.usesRecovered,
          }
        : undefined;
    const anim = useAbilityUseChargeAnimation(ability.id, runtime, hasRecovery ? animRule : undefined);
    const usesLeft = Math.max(0, anim.uses);
    const maxUses = Math.max(1, anim.maxUses);
    const isAtFullUses = usesLeft >= maxUses;
    const showRecovery = hasRecovery && !isAtFullUses;
    const stripModes = availableModes ?? abilityModes?.modes ?? [];
    const showModeStrip = usesHandModeStrip(abilityModes) && Boolean(onSetAbilityMode) && stripModes.length >= 2;
    const selectLift = liftOnHover ? '-translate-y-2' : '';
    const hoverLift = liftOnHover ? '-translate-y-1' : '';
    const cardHeightPx = showModeStrip
        ? heightPx - ABILITY_MODE_STRIP_HEIGHT_PX - ABILITY_MODE_STRIP_GAP_PX
        : heightPx;

    return (
        <div
            className={`relative flex flex-col ${isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            role="button"
            tabIndex={0}
            onClick={handleClick}
            onPointerEnter={() => onHoverChange(true)}
            onPointerLeave={() => onHoverChange(false)}
            onKeyDown={(e) => {
                // On a card with a hotkey, Space is the battle's pause key, not "press this card".
                if (e.key === 'Enter' || (e.key === ' ' && !hotkeyLabel)) {
                    e.preventDefault();
                    handleClick();
                }
            }}
            aria-disabled={isDisabled}
        >
            <div
                ref={cardRef}
                className={`
                    relative rounded-lg border-2 transition-all duration-150
                    flex shrink-0 flex-col items-stretch p-1 overflow-visible pointer-events-none
                    ${isSelected
                        ? ability.actionChannel === 'special'
                            ? `border-cyan-400 bg-surface-light ${selectLift} shadow-lg shadow-cyan-400/25`
                            : `border-yellow-400 bg-surface-light ${selectLift} shadow-lg shadow-yellow-400/25`
                        : isHovered && !isDisabled
                            ? `border-white bg-[#283a56] ${hoverLift}`
                            : isActive
                                ? 'border-green-500 bg-surface-light shadow-lg shadow-green-500/25'
                                : isDisabled
                                    ? 'border-white/30 bg-surface-light'
                                    : ability.actionChannel === 'special'
                                        ? 'border-cyan-700/80 bg-surface-light'
                                        : 'border-white bg-surface-light'
                    }
                `}
                style={{ width: ABILITY_SLOT_WIDTH_PX, height: cardHeightPx }}
            >
                {hotkeyLabel && (
                    <kbd className="pointer-events-none absolute -left-1.5 -top-1.5 z-20 min-w-[18px] rounded border border-gray-300 bg-black px-1 text-center font-sans text-[11px] font-bold leading-4 text-white">
                        {hotkeyLabel}
                    </kbd>
                )}

                {showRecovery && (
                <div
                    className={`relative z-10 flex max-w-[calc(100%-32px)] shrink-0 items-center gap-0.5 pointer-events-none ${isDisabled ? 'opacity-50' : ''}`}
                >
                        <div className="flex min-w-0 flex-col justify-center gap-0.5">
                            {recoveryRules.map((rule, ruleIndex) => {
                                const recoveryNeeded = Math.max(1, rule.chargesPerRecovery);
                                const chargeDef = RECOVERY_CHARGE_DEFINITIONS[rule.chargeType];
                                const rowTitle = chargeDef.rowExplanation;
                                return (
                                    <div
                                        key={`${rule.chargeType}-${rule.chargesPerRecovery}`}
                                        ref={ruleIndex === 0 ? onPrimaryRecoveryPillRef ?? null : null}
                                        className="flex min-h-[14px] items-center py-px"
                                        title={rowTitle}
                                        aria-label={rowTitle}
                                    >
                                        {Array.from({ length: recoveryNeeded }, (_, i) => {
                                            const fillOpacity = isAtFullUses ? 'opacity-50' : 'opacity-100';
                                            let innerWidthPct = 0;
                                            let showFill = false;
                                            if (ruleIndex === 0) {
                                                const baseFull = isAtFullUses || i < anim.chargeFloor;
                                                if (anim.fillingSegmentIndex === i) {
                                                    showFill = true;
                                                    innerWidthPct = anim.fillProgress * 100;
                                                } else if (anim.drainingSegmentIndex === i) {
                                                    showFill = true;
                                                    innerWidthPct = anim.drainProgress * 100;
                                                } else if (baseFull) {
                                                    showFill = true;
                                                    innerWidthPct = 100;
                                                }
                                            } else {
                                                const rc = runtime.recoveryChargesByType[rule.chargeType] ?? 0;
                                                const isFilled = isAtFullUses || i < rc;
                                                if (isFilled) {
                                                    showFill = true;
                                                    innerWidthPct = 100;
                                                }
                                            }
                                            return (
                                                <ChargeIcon
                                                    key={i}
                                                    chargeType={rule.chargeType}
                                                    showFill={showFill}
                                                    fillOpacity={fillOpacity}
                                                    innerWidthPct={innerWidthPct}
                                                    marginLeft={i === 0 ? 0 : -STACKED_ICON_OVERLAP_PX}
                                                    zIndex={recoveryNeeded - i}
                                                />
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                </div>
                )}

                <AbilityUseDiamonds
                    usesLeft={usesLeft}
                    maxUses={maxUses}
                    // Not dimmed when only the rewind removes the uses: the red outlines are the point.
                    dimmed={isDisabled && disabledReason?.reason_id !== 'unusable_at_rewind'}
                    rewindUses={rewindUses}
                    recovery={getRecoveryProgress(ability.id, runtime)}
                />

                {/* Resource cost — inset from top-right corner */}
                {displayCosts.length > 0 && (
                    <div className="absolute top-1 right-1 z-10 flex flex-col items-end gap-0.5 pointer-events-none">
                        {displayCosts.map((cost) => (
                            <ResourceCostIcon
                                key={cost.resourceId}
                                resourceId={cost.resourceId}
                                amount={cost.amount}
                            />
                        ))}
                    </div>
                )}

                <div
                    className={`flex min-h-0 flex-1 flex-col items-center px-0.5 ${isDisabled ? 'opacity-50' : ''}`}
                    style={{ paddingBottom: ABILITY_USE_DIAMOND_SIZE_PX / 2 }}
                >
                    <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
                        <div
                            className="flex shrink-0 items-center justify-center overflow-hidden [&>img]:h-full [&>img]:w-full [&>img]:object-contain [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
                            style={{ width: ABILITY_SLOT_ICON_SIZE_PX, height: ABILITY_SLOT_ICON_SIZE_PX }}
                            dangerouslySetInnerHTML={{ __html: ensureSvgViewBox(ability.image) }}
                        />
                        {/* In the gap under the icon, so the card keeps its size. */}
                        {comboLink && (
                            <div className="absolute bottom-0 left-1/2 z-10 -translate-x-1/2">
                                <ComboLinkBadge status={comboLink} />
                            </div>
                        )}
                    </div>

                    <span
                        className="line-clamp-2 w-full shrink-0 break-words text-center text-[12px] font-medium leading-tight text-gray-100"
                        style={{
                            minHeight: `${ABILITY_SLOT_NAME_LINE_COUNT * ABILITY_SLOT_NAME_LINE_HEIGHT_EM}em`,
                        }}
                    >
                        {ability.name}
                    </span>
                </div>
            </div>

            {showModeStrip && abilityModes && onSetAbilityMode && (
                <div style={{ width: ABILITY_SLOT_WIDTH_PX, marginTop: ABILITY_MODE_STRIP_GAP_PX }}>
                    <AbilityModeStrip
                        modes={stripModes}
                        currentMode={currentAbilityMode}
                        unavailableReasons={modeUnavailableReasons}
                        labels={abilityModes.modeLabels}
                        descriptions={abilityModes.modeDescriptions}
                        onSelectMode={onSetAbilityMode}
                        interactive={modeStripInteractive}
                        testIdSuffix={ability.id}
                    />
                </div>
            )}

            {/* Desktop hover tooltip (portaled above card) */}
            {!isMobile && (
                <AbilityTooltip
                    anchorRef={cardRef}
                    open={isHovered}
                    title={ability.name}
                    lines={tooltipLines}
                    flavorText={ability.flavorText}
                    timeline={simplifiedAbilityTimelineFor(ability, localUnit ?? undefined, gameState)}
                    reach={getAbilityReach(ability, gameState, localUnit ?? undefined)}
                    disabledReason={disabledReason ?? undefined}
                />
            )}

            {/* Mobile description overlay is rendered by AbilityBar */}
        </div>
    );
}
