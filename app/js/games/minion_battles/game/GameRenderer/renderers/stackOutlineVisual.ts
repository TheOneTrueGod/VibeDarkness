/**
 * Stack-size outline: a ring on units that are stacks of 2+, coloured by stack size (`STACK_OUTLINE_TIERS`),
 * straddling the unit's edge (`STACK_OUTLINE_INSET` px inside, `STACK_OUTLINE_OUTSET` px outside). It is its own
 * child Graphics on the unit visual, added after the body and the character sprite, so the sprite (which covers
 * the body disc) cannot hide it.
 */

import { Graphics, type Container } from 'pixi.js';
import { STACK_OUTLINE_INSET, STACK_OUTLINE_OUTSET, stackOutlineTier } from '../../units/stackRules';

export const STACK_OUTLINE_LABEL = 'stackOutline';

/** What each outline Graphics last drew, so it is only redrawn when the tier or radius changes. */
const drawnKey = new WeakMap<Graphics, string>();

/** Show (drawing the tier for `stackSize`) or hide the stack outline on a unit visual. */
export function syncStackOutline(visual: Container, radius: number, stackSize: number): void {
    let ring = visual.children.find((c) => c.label === STACK_OUTLINE_LABEL) as Graphics | undefined;
    const tier = stackOutlineTier(stackSize);
    if (!tier) {
        if (ring) ring.visible = false;
        return;
    }
    if (!ring) {
        ring = new Graphics();
        ring.label = STACK_OUTLINE_LABEL;
        ring.eventMode = 'none';
        visual.addChild(ring);
    }
    const key = `${tier.color}:${radius}`;
    if (drawnKey.get(ring) !== key) {
        ring.clear();
        // Inside band: the tier's innerAlpha. Outside band: opaque. Separate strokes so they don't overlap.
        ring.circle(0, 0, Math.max(0.5, radius - STACK_OUTLINE_INSET / 2));
        ring.stroke({ color: tier.color, width: STACK_OUTLINE_INSET, alpha: tier.innerAlpha ?? 1 });
        ring.circle(0, 0, radius + STACK_OUTLINE_OUTSET / 2);
        ring.stroke({ color: tier.color, width: STACK_OUTLINE_OUTSET });
        drawnKey.set(ring, key);
    }
    ring.visible = true;
}
