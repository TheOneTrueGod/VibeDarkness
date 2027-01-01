import { Graphics } from 'pixi.js';
import type { Container } from 'pixi.js';
import type { GameEngine } from '../../GameEngine';
import type { DarkEdge } from '../../lighting/pitchDark';
import type { Unit } from '../../units/Unit';
import { getUnitLongShadow, type LongShadowDef } from '../../units/unit_defs/unitDef';

/**
 * Painter for `UnitDefEntry.longShadow`: a long shadow on the floor, a robe that ends in a crowned head, pointing back
 * at the dark edge and swaying a little. It shrinks into the unit while that sinks into the floor, and grows out of it
 * again. The shape is painted once; each frame only turns and stretches it. Wall time, so it moves while the battle is
 * paused for orders.
 */

const LONG_SHADOW_LABEL = 'longShadow';
const SHADOW_ALPHA = 0.72;
const RIM_ALPHA = 0.4;
const SWAY_RAD = 0.12;
const SWAY_RATE = 0.9;
const STRETCH = 0.05;
const STRETCH_RATE = 1.7;

/** Which way a shadow falls (radians): away from where the dark is going. Down the screen without an edge. */
export function longShadowAngle(edge: Pick<DarkEdge, 'axis'> | null): number {
    if (!edge) return Math.PI / 2;
    return edge.axis === 'x' ? Math.PI : -Math.PI / 2;
}

/** The shadow along +x from the origin, for a body of `bodyRadius`. */
export function drawLongShadow(g: Graphics, { lengthPx, color, rimColor }: LongShadowDef, bodyRadius: number): void {
    const r = bodyRadius;
    /** Half the width of the head; the crown's middle tip is this far past its foot. */
    const w = r * 1.35;
    const crown = Math.max(r, lengthPx - w);
    const neck = crown * 0.62;
    const head = neck + w * 0.55;
    g.moveTo(0, -r * 0.8);
    g.quadraticCurveTo(neck * 0.6, -w * 1.25, neck, -w * 0.45);
    g.arc(head, 0, w * 0.7, Math.PI + 0.7, Math.PI * 2 - 0.75);
    g.lineTo(crown + w * 0.75, -w * 0.95);
    g.lineTo(crown + w * 0.1, -w * 0.42);
    g.lineTo(crown + w, 0);
    g.lineTo(crown + w * 0.1, w * 0.42);
    g.lineTo(crown + w * 0.75, w * 0.95);
    g.arc(head, 0, w * 0.7, 0.75, Math.PI - 0.7);
    g.lineTo(neck, w * 0.45);
    g.quadraticCurveTo(neck * 0.6, w * 1.25, 0, r * 0.8);
    g.closePath();
    g.fill({ color, alpha: SHADOW_ALPHA });
    g.stroke({ color: rimColor, width: 1.5, alpha: RIM_ALPHA });
}

/** Add, turn or hide the long shadow of a unit visual, beneath its body. `sunk` is how far it is under the floor (0-1). */
export function syncLongShadow(visual: Container, unit: Unit, engine: Pick<GameEngine, 'getDarkEdge'>, sunk: number, wallSec: number): void {
    const def = unit.isAlive() ? getUnitLongShadow(unit.characterId) : undefined;
    let g = visual.children.find((c) => c.label === LONG_SHADOW_LABEL) as Graphics | undefined;
    const size = 1 - Math.min(1, Math.max(0, sunk));
    if (!def || size === 0) {
        if (g) g.visible = false;
        return;
    }
    if (!g) {
        g = new Graphics();
        g.label = LONG_SHADOW_LABEL;
        g.eventMode = 'none';
        drawLongShadow(g, def, unit.radius);
        visual.addChildAt(g, 0);
    }
    g.visible = true;
    g.rotation = longShadowAngle(engine.getDarkEdge()) + Math.sin(wallSec * SWAY_RATE) * SWAY_RAD;
    g.scale.set(size * (1 + STRETCH * Math.sin(wallSec * STRETCH_RATE)), size);
}
