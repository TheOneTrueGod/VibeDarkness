import { describe, expect, it } from 'vitest';
import {
    DOCK_EDGE_PX,
    DOCK_HEIGHT_PX,
    DOCK_ITEMS_W_PX,
    DOCK_PAD_PX,
    RUNE_GAP_PX,
    RUNE_W_PX,
    dockPowersWidth,
    dockClearance,
    dockScale,
    dockWidth,
    fitBoxes,
} from './battleDockLayout';

describe('dock widths', () => {
    it('is 660 for five powers with items', () => {
        expect(dockWidth(5, true)).toBe(660);
    });

    it('drops the items section, its divider and its padding without items', () => {
        const divider = 1;
        expect(dockWidth(5, true) - dockWidth(5, false)).toBe(DOCK_ITEMS_W_PX + divider + 2 * DOCK_PAD_PX);
    });

    it('grows the powers only past five', () => {
        expect(dockPowersWidth(1)).toBe(362);
        expect(dockPowersWidth(5)).toBe(362);
        expect(dockPowersWidth(7)).toBe(362 + 2 * (RUNE_W_PX + RUNE_GAP_PX));
    });
});

describe('dockScale', () => {
    const needed = 660 + 2 * DOCK_EDGE_PX;

    it('does not scale when there is room', () => {
        expect(dockScale(660, needed + 200)).toBe(1);
        expect(dockScale(660, needed)).toBe(1);
    });

    it('scales down to fit, keeping the edges', () => {
        const scale = dockScale(660, needed - 100);
        expect(scale).toBeLessThan(1);
        expect(660 * scale + 2 * DOCK_EDGE_PX).toBeCloseTo(needed - 100);
    });

    it('never goes below 0.4', () => {
        expect(dockScale(660, 10)).toBe(0.4);
    });
});

describe('dockClearance', () => {
    it('is the panel as drawn, with the edge under and over it', () => {
        expect(dockClearance(660, 2000)).toBe(DOCK_HEIGHT_PX + 2 * DOCK_EDGE_PX);
        const narrow = 330 + 2 * DOCK_EDGE_PX;
        expect(dockClearance(660, narrow)).toBe(DOCK_HEIGHT_PX / 2 + 2 * DOCK_EDGE_PX);
    });
});

describe('fitBoxes', () => {
    const item = { w: 64, h: 79 };
    const space = { w: 54, h: 144 };
    const gap = 6;

    it.each([1, 2, 3, 4, 5, 6])('keeps %i boxes inside the space', (count) => {
        const { cols, scale } = fitBoxes(count, item, space, gap);
        const rows = Math.ceil(count / cols);
        expect(scale).toBeGreaterThan(0);
        expect(cols * item.w * scale + gap * (cols - 1)).toBeLessThanOrEqual(space.w + 0.001);
        expect(rows * item.h * scale + gap * (rows - 1)).toBeLessThanOrEqual(space.h + 0.001);
    });
});
