/**
 * TowBehaviour — pulls nearby units along behind a moving caster (Swift Dash's tow).
 *
 * Put it on the same window as the caster's movement (usually a `Dash`), listed after it so the tow
 * follows the movement of the same tick (listed before, it lags one tick). Every tick:
 *  1. The caster's movement this tick is read from its position at the previous tick, kept in the
 *     payload. The behaviour never reaches into the movement behaviour.
 *  2. Units in reach join the towed set: a `CircleHitbox` round the caster whose radius is
 *     `caster.radius + reach`, so a unit joins when its edge comes within `reach` of the caster's edge
 *     (`reach = reachBodyLengths * caster diameter`). A unit stays towed until the window ends.
 *  3. Each towed unit moves toward a slot just behind the caster
 *     (`caster - heading * (caster.radius + unit.radius + SLOT_GAP_PX)`) by up to `followFraction` of the
 *     caster's movement this tick.
 *
 * Every move is a one-tick nudge (`applyNudgeToUnit`): it never interrupts the unit's cast or clears its
 * walk, it is clamped to terrain, and units immune to forced movement ignore it. A tick on which the
 * caster does not move tows nobody. Everyone is released when the window ends or the cast is cut.
 *
 * Deterministic: the towed set is unit ids sorted by id, in a JSON-friendly payload.
 *
 * Usage (on the dash's interval):
 *   castBehaviours: [
 *       { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.Dash().withMaxDistance(140) },
 *       { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.Tow({ reachBodyLengths: 1.25, followFraction: 0.5, filter: 'enemy' }) },
 *   ]
 */

import type { Unit } from '../../game/units/Unit';
import { FIXED_DT } from '../../game/gameConstants';
import { applyNudgeToUnit, clampNudgeVectorToTerrain } from '../../game/units/unitNudge';
import { CircleHitbox } from '../../hitboxes/CircleHitbox';
import { HOSTILE_HIT_RULE } from '../../game/hitRule';
import type {
    CastBehaviour,
    CastBehaviourInterruptContext,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
} from '../castBehaviourTypes';

export interface TowOptions {
    /** Edge-to-edge reach as a multiple of the caster's body length (diameter). */
    reachBodyLengths: number;
    /** Each tick a towed unit moves toward its slot by up to this share of the caster's movement that tick. */
    followFraction: number;
    filter: 'enemy';
}

/** Gap (px) between the caster's edge and a towed unit's edge at its slot. */
export const TOW_SLOT_GAP_PX = 4;
/** Caster movement (px) below which a tick counts as standing still (no tow). */
const TOW_MIN_CASTER_MOVE_PX = 1e-3;
/** Tow steps shorter than this (px) are skipped. */
const TOW_MIN_STEP_PX = 1e-3;

/** JSON-friendly tow state kept in the behaviour payload. */
export interface TowPayload {
    /** Caster position at the end of the previous tick (or at setup). */
    lastX: number;
    lastY: number;
    /** Towed unit ids, sorted. Emptied on release. */
    towedIds: string[];
    /** True once the tow has let go (window end or interrupt). */
    released?: boolean;
}

function readPayload(raw: unknown): TowPayload | null {
    const p = raw as Partial<TowPayload> | null | undefined;
    if (!p || typeof p.lastX !== 'number' || typeof p.lastY !== 'number' || !Array.isArray(p.towedIds)) return null;
    return p as TowPayload;
}

/** Edge-to-edge tow reach (px) for a caster: `reachBodyLengths` caster diameters. */
export function towReachPx(caster: Pick<Unit, 'radius'>, reachBodyLengths: number): number {
    return reachBodyLengths * 2 * caster.radius;
}

/** Slot a towed unit is pulled toward: just behind the caster along `heading` (a unit vector). */
export function towSlot(
    caster: Pick<Unit, 'x' | 'y' | 'radius'>,
    unit: Pick<Unit, 'radius'>,
    headingX: number,
    headingY: number,
): { x: number; y: number } {
    const back = caster.radius + unit.radius + TOW_SLOT_GAP_PX;
    return { x: caster.x - headingX * back, y: caster.y - headingY * back };
}

export class TowBehaviour implements CastBehaviour {
    constructor(private readonly opts: TowOptions) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        ctx.setBehaviourPayload({ lastX: ctx.caster.x, lastY: ctx.caster.y, towedIds: [] } satisfies TowPayload);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const caster = ctx.caster;
        let payload = readPayload(ctx.behaviourPayload);
        if (!payload) {
            // No setup ran (hand-built contexts): start from here, so this tick sees no movement.
            payload = { lastX: caster.x, lastY: caster.y, towedIds: [] };
        }
        if (payload.released) return;

        const dx = caster.x - payload.lastX;
        const dy = caster.y - payload.lastY;
        const moved = Math.hypot(dx, dy);
        payload.lastX = caster.x;
        payload.lastY = caster.y;

        this.collectTowed(ctx, payload);
        if (moved > TOW_MIN_CASTER_MOVE_PX) this.towStep(ctx, payload, dx / moved, dy / moved, moved);

        if (ctx.isLastTick) this.release(payload);
        ctx.setBehaviourPayload(payload);
    }

    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        const payload = readPayload(ctx.behaviourPayload);
        if (!payload) return;
        this.release(payload);
        ctx.setBehaviourPayload(payload);
    }

    /** Adds every unit in reach to the towed set (kept sorted by id). */
    private collectTowed(ctx: CastBehaviourTickContext, payload: TowPayload): void {
        const caster = ctx.caster;
        const range = caster.radius + towReachPx(caster, this.opts.reachBodyLengths);
        const found = CircleHitbox.getUnitsInHitbox(ctx.engine, caster, caster.x, caster.y, range, HOSTILE_HIT_RULE);
        let added = false;
        for (const unit of found) {
            if (payload.towedIds.includes(unit.id)) continue;
            payload.towedIds.push(unit.id);
            added = true;
        }
        if (added) payload.towedIds.sort();
    }

    /** One tick of following: each towed unit is nudged toward its slot behind the caster. */
    private towStep(
        ctx: CastBehaviourTickContext,
        payload: TowPayload,
        headingX: number,
        headingY: number,
        casterMove: number,
    ): void {
        const maxStep = casterMove * this.opts.followFraction;
        if (maxStep <= TOW_MIN_STEP_PX) return;
        const terrainManager = ctx.engine.terrainManager ?? null;
        // One tick of the victim's clock, so the whole push lands at any battle speed.
        const nudgeSeconds = FIXED_DT * (ctx.engine.timeManager?.basePace ?? 1);
        for (const id of payload.towedIds) {
            const unit = ctx.engine.getUnit(id);
            if (!unit || !unit.active || !unit.isAlive()) continue;
            const slot = towSlot(ctx.caster, unit, headingX, headingY);
            const toX = slot.x - unit.x;
            const toY = slot.y - unit.y;
            const dist = Math.hypot(toX, toY);
            if (dist <= TOW_MIN_STEP_PX) continue;
            const step = Math.min(dist, maxStep);
            const vector = clampNudgeVectorToTerrain(
                unit,
                { x: (toX / dist) * step, y: (toY / dist) * step },
                terrainManager,
                null,
            );
            if (Math.hypot(vector.x, vector.y) <= TOW_MIN_STEP_PX) continue;
            applyNudgeToUnit(unit, vector, nudgeSeconds, ctx.engine.gameTime);
        }
    }

    private release(payload: TowPayload): void {
        payload.towedIds = [];
        payload.released = true;
    }
}

export function Tow(opts: TowOptions): TowBehaviour {
    return new TowBehaviour(opts);
}

/** Towed unit ids of an in-flight Tow window (for previews and tests), or null before it opens. */
export function readTowedUnitIds(behaviourPayload: unknown): readonly string[] | null {
    return readPayload(behaviourPayload)?.towedIds ?? null;
}
