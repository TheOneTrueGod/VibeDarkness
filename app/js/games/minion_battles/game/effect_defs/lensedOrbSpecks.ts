/**
 * The Lensed orb's ground specks (`projectiles/projectile_defs/lensedOrb.ts`), drawn on their own: the linger
 * after a lensed orb projectile vanishes. The orb is gone, but the specks it was bending stay where they
 * were and fade out over `speckFadeSeconds`, so the hole does not blink out of the world.
 *
 * Spawn with {@link createLensedOrbSpecksEffect} from the projectile def's `onExpire`. {@link paintLensedOrb} is the
 * shared painter for a whole orb frame (the projectile, and Singularity's windup and aim previews, use it), and
 * {@link drawLensedOrbSpecks} paints just the specks.
 */
import { Graphics, type Container } from 'pixi.js';
import { Effect } from '../effects/Effect';
import { LENSED_ORB_LOOK, lensedOrbFrame, type LensedOrbFrame, type LensedOrbSpeck } from '../projectiles/projectile_defs/lensedOrb';
import { vortexPalette, type VortexPalette } from './gravitySpellCircle';
import type { IEffectDef } from './types';

export const LENSED_ORB_SPECKS_EFFECT_TYPE = 'LensedOrbSpecks';

/** The drawing calls the orb painters need: a Pixi `Graphics`, or an ability preview's graphics. */
export interface LensedOrbGraphics {
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    circle(x: number, y: number, radius: number): void;
    fill(options: { color: number; alpha?: number }): void;
    stroke(options: { color: number; width: number; alpha?: number; cap?: 'round' | 'butt' | 'square' }): void;
}

/** Where and how an orb frame is painted. */
export interface LensedOrbPaintOptions {
    /** Centre of the orb in the graphics' space. Default (0, 0). */
    cx?: number;
    cy?: number;
    /** World px to drawn px (cancels a scaled visual). Default 1. */
    k?: number;
    /** Multiplies every alpha (fades the whole orb). Default 1. */
    alpha?: number;
}

/** Draws specks round the orb's centre. */
export function drawLensedOrbSpecks(g: LensedOrbGraphics, specks: readonly LensedOrbSpeck[], palette: VortexPalette, o: LensedOrbPaintOptions = {}): void {
    const { cx = 0, cy = 0, k = 1, alpha = 1 } = o;
    for (const s of specks) {
        const dx = Math.cos(s.angle) * s.halfLength;
        const dy = Math.sin(s.angle) * s.halfLength;
        g.moveTo(cx + (s.x - dx) * k, cy + (s.y - dy) * k);
        g.lineTo(cx + (s.x + dx) * k, cy + (s.y + dy) * k);
        g.stroke({ color: palette[s.tone], width: s.halfWidth * 2 * k, alpha: s.alpha * alpha, cap: 'round' });
    }
}

const HALO_STEPS = 6;

/** Paints one whole orb frame: halo, tug pulse ring, specks, then the void core and its rim on top. */
export function paintLensedOrb(g: LensedOrbGraphics, f: LensedOrbFrame, palette: VortexPalette, o: LensedOrbPaintOptions = {}): void {
    const { cx = 0, cy = 0, k = 1, alpha = 1 } = o;
    // Halo: stacked discs fading outward to the halo radius (secondary at the core, primary at the edge).
    for (let i = HALO_STEPS; i >= 1; i--) {
        const share = i / HALO_STEPS;
        g.circle(cx, cy, f.haloRadius * share * k);
        g.fill({ color: share < 0.45 ? palette.secondary : palette.primary, alpha: (f.haloAlpha / HALO_STEPS) * alpha });
    }
    if (f.pulse) {
        g.circle(cx, cy, f.pulse.radius * k);
        g.stroke({ color: palette[f.pulse.tone], width: 1.2 * k, alpha: f.pulse.alpha * alpha });
    }
    drawLensedOrbSpecks(g, f.specks, palette, o);
    g.circle(cx, cy, f.holeRadius * k);
    g.fill({ color: palette.void, alpha });
    g.circle(cx, cy, f.holeRadius * k);
    g.stroke({ color: palette.light, width: 1 * k, alpha: f.rimAlpha * alpha });
}

export interface LensedOrbSpecksOptions {
    x: number;
    y: number;
    /** The orb's hit radius and pull radius when it vanished. */
    radius: number;
    pullRadius: number;
    primaryColor: number;
    secondaryColor: number;
}

export function createLensedOrbSpecksEffect(o: LensedOrbSpecksOptions): Effect {
    return new Effect({
        x: o.x,
        y: o.y,
        duration: LENSED_ORB_LOOK.speckFadeSeconds,
        effectType: LENSED_ORB_SPECKS_EFFECT_TYPE,
        effectData: { radius: o.radius, pullRadius: o.pullRadius, primaryColor: o.primaryColor, secondaryColor: o.secondaryColor },
    });
}

const num = (data: Record<string, unknown>, key: string, fallback: number) =>
    typeof data[key] === 'number' ? (data[key] as number) : fallback;

export const lensedOrbSpecksEffectDef: IEffectDef = {
    createVisual(): Container {
        return new Graphics();
    },
    updateVisual(visual, effect) {
        const g = visual as Graphics;
        const d = effect.effectData;
        const fade = 1 - effect.progress;
        const frame = lensedOrbFrame(LENSED_ORB_LOOK, {
            worldX: effect.x,
            worldY: effect.y,
            radius: num(d, 'radius', 20),
            pullRadius: num(d, 'pullRadius', 60),
            time: 0,
            pulseAge: null,
            speckFade: fade * fade,
        });
        g.clear();
        drawLensedOrbSpecks(g, frame.specks, vortexPalette(num(d, 'primaryColor', 0x6d28d9), num(d, 'secondaryColor', 0xfde68a)));
    },
};
