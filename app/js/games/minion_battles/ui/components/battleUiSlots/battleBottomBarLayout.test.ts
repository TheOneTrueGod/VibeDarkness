import { describe, expect, it } from 'vitest';
import { ABILITY_SLOT_WIDTH_PX } from '../AbilitySlot';
import {
    ABILITY_CARD_LIFT_PADDING_Y_PX,
    ABILITY_MODE_STRIP_GAP_PX,
    ABILITY_MODE_STRIP_HEIGHT_PX,
    ABILITY_SLOT_HEIGHT_PX,
    ABILITY_USE_DIAMOND_SIZE_PX,
    abilityUseDiamondSizePx,
} from './battleBottomBarLayout';

describe('battleBottomBarLayout', () => {
    it('fits card body + gap + mode strip in the full card height, with room for icon and name', () => {
        const bodyHeight = ABILITY_SLOT_HEIGHT_PX - ABILITY_MODE_STRIP_GAP_PX - ABILITY_MODE_STRIP_HEIGHT_PX;
        expect(bodyHeight + ABILITY_MODE_STRIP_GAP_PX + ABILITY_MODE_STRIP_HEIGHT_PX).toBe(ABILITY_SLOT_HEIGHT_PX);
        // 56px icon + 2 name lines (12px * 1.25) + border/padding (12px). Use diamonds sit on the border.
        expect(bodyHeight).toBeGreaterThanOrEqual(56 + 2 * 12 * 1.25 + 12);
    });

    it('hangs use diamonds on the card edge without covering the mode strip', () => {
        expect(ABILITY_USE_DIAMOND_SIZE_PX / 2).toBe(ABILITY_CARD_LIFT_PADDING_Y_PX);
        expect(ABILITY_MODE_STRIP_GAP_PX).toBe(ABILITY_USE_DIAMOND_SIZE_PX / 2);
        expect(abilityUseDiamondSizePx(2, ABILITY_SLOT_WIDTH_PX)).toBe(ABILITY_USE_DIAMOND_SIZE_PX);
        expect(abilityUseDiamondSizePx(8, ABILITY_SLOT_WIDTH_PX)).toBeLessThan(ABILITY_USE_DIAMOND_SIZE_PX);
    });
});
