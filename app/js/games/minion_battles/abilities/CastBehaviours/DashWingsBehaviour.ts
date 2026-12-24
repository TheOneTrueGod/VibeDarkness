/**
 * DashWingsBehaviour - two "wings" beside a moving caster that slide enemies along with it (Swift Dash).
 *
 * Put it on the same window as the caster's movement (usually a `Dash`), listed after it so the wings use
 * that tick's movement. Every tick:
 *  1. The caster's movement this tick is read from its position at the previous tick (kept in the payload).
 *     A tick on which the caster does not move does nothing.
 *  2. Two wings sit either side of the caster, lined up with that movement: rectangles `lengthBodyLengths`
 *     long (along the heading, centred on the caster) and `widthBodyLengths` wide, each touching the
 *     caster's edge ({@link dashWingRects}).
 *  3. Every enemy overlapping a wing is slid along the heading by `slideFraction` of the caster's movement
 *     this tick. A unit in both wings slides once.
 *
 * Direct and stateless between ticks: a unit slides only while a wing is on it, so `slideFraction` below 1
 * lets it drift back along the wing and fall off the trailing end. Every slide is a one-tick nudge
 * (`applyNudgeToUnit`): it never interrupts the unit's cast or clears its walk, it is clamped to terrain,
 * and units immune to forced movement ignore it. Deterministic: units are slid in id order.
 */

import type { Unit } from '../../game/units/Unit';
import { FIXED_DT } from '../../game/gameConstants';
import { HOSTILE_HIT_RULE, canHit } from '../../game/hitRule';
import { applyNudgeToUnit, clampNudgeVectorToTerrain } from '../../game/units/unitNudge';
import { orientedRectAt, unitOverlapsOrientedRect, type OrientedRect } from '../../hitboxes/OrientedRectHitbox';
import type { CastBehaviour, CastBehaviourSetupContext, CastBehaviourTickContext } from '../castBehaviourTypes';

export interface DashWingsOptions {
    /** Wing length along the heading, in caster body lengths (diameters); centred on the caster. */
    lengthBodyLengths: number;
    /** Wing width across the heading, in caster body lengths. */
    widthBodyLengths: number;
    /** Each tick an enemy in a wing slides this share of the caster's movement that tick. */
    slideFraction: number;
    filter: 'enemy';
}

/** Caster movement (px) below which a tick counts as standing still. */
const MIN_CASTER_MOVE_PX = 1e-3;
/** Slides shorter than this (px) are skipped. */
const MIN_SLIDE_PX = 1e-3;

interface DashWingsPayload {
    lastX: number;
    lastY: number;
}

/** The left and right wings of `caster` heading along the unit vector (headingX, headingY). */
export function dashWingRects(
    caster: Pick<Unit, 'x' | 'y' | 'radius'>,
    headingX: number,
    headingY: number,
    opts: Pick<DashWingsOptions, 'lengthBodyLengths' | 'widthBodyLengths'>,
): [OrientedRect, OrientedRect] {
    const body = 2 * caster.radius;
    const length = opts.lengthBodyLengths * body;
    const width = opts.widthBodyLengths * body;
    const offset = caster.radius + width / 2;
    const wing = (side: 1 | -1): OrientedRect => {
        // Across the heading (screen space, y down): heading (1,0) -> (0,1).
        const cx = caster.x - headingY * offset * side;
        const cy = caster.y + headingX * offset * side;
        return orientedRectAt({ x: cx, y: cy }, { x: cx + headingX, y: cy + headingY }, length, width, 0);
    };
    return [wing(-1), wing(1)];
}

export class DashWingsBehaviour implements CastBehaviour {
    constructor(readonly opts: DashWingsOptions) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        ctx.setBehaviourPayload({ lastX: ctx.caster.x, lastY: ctx.caster.y } satisfies DashWingsPayload);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const caster = ctx.caster;
        const last = (ctx.behaviourPayload as DashWingsPayload | undefined) ?? { lastX: caster.x, lastY: caster.y };
        const dx = caster.x - last.lastX;
        const dy = caster.y - last.lastY;
        ctx.setBehaviourPayload({ lastX: caster.x, lastY: caster.y } satisfies DashWingsPayload);
        const moved = Math.hypot(dx, dy);
        if (moved <= MIN_CASTER_MOVE_PX) return;

        const headingX = dx / moved;
        const headingY = dy / moved;
        const slide = moved * this.opts.slideFraction;
        if (slide <= MIN_SLIDE_PX) return;
        const wings = dashWingRects(caster, headingX, headingY, this.opts);
        const terrainManager = ctx.engine.terrainManager ?? null;

        const inWings = ctx.engine.units
            .filter((unit) =>
                unit.id !== caster.id
                && unit.active
                && unit.isAlive()
                && !unit.isUntargetable()
                && canHit(HOSTILE_HIT_RULE, caster.teamId, unit)
                && wings.some((wing) => unitOverlapsOrientedRect(wing, unit)))
            .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

        // One tick of the victim's clock, so the whole slide lands at any battle speed.
        const nudgeSeconds = FIXED_DT * (ctx.engine.timeManager?.basePace ?? 1);
        for (const unit of inWings) {
            const vector = clampNudgeVectorToTerrain(unit, { x: headingX * slide, y: headingY * slide }, terrainManager, null);
            if (Math.hypot(vector.x, vector.y) <= MIN_SLIDE_PX) continue;
            applyNudgeToUnit(unit, vector, nudgeSeconds, ctx.engine.gameTime);
        }
    }
}

export function DashWings(opts: DashWingsOptions): DashWingsBehaviour {
    return new DashWingsBehaviour(opts);
}
