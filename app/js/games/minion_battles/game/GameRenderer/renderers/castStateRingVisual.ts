/**
 * Draws the cast-state ring (state and placement from `units/castStateRing.ts`). `inside`: just inside the
 * unit's body edge, on top of the body:
 * - acting: a dark-red track with a red arc filling clockwise from the top;
 * - recovering: a thinner pale-red arc draining clockwise;
 * - ready: hidden.
 * `around`: outside the body and under the health bar, a wider amber arc on a dark track. It drains towards
 *   the bottom, because the health bar covers the top.
 *
 * Render-only: created lazily on the unit visual, keeps no game state.
 */
import { Graphics, type Container } from 'pixi.js';
import type { CastStateRing, UnitCastStateRing } from '../../units/castStateRing';

export const CAST_STATE_RING_LABEL = 'castStateRing';

const ACTING_COLOR = 0xef4444;
const ACTING_TRACK_COLOR = 0x7f1d1d;
const ACTING_WIDTH = 3;
const RECOVERING_COLOR = 0xfca5a5;
const RECOVERING_WIDTH = 2;
/** `around` placement. The gap clears the white ring of player units. */
const AROUND_COLOR = 0xfbbf24;
const AROUND_TRACK_COLOR = 0x111827;
const AROUND_WIDTH = 3;
const AROUND_TRACK_WIDTH = 5;
const AROUND_GAP = 4;
const START_ANGLE = -Math.PI / 2;
const AROUND_START_ANGLE = Math.PI / 2;

/**
 * Shared arc painter: a ring of `radius` filled clockwise from `startAngle` (default the top) by `fraction` (0-1). Nothing is drawn at
 * (near) 0, a full circle at (near) 1. Used by the cast-state ring and the timer ring. Does not clear `g`.
 */
export function strokeClockwiseArc(
    g: Graphics,
    radius: number,
    fraction: number,
    style: { color: number; width: number; alpha?: number; cap?: 'butt' | 'round' | 'square' },
    cx = 0,
    cy = 0,
    startAngle = START_ANGLE,
): void {
    const f = Math.min(1, Math.max(0, fraction));
    if (f <= 0.005) return;
    if (f >= 0.995) {
        g.circle(cx, cy, radius);
    } else {
        // Pixi's arc() connects the pen's current point to the arc start; move the pen there first so no
        // straight "spoke" is drawn from the origin / previous shape to it.
        g.moveTo(cx + Math.cos(startAngle) * radius, cy + Math.sin(startAngle) * radius);
        g.arc(cx, cy, radius, startAngle, startAngle + f * Math.PI * 2);
    }
    g.stroke(style);
}

/** Draw `state` into `g` just inside a body of `radius`. */
export function drawCastStateRing(g: Graphics, radius: number, state: CastStateRing): void {
    g.clear();
    const width = state.kind === 'acting' ? ACTING_WIDTH : RECOVERING_WIDTH;
    const r = Math.max(1, radius - width / 2 - 0.5);
    if (state.kind === 'acting') {
        g.circle(0, 0, r);
        g.stroke({ color: ACTING_TRACK_COLOR, width, alpha: 0.6 });
    }
    strokeClockwiseArc(
        g,
        r,
        state.fraction,
        state.kind === 'acting' ? { color: ACTING_COLOR, width } : { color: RECOVERING_COLOR, width, alpha: 0.75 },
    );
}

/** Draw `state` into `g` around a body of `radius`. */
export function drawCastStateRingAround(g: Graphics, radius: number, state: CastStateRing): void {
    g.clear();
    const r = radius + AROUND_GAP + AROUND_TRACK_WIDTH / 2;
    g.circle(0, 0, r);
    g.stroke({ color: AROUND_TRACK_COLOR, width: AROUND_TRACK_WIDTH, alpha: 0.65 });
    strokeClockwiseArc(g, r, state.fraction, { color: AROUND_COLOR, width: AROUND_WIDTH }, 0, 0, AROUND_START_ANGLE);
}

/** Show (drawing `state`) or hide the ring on a unit visual. */
export function syncCastStateRing(visual: Container, radius: number, state: UnitCastStateRing | null): void {
    let ring = visual.children.find((c) => c.label === CAST_STATE_RING_LABEL) as Graphics | undefined;
    if (!state) {
        if (ring) ring.visible = false;
        return;
    }
    if (!ring) {
        ring = new Graphics();
        ring.label = CAST_STATE_RING_LABEL;
        ring.eventMode = 'none';
        // Around the body it goes under the body, so the health bar and buff badges stay readable.
        const bodyIndex = visual.children.findIndex((c) => c.label === 'body');
        if (state.placement === 'around' && bodyIndex >= 0) visual.addChildAt(ring, bodyIndex);
        else visual.addChild(ring);
    }
    if (state.placement === 'around') drawCastStateRingAround(ring, radius, state);
    else drawCastStateRing(ring, radius, state);
    ring.visible = true;
}
