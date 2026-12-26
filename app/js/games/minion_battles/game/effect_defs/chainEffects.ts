/**
 * Chains: a drawn run of iron links between two points, and the `ChainSwing` effect: a length of chain that comes
 * once round the spot, its end `effectRadius` px out. Purely visual.
 */

import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import type { IEffectDef } from './types';

export const CHAIN_SWING_EFFECT_TYPE = 'ChainSwing';

export interface ChainStyle {
    color: number;
    shade: number;
    alpha: number;
}

export const IRON_CHAIN_STYLE: ChainStyle = { color: 0x9aa1ab, shade: 0x3b3f46, alpha: 0.95 };

const LINK_SPACING_PX = 7;
const LINK_LONG_PX = 4.5;
const LINK_SHORT_PX = 2;

/**
 * Draw a chain from (x0, y0) to (x1, y1) in `g`'s local space. `sag` bows the middle sideways
 * (px, positive = left of travel) for slack chain. Does not clear `g`.
 */
export function drawChainLinks(
    g: Graphics,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    style: ChainStyle = IRON_CHAIN_STYLE,
    sag: number = 0,
): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const count = Math.max(1, Math.floor(len / LINK_SPACING_PX));
    const pointAt = (t: number) => {
        const bow = Math.sin(t * Math.PI) * sag;
        return { x: x0 + dx * t + nx * bow, y: y0 + dy * t + ny * bow };
    };

    // Shadow line under the links so the chain reads on light floors too.
    g.moveTo(x0, y0);
    for (let i = 1; i <= count; i++) {
        const p = pointAt(i / count);
        g.lineTo(p.x, p.y);
    }
    g.stroke({ color: style.shade, width: 3, alpha: style.alpha * 0.55 });

    for (let i = 1; i < count; i++) {
        const c = pointAt(i / count);
        // Alternate flat links (long along the chain) and edge-on links (short), like real chain.
        const along = i % 2 === 0 ? LINK_LONG_PX : LINK_SHORT_PX;
        const across = i % 2 === 0 ? LINK_SHORT_PX : LINK_LONG_PX * 0.6;
        g.moveTo(c.x - ux * along - nx * across, c.y - uy * along - ny * across);
        g.lineTo(c.x + ux * along - nx * across, c.y + uy * along - ny * across);
        g.lineTo(c.x + ux * along + nx * across, c.y + uy * along + ny * across);
        g.lineTo(c.x - ux * along + nx * across, c.y - uy * along + ny * across);
        g.closePath();
        g.stroke({ color: style.color, width: 1.5, alpha: style.alpha });
    }
}

/** Clear of the body it swings round, as a share of its length. */
const SWING_FROM = 0.3;
/** How far the middle of the chain hangs back behind its end, as a share of its length. */
const SWING_LAG = 0.22;
/** Share of the effect's life after which the chain fades. */
const SWING_FADE_FROM = 0.75;
/** It starts and ends straight up. */
const SWING_START = -Math.PI / 2;

export const chainSwingEffectDef: IEffectDef = {
    createVisual: () => new Graphics(),
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const reach = effect.effectRadius ?? 80;
        const p = effect.progress;
        const alpha = p < SWING_FADE_FROM ? 1 : Math.max(0, (1 - p) / (1 - SWING_FADE_FROM));
        const angle = SWING_START + Math.PI * 2 * p;
        const dx = Math.cos(angle) * reach;
        const dy = Math.sin(angle) * reach;
        const style: ChainStyle = { ...IRON_CHAIN_STYLE, alpha: IRON_CHAIN_STYLE.alpha * alpha };
        drawChainLinks(g, dx * SWING_FROM, dy * SWING_FROM, dx, dy, style, -reach * SWING_LAG);
    },
};
