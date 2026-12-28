/**
 * AbilitySlot - one ability the player can pick, as a card, a Hex Rune or a round gear slot (`size`).
 *
 * What a slot knows (costs, uses, recovery, modes, tooltip, presses) is `abilitySlot/useAbilitySlotModel`, and each
 * size is a face in `abilitySlot/` that draws it, so a new state shows up in all of them or fails to compile.
 * Hover shows the description (desktop); a first tap does on touch, where the parent draws the overlay.
 */

import React, { useRef } from 'react';
import AbilityTooltip from './AbilityTooltip';
import { DOCK_GEAR_MAX_PX, RUNE_W_PX } from './battleDock/battleDockLayout';
import { CardFace } from './abilitySlot/CardFace';
import { GearFace } from './abilitySlot/GearFace';
import { RuneFace } from './abilitySlot/RuneFace';
import type { AbilitySlotSize, AbilitySlotStateProps, GearSlotLook } from './abilitySlot/slotTypes';
import { useAbilitySlotModel } from './abilitySlot/useAbilitySlotModel';

export { ABILITY_SLOT_HEIGHT_PX, ABILITY_SLOT_PREP_HEIGHT_PX } from './battleUiSlots/battleBottomBarLayout';
export {
    ABILITY_MODE_STRIP_TOTAL_HEIGHT_PX,
    ABILITY_SLOT_ICON_SIZE_PX,
    ABILITY_SLOT_WIDTH_PX,
    usesHandModeStrip,
} from './abilitySlot/slotSizes';
export type { AbilitySlotSize, GearSlotLook } from './abilitySlot/slotTypes';

export interface AbilitySlotProps extends AbilitySlotStateProps {
    size?: AbilitySlotSize;
    /** For `size="gear"`: the slot's diameter, and the item's art and name. */
    gear?: GearSlotLook;
    /** For `size="card"`: overrides the battle card height (Quest Prep / character-select use the shorter prep size). */
    heightPx?: number;
}

const DEFAULT_GEAR: GearSlotLook = { diameterPx: DOCK_GEAR_MAX_PX };

export default function AbilitySlot({ size = 'card', gear = DEFAULT_GEAR, heightPx, ...state }: AbilitySlotProps) {
    const model = useAbilitySlotModel(state);
    const { onHoverChange, isHovered, isMobile } = state;
    const faceRef = useRef<HTMLDivElement | null>(null);

    return (
        <div
            className={`relative flex flex-col ${model.isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            // Only the card has its width from its own content; the others would stretch to their cell.
            style={size === 'card' ? undefined : { width: size === 'rune' ? RUNE_W_PX : gear.diameterPx }}
            role="button"
            tabIndex={0}
            onClick={model.press}
            onPointerEnter={() => onHoverChange(true)}
            onPointerLeave={() => onHoverChange(false)}
            onKeyDown={(e) => {
                // On a card with a hotkey, Space is the battle's pause key, not "press this card".
                if (e.key === 'Enter' || (e.key === ' ' && !model.hotkeyLabel)) {
                    e.preventDefault();
                    model.press();
                }
            }}
            aria-disabled={model.isDisabled}
            // The card has its name on it.
            aria-label={size === 'card' ? undefined : model.ability.name}
        >
            {size === 'card' && <CardFace model={model} faceRef={faceRef} heightPx={heightPx} />}
            {size === 'rune' && <RuneFace model={model} faceRef={faceRef} />}
            {size === 'gear' && <GearFace model={model} faceRef={faceRef} gear={gear} />}

            {!isMobile && <AbilityTooltip anchorRef={faceRef} open={isHovered} {...model.tooltip} />}
        </div>
    );
}
