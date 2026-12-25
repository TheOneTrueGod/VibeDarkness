/**
 * Iron bolt: a slim, pale steel bolt with a barbed head and a fading streak behind it, pointed along its flight.
 * Used by the arena fire director (the arrows that come out of a closing area's bars).
 */

import { Container, Graphics } from 'pixi.js';
import type { IProjectileDef } from './types';

export const IRON_BOLT_PROJECTILE_TYPE = 'iron_bolt';

const STEEL = 0xdbe4f0;
const STEEL_EDGE = 0x3f4a5a;
const FLETCHING = 0x94a3b8;
const STREAK = 0xe8eef6;

const STREAK_LENGTH_PX = 40;
const STREAK_PIECES = 6;

/** The streak, straight back from the origin: thick and bright at the bolt, gone at the far end. */
function drawStreak(): Graphics {
    const g = new Graphics();
    const piece = STREAK_LENGTH_PX / STREAK_PIECES;
    for (let i = 0; i < STREAK_PIECES; i++) {
        const left = 1 - i / STREAK_PIECES;
        g.moveTo(-i * piece, 0);
        g.lineTo(-(i + 1) * piece, 0);
        g.stroke({ color: STREAK, width: 0.8 + 1.8 * left, alpha: 0.5 * left });
    }
    return g;
}

/** The bolt along +x (rotated to the velocity each frame). */
function drawBolt(r: number): Graphics {
    const g = new Graphics();
    // A dark shaft under a pale one, so it reads on light and dark floors alike.
    g.moveTo(-r * 2, 0);
    g.lineTo(r * 1.4, 0);
    g.stroke({ color: STEEL_EDGE, width: Math.max(2.4, r * 0.6), alpha: 0.95 });
    g.moveTo(-r * 2, 0);
    g.lineTo(r * 1.4, 0);
    g.stroke({ color: STEEL, width: Math.max(1.2, r * 0.3), alpha: 1 });
    for (const side of [-1, 1]) {
        g.moveTo(-r * 1.3, 0);
        g.lineTo(-r * 2.1, side * r * 0.55);
    }
    g.stroke({ color: FLETCHING, width: 1.2, alpha: 0.95 });
    const head = [r * 2.4, 0, r * 0.9, -r * 0.62, r * 1.25, 0, r * 0.9, r * 0.62];
    g.poly(head, true);
    g.fill({ color: STEEL });
    g.poly(head, true);
    g.stroke({ color: STEEL_EDGE, width: 1, alpha: 0.95, join: 'miter' });
    return g;
}

export const ironBoltDef: IProjectileDef = {
    createVisual(proj) {
        const r = Math.max(3, proj.radius);
        const root = new Container();
        const streak = drawStreak();
        streak.position.x = -r * 1.6;
        root.addChild(streak, drawBolt(r));
        return root;
    },
    updateVisual(visual, proj) {
        visual.rotation = Math.atan2(proj.velocityY, proj.velocityX);
        // The streak grows out of the slit instead of starting behind the bars.
        const streak = visual.children[0];
        if (streak) streak.scale.x = Math.min(1, proj.distanceTraveled / STREAK_LENGTH_PX);
    },
};
