import { Graphics } from 'pixi.js';
import type { Container } from 'pixi.js';
import type { Unit } from '../../units/Unit';
import { resolveStepShield, type StepShield, type StepShieldDef } from '../../units/unitRenderOptions';

/**
 * Painter for `renderOptions.stepShield`: a shimmering film over the body while an HP-step cast is armed. It fades and
 * grows into place when it first shows and again after every step. All of it runs on wall time, so it keeps moving
 * while the battle is paused for orders.
 */

const STEP_SHIELD_LABEL = 'stepShield';
/** Wall seconds to fade and grow into place. */
export const STEP_SHIELD_GROW_SEC = 0.2;
/** Size it grows from, as a fraction of the body radius. */
export const STEP_SHIELD_START_SCALE = 0.1;

const GLINT_ARCS = 3;
const GLINT_ARC_RAD = 0.9;
const GLINT_TURN_RATE = 0.9;
/** Seconds for a band of light to cross the film, and how far apart two bands are (fraction of a crossing). */
const BAND_CROSS_SEC = 2.4;
const BAND_OFFSETS = [0, 0.16] as const;
const BAND_TILT = -Math.PI / 5;

/** How far the shield is into place (0-1, eased out) `elapsedSec` wall seconds after it began to form. */
export function stepShieldGrowth(elapsedSec: number): number {
    const t = Math.min(1, Math.max(0, elapsedSec / STEP_SHIELD_GROW_SEC));
    return 1 - (1 - t) * (1 - t);
}

/** Draw the film round the origin. `growth` 0-1 sets both its size and its opacity. */
export function drawStepShield(g: Graphics, look: StepShieldDef, bodyRadius: number, growth: number, wallSec: number): void {
    const r = bodyRadius * (STEP_SHIELD_START_SCALE + (1 - STEP_SHIELD_START_SCALE) * growth);
    const breath = 0.85 + 0.15 * Math.sin(wallSec * 2.6);

    g.circle(0, 0, r);
    g.fill({ color: look.color, alpha: 0.2 * growth * breath });
    // Thicker toward the edge, like a bubble.
    g.circle(0, 0, r * 0.88);
    g.stroke({ color: look.color, width: r * 0.24, alpha: 0.16 * growth });
    g.circle(0, 0, r);
    g.stroke({ color: look.color, width: 2, alpha: 0.8 * growth * breath });

    // Bands of light crossing the film, each a chord that brightens in the middle of its crossing.
    const cos = Math.cos(BAND_TILT);
    const sin = Math.sin(BAND_TILT);
    BAND_OFFSETS.forEach((offset, i) => {
        const p = (wallSec / BAND_CROSS_SEC + offset) % 1;
        const across = (p * 2 - 1) * r;
        const half = Math.sqrt(Math.max(0, r * r - across * across)) * 0.92;
        g.moveTo(across * cos + half * sin, across * sin - half * cos);
        g.lineTo(across * cos - half * sin, across * sin + half * cos);
        g.stroke({ color: look.glintColor, width: r * (i === 0 ? 0.16 : 0.06), alpha: 0.4 * growth * Math.sin(p * Math.PI) });
    });

    // Glints running round the rim.
    for (let i = 0; i < GLINT_ARCS; i++) {
        const start = wallSec * GLINT_TURN_RATE + (i / GLINT_ARCS) * Math.PI * 2;
        const alpha = 0.55 + 0.35 * Math.sin(wallSec * 4 + i * 2.1);
        g.moveTo(Math.cos(start) * r, Math.sin(start) * r);
        g.arc(0, 0, r, start, start + GLINT_ARC_RAD);
        g.stroke({ color: look.glintColor, width: 2.2, alpha: alpha * growth });
    }
}

export interface StepShieldForming {
    /** Steps taken when it last formed. */
    steps: number;
    /** Wall time it began to form. */
    startSec: number;
}

/** When the shield drawn now began to form: again after each new step, but not until that step's cast has gone off. */
export function advanceStepShieldForming(
    prev: StepShieldForming | undefined,
    shield: Pick<StepShield, 'steps' | 'castPending'>,
    wallSec: number,
): StepShieldForming {
    if (prev && (shield.castPending || prev.steps === shield.steps)) return prev;
    return { steps: shield.steps, startSec: wallSec };
}

const formingByGraphic = new WeakMap<Graphics, StepShieldForming>();

/** Add, update or hide the step shield of a unit visual. Cheap when the def has no `stepShield` option. */
export function syncStepShield(visual: Container, unit: Unit, wallSec: number): void {
    const shield = unit.isAlive() ? resolveStepShield(unit) : null;
    let g = visual.children.find((c) => c.label === STEP_SHIELD_LABEL) as Graphics | undefined;
    if (!shield) {
        if (g) {
            g.visible = false;
            formingByGraphic.delete(g);
        }
        return;
    }
    if (!g) {
        g = new Graphics();
        g.label = STEP_SHIELD_LABEL;
        g.eventMode = 'none';
        visual.addChild(g);
    }
    const forming = advanceStepShieldForming(formingByGraphic.get(g), shield, wallSec);
    formingByGraphic.set(g, forming);
    g.visible = true;
    g.clear();
    drawStepShield(g, shield.def, unit.radius, stepShieldGrowth(wallSec - forming.startSec), wallSec);
}
