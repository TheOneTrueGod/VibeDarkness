/**
 * KinematicTravel: carry the caster along a list of waypoints over the behaviour's window by setting its position
 * each tick, on an easing curve, ending exactly on the last waypoint. Optional render-only hop height (a leap's arc,
 * a step's hop per segment, a glide's hover) and hooks for each waypoint passed, each tick moved and the landing.
 *
 * Unlike `Leap` (which flies through the knockback mechanism), this never uses forced movement, so it also moves
 * units that refuse knockback (`UnitTag.Structure`: crystals) and board pieces. It does not collide with terrain:
 * the caller picks waypoints that make sense (grid cells, formation slots). A way that leads through a wall needs
 * `overWalls`, or the engine's wall recovery throws the caster out and ends its cast.
 *
 * Payload (plain JSON, survives snapshots): the start point and the waypoints, resolved once when the window opens,
 * plus the cumulative lengths and progress markers. While it moves the caster it claims movement for the tick
 * (see "Self-displacement owns walking" in `abilities/AGENTS.md`). An interrupt snaps the caster onto the nearest
 * point of its path (start or a waypoint), so it is never left between cells.
 */

import type { Unit } from '../../game/units/Unit';
import type {
    CastBehaviour,
    CastBehaviourBaseContext,
    CastBehaviourInterruptContext,
    CastBehaviourRenderContext,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
} from '../castBehaviourTypes';
import {
    applyKinematicEase,
    cumulativeLengths,
    kinematicHopHeight,
    pointAlongPolyline,
    type KinematicEase,
    type KinematicHopProfile,
    type TravelPoint,
} from './kinematicTravelMath';

export interface KinematicTravelHop {
    /** Peak render height (px). */
    heightPx: number;
    profile: KinematicHopProfile;
}

/** A config value, or a callback read once when the window opens (the result is kept in the payload). */
type ResolvedAtSetup<T> = T | ((ctx: CastBehaviourBaseContext) => T);

export interface KinematicTravelConfig {
    /**
     * Points to pass through in order, the last being where the caster ends. Resolved once when the window opens;
     * the caster's position then is the start. Null or empty: no travel (hooks still see a landing on the spot).
     */
    waypoints: (ctx: CastBehaviourBaseContext) => readonly TravelPoint[] | null;
    /** Easing of the distance covered over the window. Default `easeInOutQuad`. */
    ease?: ResolvedAtSetup<KinematicEase>;
    /** Render-only height over the travel. Omitted or null: stays on the ground. */
    hop?: ResolvedAtSetup<KinematicTravelHop | null>;
    /** Over rock and walls, not in them (`Unit.claimFlight`). The last waypoint has to be on open ground. */
    overWalls?: boolean;
    /** Each tick the caster moved, after the move (VFX: sparks, afterimages). `heading` is a unit vector. */
    onMove?: (ctx: CastBehaviourTickContext, heading: TravelPoint, travelShare: number) => void;
    /** Once per waypoint reached (index into the waypoints, not counting the start), before `onLand` for the last. */
    onWaypoint?: (ctx: CastBehaviourTickContext, index: number, point: TravelPoint) => void;
    /** Once, on the window's last tick, after the caster is snapped onto the last waypoint. */
    onLand?: (ctx: CastBehaviourTickContext, landing: TravelPoint) => void;
}

/** Serialized with the cast. `points[0]` is the start; the rest are the waypoints. */
export interface KinematicTravelPayload {
    points: TravelPoint[];
    cumulative: number[];
    ease: KinematicEase;
    /** Resolved peak hop height (0: none) and its profile. */
    hopPx: number;
    hopProfile: KinematicHopProfile | null;
    /** Waypoints already reported to `onWaypoint` (count, counting from `points[1]`). */
    reached: number;
    landed: boolean;
}

function resolveAtSetup<T>(value: ResolvedAtSetup<T> | undefined, ctx: CastBehaviourBaseContext): T | undefined {
    return typeof value === 'function' ? (value as (c: CastBehaviourBaseContext) => T)(ctx) : value;
}

export function readKinematicTravelPayload(payload: unknown): KinematicTravelPayload | null {
    const p = payload as Partial<KinematicTravelPayload> | null | undefined;
    return p && Array.isArray(p.points) && Array.isArray(p.cumulative) ? (p as KinematicTravelPayload) : null;
}

export class KinematicTravelBehaviour implements CastBehaviour {
    constructor(private readonly config: KinematicTravelConfig) {}

    onSetup(ctx: CastBehaviourSetupContext): void {
        const start = { x: ctx.caster.x, y: ctx.caster.y };
        const waypoints = (this.config.waypoints(ctx) ?? []).map((p) => ({ x: p.x, y: p.y }));
        const points = [start, ...waypoints];
        const hop = resolveAtSetup(this.config.hop, ctx) ?? null;
        const payload: KinematicTravelPayload = {
            points,
            cumulative: cumulativeLengths(points),
            ease: resolveAtSetup(this.config.ease, ctx) ?? 'easeInOutQuad',
            hopPx: hop?.heightPx ?? 0,
            hopProfile: hop?.profile ?? null,
            reached: 0,
            landed: false,
        };
        ctx.setBehaviourPayload(payload);
    }

    onTick(ctx: CastBehaviourTickContext): void {
        const payload = readKinematicTravelPayload(ctx.behaviourPayload);
        if (!payload || payload.landed) return;
        const { points, cumulative } = payload;
        const total = cumulative[cumulative.length - 1] ?? 0;
        const caster = ctx.caster;

        if (total > 0) {
            const share = ctx.isLastTick ? 1 : applyKinematicEase(payload.ease, ctx.windowProgress);
            const pos = ctx.isLastTick
                ? { ...points[points.length - 1]!, segment: points.length - 2, segmentT: 1 }
                : pointAlongPolyline(points, cumulative, share * total);
            const dx = pos.x - caster.x;
            const dy = pos.y - caster.y;
            const step = Math.hypot(dx, dy);
            // Own the tick while sliding (ends a walk queued before the cast; see abilities/AGENTS.md).
            if (this.config.overWalls && !ctx.isLastTick) caster.claimFlight();
            else caster.claimAbilityMovement();
            if (step > 0) {
                caster.invalidateMovementPath();
                caster.moveUnit(pos.x, pos.y, step);
                // moveUnit walks a straight line; land exactly on the curve (no float drift).
                caster.x = pos.x;
                caster.y = pos.y;
                this.config.onMove?.(ctx, { x: dx / step, y: dy / step }, share);
            }
            this.reportWaypoints(ctx, payload, share * total);
        }

        if (ctx.isLastTick) {
            const landing = points[points.length - 1]!;
            caster.x = landing.x;
            caster.y = landing.y;
            this.reportWaypoints(ctx, payload, Infinity);
            payload.landed = true;
            ctx.setBehaviourPayload(payload);
            this.config.onLand?.(ctx, { x: landing.x, y: landing.y });
        }
    }

    /** Fire `onWaypoint` for every waypoint at or behind `distance` not reported yet. */
    private reportWaypoints(ctx: CastBehaviourTickContext, payload: KinematicTravelPayload, distance: number): void {
        const waypointCount = payload.points.length - 1;
        let changed = false;
        while (payload.reached < waypointCount && payload.cumulative[payload.reached + 1]! <= distance + 1e-6) {
            payload.reached++;
            changed = true;
            const p = payload.points[payload.reached]!;
            this.config.onWaypoint?.(ctx, payload.reached - 1, { x: p.x, y: p.y });
        }
        if (changed) ctx.setBehaviourPayload(payload);
    }

    /** Cut short: stand on the nearest point of the path (start or a waypoint), never between cells. */
    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        const payload = readKinematicTravelPayload(ctx.behaviourPayload);
        if (!payload || payload.landed) return;
        snapToNearestPoint(ctx.caster, payload.points);
        payload.landed = true;
        ctx.setBehaviourPayload(payload);
    }

    getCasterRenderOffset(ctx: CastBehaviourRenderContext): { x: number; y: number } | null {
        const payload = readKinematicTravelPayload(ctx.behaviourPayload);
        const profile = payload?.hopProfile;
        if (!payload || !profile || payload.hopPx === 0) return null;
        const total = payload.cumulative[payload.cumulative.length - 1] ?? 0;
        const share = applyKinematicEase(payload.ease, ctx.windowProgress);
        const seg = total > 0 ? pointAlongPolyline(payload.points, payload.cumulative, share * total) : undefined;
        const h = kinematicHopHeight(profile, payload.hopPx, share, seg);
        return h > 0 ? { x: 0, y: -h } : null;
    }
}

function snapToNearestPoint(unit: Unit, points: readonly TravelPoint[]): void {
    let best = points[0];
    let bestD = Infinity;
    for (const p of points) {
        const d = (p.x - unit.x) ** 2 + (p.y - unit.y) ** 2;
        if (d < bestD) {
            bestD = d;
            best = p;
        }
    }
    if (!best) return;
    unit.x = best.x;
    unit.y = best.y;
}

export function KinematicTravel(config: KinematicTravelConfig): KinematicTravelBehaviour {
    return new KinematicTravelBehaviour(config);
}
