/** Sizes of the ability slot's three forms. The rune's own box is `RUNE_W_PX` x `RUNE_H_PX` in `battleDock/battleDockLayout`. */
import type { AbilityModesConfig } from '../../../abilities/Ability';
import { ABILITY_MODE_STRIP_GAP_PX, ABILITY_MODE_STRIP_HEIGHT_PX } from '../battleUiSlots/battleBottomBarLayout';

// ---- Card ----

/** Fixed card width in the ability bar. */
export const ABILITY_SLOT_WIDTH_PX = 108;
/** Square box for ability art so every card icon renders at the same size. */
export const ABILITY_SLOT_ICON_SIZE_PX = 56;
/** Extra height the mode strip (and its gap) adds below a card. */
export const ABILITY_MODE_STRIP_TOTAL_HEIGHT_PX = ABILITY_MODE_STRIP_HEIGHT_PX + ABILITY_MODE_STRIP_GAP_PX;

// ---- Rune and gear ----

/** Height of the mode strip on a rune or gear slot. */
export const COMPACT_MODE_STRIP_HEIGHT_PX = 14;
/** Between a gear slot's circle and what is under it: its label, or its mode strip. */
export const GEAR_UNDER_GAP_PX = 4;
export const GEAR_LABEL_LINE_PX = 12;
export const GEAR_LABEL_MAX_LINES = 2;

/** True when these modes render as the `AbilityModeStrip` (not Wait's segmented-above style). */
export function usesHandModeStrip(abilityModes: AbilityModesConfig | undefined): boolean {
    return Boolean(abilityModes && abilityModes.toggleStyle !== 'segmentedAbove');
}
