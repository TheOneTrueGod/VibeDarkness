/**
 * `IronReach`: a spiked iron weight on a chain crosses from a gaoler (the effect's `x`/`y`) to where his blow lands,
 * bites there at `landAt` of the effect's life, and is hauled back. Purely visual: the blow itself is a `ShapeStrike`.
 */

import { Graphics, type Container } from 'pixi.js';
import type { Effect } from '../effects/Effect';
import { drawChainLinks, IRON_CHAIN_STYLE } from './chainEffects';
import type { IEffectDef } from './types';

export const IRON_REACH_EFFECT_TYPE = 'IronReach';

/** `thrown` = up and over in an arc, seen turning above its shadow. `thrust` = straight and low, with a streak behind it. */
export type IronReachLook = 'thrown' | 'thrust';

export interface IronReachEffectData {
    look: IronReachLook;
    /** World point it reaches. */
    toX: number;
    toY: number;
    /** Share of the effect's life at which it gets there. */
    landAt: number;
}

const IRON = 0x9aa1ab;
const IRON_DARK = 0x3b3f46;
const IRON_EDGE = 0x14171d;
const SHINE = 0xdbe4f0;
const HOT = 0xffb44d;

const HEAD_RADIUS_PX = 12;
const SPIKES = 8;
/** Where his hand is: this far out from his middle, towards the mark. */
const HAND_PX = 18;
/** Height of the throw's arc as a share of its distance, and at most. */
const ARC_SHARE = 0.35;
const ARC_MAX_PX = 80;
/** Turns the weight makes on its way over. */
const THROW_TURNS = 1.5;
/** Length of the streak behind a thrust, as a share of the way it has come. */
const STREAK_SHARE = 0.55;
/** It fades over the last part of the way back. */
const FADE_FROM = 0.6;

function drawHead(g: Graphics, x: number, y: number, turn: number, scale: number, alpha: number): void {
    const r = HEAD_RADIUS_PX * scale;
    const points: number[] = [];
    for (let i = 0; i < SPIKES * 2; i++) {
        const a = turn + (i / (SPIKES * 2)) * Math.PI * 2;
        const reach = i % 2 === 0 ? r * 1.5 : r * 0.9;
        points.push(x + Math.cos(a) * reach, y + Math.sin(a) * reach);
    }
    g.poly(points, true);
    g.fill({ color: IRON, alpha });
    g.poly(points, true);
    g.stroke({ color: IRON_EDGE, width: 2, alpha });
    g.circle(x, y, r * 0.8);
    g.fill({ color: IRON_DARK, alpha });
    g.circle(x - r * 0.28, y - r * 0.28, r * 0.24);
    g.fill({ color: SHINE, alpha: alpha * 0.8 });
}

/** A wedge of light from a point behind the head up to its full width. */
function drawStreak(g: Graphics, ux: number, uy: number, from: number, to: number, alpha: number): void {
    for (const [half, color, share] of [[HEAD_RADIUS_PX * 1.5, HOT, 0.35], [HEAD_RADIUS_PX * 0.7, SHINE, 0.6]] as const) {
        g.poly([ux * from, uy * from, ux * to - uy * half, uy * to + ux * half, ux * to + uy * half, uy * to - ux * half], true);
        g.fill({ color, alpha: alpha * share });
    }
}

export const ironReachEffectDef: IEffectDef = {
    createVisual: () => new Graphics(),
    updateVisual(visual: Container, effect: Effect): void {
        const g = visual as Graphics;
        g.clear();
        const { look = 'thrown', toX = effect.x, toY = effect.y, landAt = 0.5 } = effect.effectData as Partial<IronReachEffectData>;
        const dx = toX - effect.x;
        const dy = toY - effect.y;
        const length = Math.hypot(dx, dy);
        if (length < 1) return;
        const ux = dx / length;
        const uy = dy / length;
        const hand = Math.min(HAND_PX, length / 2);

        const p = effect.progress;
        const isOut = p <= landAt;
        const t = isOut ? p / landAt : (p - landAt) / (1 - landAt);
        // A thrust gathers speed; a throw crosses the floor evenly; both are yanked back.
        const share = isOut ? (look === 'thrust' ? t * t : t) : 1 - t * t;
        const at = hand + (length - hand) * share;
        const alpha = isOut || t < FADE_FROM ? 1 : (1 - t) / (1 - FADE_FROM);

        const height = look === 'thrown' && isOut ? Math.sin(t * Math.PI) * Math.min(ARC_MAX_PX, length * ARC_SHARE) : 0;
        const x = ux * at;
        const y = uy * at;
        if (height > 0) {
            g.ellipse(x, y, HEAD_RADIUS_PX * 1.2, HEAD_RADIUS_PX * 0.7);
            g.fill({ color: 0x000000, alpha: 0.4 });
        }
        if (look === 'thrust' && isOut) drawStreak(g, ux, uy, at * (1 - STREAK_SHARE), at, t);
        drawChainLinks(g, ux * hand, uy * hand, x, y - height, { ...IRON_CHAIN_STYLE, alpha: IRON_CHAIN_STYLE.alpha * alpha });
        const turn = look === 'thrown' ? (isOut ? t : 1) * THROW_TURNS * Math.PI * 2 : Math.atan2(uy, ux);
        // Nearer to the eye at the top of its arc.
        drawHead(g, x, y - height, turn, 1 + height / (ARC_MAX_PX * 2.5), alpha);
    },
};
