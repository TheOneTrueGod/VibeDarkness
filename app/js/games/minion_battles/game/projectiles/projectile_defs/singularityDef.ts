/**
 * Singularity (0907) projectile painter: the micro black hole, in the **Lensed orb** look (plan
 * `docs/ideas/plans/0015_2026-12-07_singularity-look.md`). The look itself is the pure model in
 * `lensedOrb.ts` (shared with the Ideas artbook); this file only draws its frames with Pixi.
 *
 * Inputs, from {@link singularityPaintInputs}:
 * - `radius` / `pullReach`: current hit radius (it shrinks to half over the flight) and how far past its
 *   edge the gravity well tugs. Lensed specks fill out to `radius + pullReach`.
 * - `lifeFraction`: 0 at launch .. 1 at the end of its range.
 * - `secondsSinceNudge` / `secondsSincePulse`: projectile-local seconds since the well last tugged
 *   someone / last pulsed (null before the first). A tug sends a ring from the pull edge into the core.
 * - `hitCount`: distinct enemies damaged so far; each new hit leaves a dark ripple on that unit.
 *
 * When the orb vanishes, `onExpire` leaves its specks behind (`effect_defs/lensedOrbSpecks.ts`) to fade out.
 *
 * The ProjectileRenderer scales every projectile visual by `radius / drawnRadius`. The pull band does not
 * scale with the hitbox, so everything here is drawn in world px times `drawnRadius / radius`, which the
 * renderer's scale cancels.
 */

import { Container, Graphics } from 'pixi.js';
import type { IProjectileDef } from './types';
import type { Projectile } from '../Projectile';
import { projectileFlightProgress } from '../projectileRadiusCurve';
import { GRAVITY_SPELL_CIRCLE_COLORS } from '../../spellCircles/spellCircles';
import { vortexPalette, type VortexPalette } from '../../effect_defs/gravitySpellCircle';
import { LENSED_ORB_LOOK, lensedOrbFrame, type LensedOrbLook } from './lensedOrb';
import { createLensedOrbSpecksEffect, paintLensedOrb } from '../../effect_defs/lensedOrbSpecks';

export const SINGULARITY_PROJECTILE_TYPE = 'singularity';

/** Everything the painter reads off the projectile. */
export interface SingularityPaintInputs {
    radius: number;
    pullReach: number;
    lifeFraction: number;
    secondsSinceNudge: number | null;
    secondsSincePulse: number | null;
    hitCount: number;
}

export function singularityPaintInputs(proj: Projectile): SingularityPaintInputs {
    const well = proj.gravityWell;
    return {
        radius: proj.radius,
        pullReach: well?.reachBeyondRadius ?? 0,
        lifeFraction: projectileFlightProgress(proj),
        secondsSinceNudge: well?.lastNudgeAt != null ? Math.max(0, proj.localTime - well.lastNudgeAt) : null,
        secondsSincePulse: well?.lastPulseAt != null ? Math.max(0, proj.localTime - well.lastPulseAt) : null,
        hitCount: proj.hitUnitIds.size,
    };
}

/** Starfall, the gravity spell circle's pair, so the orb matches the circle that made it. */
export const SINGULARITY_PALETTE: VortexPalette = vortexPalette(GRAVITY_SPELL_CIRCLE_COLORS.primary, GRAVITY_SPELL_CIRCLE_COLORS.secondary);
const PALETTE = SINGULARITY_PALETTE;

interface HitRipple {
    unitId: string;
    at: number;
}

/** Render-only bookkeeping kept on the visual between frames. */
interface SingularityVisual extends Container {
    __singularity?: { drawnRadius: number; body: Graphics; seenHits: Set<string>; ripples: HitRipple[] };
}

interface PaintArgs {
    look: LensedOrbLook;
    inputs: SingularityPaintInputs;
    worldX: number;
    worldY: number;
    time: number;
    /** World px to drawn px (cancels the renderer's scale). */
    k: number;
    /** Hit ripples as offsets from the orb (world px) with their age. */
    ripples: { x: number; y: number; age: number; unitRadius: number }[];
}

function paint(g: Graphics, a: PaintArgs): void {
    const { look, inputs, k } = a;
    const f = lensedOrbFrame(look, {
        worldX: a.worldX,
        worldY: a.worldY,
        radius: inputs.radius,
        pullRadius: inputs.radius + inputs.pullReach,
        time: a.time,
        pulseAge: inputs.secondsSinceNudge,
    });
    g.clear();
    paintLensedOrb(g, f, PALETTE, { k });
    for (const r of a.ripples) {
        const t = r.age / look.hitRippleSeconds;
        g.circle(r.x * k, r.y * k, r.unitRadius * (0.6 + t) * k);
        g.stroke({ color: PALETTE.void, width: 3 * (1 - t) * k, alpha: 1 - t });
    }
}

export const singularityDef: IProjectileDef = {
    createVisual(proj) {
        const root = new Container() as SingularityVisual;
        const body = new Graphics();
        root.addChild(body);
        root.__singularity = { drawnRadius: Math.max(1, proj.radius), body, seenHits: new Set(proj.hitUnitIds), ripples: [] };
        return root;
    },
    updateVisual(visual, proj, gameTime, getUnit) {
        const state = (visual as SingularityVisual).__singularity;
        if (!state) return;
        const look = LENSED_ORB_LOOK;
        for (const id of proj.hitUnitIds) {
            if (state.seenHits.has(id)) continue;
            state.seenHits.add(id);
            state.ripples.push({ unitId: id, at: gameTime });
        }
        state.ripples = state.ripples.filter((r) => gameTime - r.at < look.hitRippleSeconds);
        const ripples: PaintArgs['ripples'] = [];
        for (const r of state.ripples) {
            const unit = getUnit?.(r.unitId);
            if (!unit) continue;
            ripples.push({ x: unit.x - proj.x, y: unit.y - proj.y, age: Math.max(0, gameTime - r.at), unitRadius: unit.radius });
        }
        paint(state.body, {
            look,
            inputs: singularityPaintInputs(proj),
            worldX: proj.x,
            worldY: proj.y,
            time: gameTime,
            k: state.drawnRadius / Math.max(0.5, proj.radius),
            ripples,
        });
    },
    onExpire(proj, engine) {
        const reach = proj.gravityWell?.reachBeyondRadius ?? 0;
        engine.addEffect?.(
            createLensedOrbSpecksEffect({
                x: proj.x,
                y: proj.y,
                radius: proj.radius,
                pullRadius: proj.radius + reach,
                primaryColor: GRAVITY_SPELL_CIRCLE_COLORS.primary,
                secondaryColor: GRAVITY_SPELL_CIRCLE_COLORS.secondary,
            }),
        );
    },
};
