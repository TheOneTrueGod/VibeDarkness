import type React from 'react';
import type { AbilityModesConfig, AbilityStatic } from '../../../abilities/Ability';
import type { RecoveryChargeType } from '../../../abilities/abilityUses';
import type { ComboFollowUpStatus } from '../../../abilities/comboCancel/comboFollowUpStatus';
import type { UnitAbilityRuntimeState } from '../../../game/units/Unit';
import type { AbilityModeStripProps } from '../AbilityModeStrip';
import type { AbilityTooltipProps } from '../AbilityTooltip';
import type { DisabledReason } from '../abilityDisabledReason';
import type { UseDiamondState } from '../abilityUseDiamondStates';
import type { SlotCost } from './costRows';

/** `card`: the large card with the name. `rune`: the dock's Hex Rune for powers. `gear`: a round slot for a weapon or item. */
export type AbilitySlotSize = 'card' | 'rune' | 'gear';

/** What a `gear` slot shows of the item. Without `iconUrl` it draws the ability's art. */
export interface GearSlotLook {
    diameterPx: number;
    iconUrl?: string;
    /** Name under the slot. A mode strip takes its place. */
    label?: string;
    /** Width of a mode strip, centred under the slot. Default: the diameter, which cuts two mode names below about 52 px. */
    stripWidthPx?: number;
}

/** What a slot is told about its ability, whatever its size. */
export interface AbilitySlotStateProps {
    ability: AbilityStatic;
    runtime: UnitAbilityRuntimeState;
    isSelected: boolean;
    /** Whether this card is currently being used (ability executing). */
    isActive?: boolean;
    disabledReason: DisabledReason | null;
    /**
     * Uses at the rewind target while a click would rewind an ITS preview (`getRewindTargetUnit`); null
     * otherwise. The slot then shows these uses, and marks live uses the rewind removes in red.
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
    /** Per-cast modes; with `onSetAbilityMode` an always-visible mode strip is shown on the slot. */
    abilityModes?: AbilityModesConfig;
    currentAbilityMode?: string;
    /** Mode id → why it can't be cast now (added to that segment's tooltip). */
    modeUnavailableReasons?: Readonly<Record<string, string>>;
    /** Modes shown on the strip (defaults to all of `abilityModes.modes`; locked modes are omitted). */
    availableModes?: readonly string[];
    /** Select a mode from the strip (never selects the card). Omit to render the slot without a strip. */
    onSetAbilityMode?: (mode: string) => void;
    /** Strip buttons are only clickable when true (the player's turn); otherwise shown dimmed. */
    modeStripInteractive?: boolean;
    /** Raise the slot on hover/select (battle hand). Off for Quest Prep / character-select previews. */
    liftOnHover?: boolean;
    /**
     * At a combo pause plane, what picking this card does to the combo ("COMBO 0/1" or "FINISHER").
     * Null / omitted: no badge (not at a combo pause, or the card is unusable).
     */
    comboLink?: ComboFollowUpStatus | null;
    /** Keyboard key that picks this card (real-time battles), drawn as a key badge on its top-left corner. */
    hotkeyLabel?: string;
}

/** The one look a slot has at a time, strongest first. */
export type SlotTone = 'selected' | 'hovered' | 'active' | 'disabled' | 'idle';

/** One recovery rule's charges: how full each pip is, 0 to 100. */
export interface ChargeRow {
    key: string;
    chargeType: RecoveryChargeType;
    title: string;
    pips: number[];
}

/** Everything a face draws, worked out once from {@link AbilitySlotStateProps} by `useAbilitySlotModel`. */
export interface AbilitySlotModel {
    ability: AbilityStatic;
    tone: SlotTone;
    /** The ability acts through the special channel, which is cyan where others are yellow. */
    isSpecial: boolean;
    isDisabled: boolean;
    /** Disabled for a reason other than having no uses. Spent slots have a look of their own on runes and gear. */
    isOff: boolean;
    liftOnHover: boolean;
    costs: SlotCost[];
    uses: UseDiamondState[];
    usesLabel: string;
    usesDimmed: boolean;
    recovery: { fraction: number; secondsLeft: number } | null;
    /** Empty at full uses, or when charges do not bring uses back. */
    chargeRows: ChargeRow[];
    onPrimaryRecoveryPillRef?: (el: HTMLDivElement | null) => void;
    modeStrip: AbilityModeStripProps | null;
    comboLink: ComboFollowUpStatus | null;
    hotkeyLabel?: string;
    tooltip: Pick<AbilityTooltipProps, 'title' | 'lines' | 'flavorText' | 'timeline' | 'reach' | 'disabledReason'>;
    /** Click, Enter, Space or a tap. */
    press: () => void;
}

export interface SlotFaceProps {
    model: AbilitySlotModel;
    /** The part the tooltip points at. */
    faceRef: React.Ref<HTMLDivElement>;
}
