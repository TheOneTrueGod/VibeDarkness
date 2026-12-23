/**
 * Painter for `renderOptions.castTint` (rules in `units/castTint.ts`): the sprite takes the colour, with a wash over it
 * and a rim round it, as a tint alone is hard to see on a dark sprite. Shared by unit visuals and the copies of
 * `ConvergingCopies`, so a unit looks the same before and after it arrives.
 */

import { Graphics, type Container, type Sprite } from 'pixi.js';

const CAST_TINT_LABEL = 'castTint';
const UNTINTED = 0xffffff;
const WASH_ALPHA = 0.4;
const RIM_WIDTH_PX = 2;

export function drawCastTint(g: Graphics, radius: number, color: number): void {
    g.circle(0, 0, radius);
    g.fill({ color, alpha: WASH_ALPHA });
    g.circle(0, 0, radius + RIM_WIDTH_PX / 2);
    g.stroke({ color, width: RIM_WIDTH_PX, alpha: 0.95 });
}

/** Colour a unit visual, or put it back to normal with null. Call only for units whose def has `castTint`. */
export function syncCastTint(visual: Container, radius: number, color: number | null): void {
    const sprite = visual.children.find((c) => c.label === 'characterSprite') as Sprite | undefined;
    if (sprite) sprite.tint = color ?? UNTINTED;
    let g = visual.children.find((c) => c.label === CAST_TINT_LABEL) as Graphics | undefined;
    if (color === null) {
        if (g) g.visible = false;
        return;
    }
    if (!g) {
        g = new Graphics();
        g.label = CAST_TINT_LABEL;
        g.eventMode = 'none';
        visual.addChild(g);
    }
    g.visible = true;
    g.clear();
    drawCastTint(g, radius, color);
}
