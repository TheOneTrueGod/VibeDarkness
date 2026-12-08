import type {
    CastBehaviour,
    CastBehaviourInterruptContext,
    CastBehaviourSetupContext,
    CastBehaviourTickContext,
} from '../castBehaviourTypes';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type { ResolvedTarget } from '../../game/types';
import {
    Projectile,
    type ProjectileHitPolicy,
    type ProjectileStation,
    type ProjectileTerrainClear,
} from '../../game/projectiles/Projectile';
import type { TerrainClearSpec } from '../../game/terrainEffects/terrainClearing';
import { clampToMaxRange } from '../previewHelpers';
import { getDirectionFromTo, getPixelTargetPosition } from '../targetHelpers';
import { findMeleeAimPixelInTargets } from '../targeting';
import type { TerrainType } from '../../terrain/TerrainType';
import type { ProjectileModifierId } from '../../game/projectiles/ProjectileTravelModifiers';
import type { SpriteProjectileConfig } from '../../game/projectiles/projectile_defs';
import type { ProjectileParticleTrailDef } from '../../game/effects/projectileParticleTrails';
import type { Unit } from '../../game/units/Unit';
import type { HitRule } from '../../game/hitRule';
import {
    DEFAULT_MAX_CURVE_LAUNCH_DEG,
    curveLaunchAngleDeg,
    type CurveAngleStop,
    retreatAim,
    solveCurveToPoint,
} from '../../game/projectiles/projectileCurve';
import type { ProjectileRadiusOverFlight } from '../../game/projectiles/projectileRadiusCurve';
import type { ProjectileGravityWell } from '../../game/projectiles/projectileGravityWell';

type DamageResolver = (ctx: CastBehaviourSetupContext) => number;
type Point = { x: number; y: number };

/** Resolved `withCurveToAim` options. */
interface CurveToAimOptions {
    launchAngleDeg: number;
    travel: 'toAim' | 'loop';
    overshootPx: number;
    /** When set, the launch angle is solved per throw so the arc to the aim is this long. */
    arcLengthPx?: number;
    maxLaunchAngleDeg: number;
    /** When set, the launch angle is read off these distance / angle stops (wins over `arcLengthPx`). */
    launchAngleByChord?: readonly CurveAngleStop[];
    /**
     * The curve is solved through a point this far short of the aim (px), so a pair can meet before the
     * cursor. A function receives the aim's straight-line distance. The launch angle still uses the aim.
     */
    meetShortOfAimPx?: number | ((chordPx: number) => number);
}

interface CurvedFlight {
    dirX: number;
    dirY: number;
    travelDistance: number;
    turnRate: number;
}

/** Plain JSON so it survives cast snapshots. Only written when the launch is held. */
interface ProjectileLaunchPayload {
    /** Every held lane, centre lane first. */
    projectileIds?: string[];
    /** Snapshots from before lanes held a single projectile here. */
    projectileId?: string;
    /** Unit direction the projectile is released along. */
    dirX?: number;
    dirY?: number;
}

function resolveLaunchTarget(ctx: CastBehaviourSetupContext): { x: number; y: number } | null {
    // Prefer trailing aim pixel so AoE lock-on unit entries do not redirect the projectile.
    const aimPixel = findMeleeAimPixelInTargets(ctx.allTargets);
    if (aimPixel) return aimPixel;

    const t: ResolvedTarget | undefined = ctx.target;
    if (t?.type === 'pixel' && t.position) return t.position;
    if (t?.type === 'unit' && t.unitId) {
        const unit = ctx.engine.getUnit(t.unitId);
        return unit ? { x: unit.x, y: unit.y } : null;
    }
    return getPixelTargetPosition(ctx.allTargets, 0);
}

function findProjectile(engine: AbilityEngineContext, id: string): Projectile | undefined {
    return engine.projectiles?.find((p) => p.id === id);
}

function heldIdsOf(payload: ProjectileLaunchPayload | undefined): string[] {
    if (payload?.projectileIds) return payload.projectileIds;
    return payload?.projectileId ? [payload.projectileId] : [];
}

/**
 * Lane origins for {@link ProjectileLaunchBehaviour.withLanes}: `count` points in a line through
 * `origin`, `spacing` px apart, across the unit direction `dir`. The centre lane comes first, then
 * alternating sides (left of travel first).
 */
export function parallelLaneOrigins(origin: Point, dir: Point, count: number, spacing: number): Point[] {
    const len = Math.hypot(dir.x, dir.y) || 1;
    const perpX = -dir.y / len;
    const perpY = dir.x / len;
    const out: Point[] = [{ x: origin.x, y: origin.y }];
    for (let i = 1; out.length < count; i++) {
        out.push({ x: origin.x - perpX * spacing * i, y: origin.y - perpY * spacing * i });
        if (out.length < count) out.push({ x: origin.x + perpX * spacing * i, y: origin.y + perpY * spacing * i });
    }
    return out;
}

/**
 * Fires a projectile when its timing window opens (onSetup).
 * Pair with `ability.onProjectileExpired` or `abilityEvents[ON_PROJECTILE_EXPIRED]` for
 * impact / AoE effects at max range or on hit.
 *
 * By default the projectile flies from the caster toward the target. `withOrigin`, `withDirection`
 * and `withHold` change where it starts, which way it flies, and whether it waits for release.
 */
export class ProjectileLaunchBehaviour implements CastBehaviour {
    readonly handlesOnProjectileHit = true as const;
    private speed: number = 400;
    private radius: number = 5;
    private projectileType: string = 'default';
    /** When set, hits and expiry belong to this ability instead of the cast that launched it. */
    private sourceAbilityId: string | null = null;
    private spriteConfig?: SpriteProjectileConfig;
    private particleTrail?: ProjectileParticleTrailDef;
    private aimOffsetDeg = 0;
    private randomSpreadDeg = 0;
    private maxRange: number = 200;
    private baseDamage: number = 0;
    private resolveDamage: DamageResolver | null = null;
    private pierce: number = 0;
    /** When set, replaces `pierce` as the projectile's hit policy (damaging hits, overflow, knockback). */
    private hitPolicy?: ProjectileHitPolicy;
    private passThroughEnemies: boolean = false;
    private modifiers: ProjectileModifierId[] = [];
    private collidesWithTerrain: TerrainType[] = [];
    private terrainClear?: ProjectileTerrainClear;
    private travelFullRange: boolean = false;
    private arcHeight?: number;
    private rotationSpeed?: number;
    private trailColor?: number;
    private hitRule?: HitRule;
    private originFn: ((ctx: CastBehaviourSetupContext) => Point) | null = null;
    /** When set, each projectile starts this many caster radii out from its origin, along its own flight direction. */
    private spawnOffsetCasterRadii = 0;
    private directionFn: ((ctx: CastBehaviourSetupContext) => Point | null) | null = null;
    private emerge: {
        select: (ctx: CastBehaviourSetupContext) => Unit[];
        onEmerge?: (ctx: CastBehaviourSetupContext, host: Unit) => void;
    } | null = null;
    private hold: { onCancelled?: (ctx: CastBehaviourInterruptContext, projectile: Projectile) => void } | null = null;
    private curve: CurveToAimOptions | null = null;
    private station: ProjectileStation | null = null;
    private radiusOverFlight: ProjectileRadiusOverFlight | null = null;
    private gravityWell: ProjectileGravityWell | null = null;
    private lanesFn: ((ctx: CastBehaviourSetupContext, origin: Point, dir: Point) => Point[]) | null = null;

    withSpeed(speed: number): this {
        this.speed = speed;
        return this;
    }

    withRadius(radius: number): this {
        this.radius = radius;
        return this;
    }

    withProjectileType(type: string): this {
        this.projectileType = type;
        return this;
    }

    /**
     * Report the projectile as belonging to another ability, so that ability's hit events and
     * `onProjectileExpired` run (a dash that throws a charged rock). The holding cast stays the launcher.
     */
    withSourceAbilityId(abilityId: string): this {
        this.sourceAbilityId = abilityId;
        return this;
    }

    withSpriteConfig(config: SpriteProjectileConfig): this {
        this.projectileType = 'sprite_projectile';
        this.spriteConfig = config;
        return this;
    }

    /**
     * Rotate the aim by this many degrees (positive = clockwise on screen). Several launches with spread
     * offsets on one interval make a shotgun fan. Applies to both target and fixed aims.
     */
    withAimOffset(deg: number): this {
        this.aimOffsetDeg = deg;
        return this;
    }

    /**
     * Rotate the aim by a random angle in [-halfAngleDeg, +halfAngleDeg] each launch, rolled from the
     * engine's seeded RNG (deterministic across clients). Stacks with `withAimOffset`. Several launches
     * staggered across a window (numeric `timingStart` offsets) make a spray, e.g. Fling Thorns.
     */
    withRandomAimSpread(halfAngleDeg: number): this {
        this.randomSpreadDeg = halfAngleDeg;
        return this;
    }

    /** Render-only particles shed in flight (see `ProjectileParticleTrailDef` and its presets). */
    withParticleTrail(trail: ProjectileParticleTrailDef): this {
        this.particleTrail = trail;
        return this;
    }

    withMaxRange(range: number): this {
        this.maxRange = range;
        return this;
    }

    /** Flat damage on direct contact. Ignored when `withResolveDamage` is set. */
    withBaseDamage(damage: number): this {
        this.baseDamage = damage;
        return this;
    }

    /** Runtime damage (research, modifiers, etc.). Takes precedence over `withBaseDamage`. */
    withResolveDamage(fn: DamageResolver): this {
        this.resolveDamage = fn;
        return this;
    }

    withPierce(pierce: number): this {
        this.pierce = pierce;
        return this;
    }

    /** Hit policy forwarded to the spawned Projectile. Takes precedence over `withPierce`. */
    withHitPolicy(policy: ProjectileHitPolicy): this {
        this.hitPolicy = policy;
        return this;
    }

    /**
     * When the projectile reaches its travel end (the aim, or `withMaxRange` when the aim is farther),
     * it stays there and pulses damage, then expires. See `ProjectileStation`. The arrival collision
     * still runs at the flight radius before the stay grows it.
     */
    withStation(station: ProjectileStation): this {
        this.station = station;
        return this;
    }

    /**
     * The hit radius changes linearly over the flight, from `startRadius` at launch to `endRadius` at the
     * end of its range (see `projectileRadiusCurve.ts`). Replaces `withRadius`.
     */
    withRadiusOverFlight(startRadius: number, endRadius: number): this {
        this.radiusOverFlight = { startRadius, endRadius };
        this.radius = startRadius;
        return this;
    }

    /**
     * The projectile tugs nearby units toward its centre as it flies, a limited number of times each with
     * a falloff (see `projectileGravityWell.ts`). Pulls whoever the projectile may hit (its hit rule).
     */
    withGravityWell(well: ProjectileGravityWell): this {
        this.gravityWell = { ...well, nudgeDistances: [...well.nudgeDistances] };
        return this;
    }

    /** Trail colour for projectile types that draw one (e.g. the burrowing projectile's dirt). */
    withTrailColor(color: number): this {
        this.trailColor = color;
        return this;
    }

    /** Who the projectile may hit (default `hostile`). Forwarded to the spawned Projectile; Wild attacks pass `allExceptKin`. */
    withHitRule(rule: HitRule): this {
        this.hitRule = rule;
        return this;
    }

    withPassThroughEnemies(): this {
        this.passThroughEnemies = true;
        return this;
    }

    /** Travel modifiers (e.g. `'stopsAtWalls'`, stonephase) forwarded to the spawned Projectile. */
    withModifiers(modifiers: ProjectileModifierId[]): this {
        this.modifiers = modifiers;
        return this;
    }

    /**
     * Terrain types the projectile collides with and stops at (e.g. `[TerrainType.Rock]`), expiring
     * like `stopsAtWalls` does. Travel modifiers that traverse a type (stonephase) still pass over it.
     */
    withCollidesWithTerrain(types: TerrainType[]): this {
        this.collidesWithTerrain = [...types];
        return this;
    }

    /**
     * Erases ground/air effects matching `spec` from the tiles the projectile flies over, forwarded to the
     * spawned Projectile. `sweepWidth` (px) defaults to the projectile's radius.
     */
    withTerrainClear(spec: TerrainClearSpec, opts?: { sweepWidth?: number }): this {
        this.terrainClear = { spec, ...(opts?.sweepWidth !== undefined ? { sweepWidth: opts.sweepWidth } : {}) };
        return this;
    }

    withTravelFullRange(): this {
        this.travelFullRange = true;
        return this;
    }

    /** Render-only arc apex height (px) forwarded to the spawned Projectile. */
    withArcHeight(height: number): this {
        this.arcHeight = height;
        return this;
    }

    /** Render-only spin speed (degrees/sec) forwarded to the spawned Projectile. */
    withRotationSpeed(degreesPerSecond: number): this {
        this.rotationSpeed = degreesPerSecond;
        return this;
    }

    /**
     * Fly a constant-turn arc through the aim point instead of a straight line (`Projectile.turnRate`,
     * solved by `solveCurveToPoint`). The aim point is the target clamped to `withMaxRange` (with
     * `withDirection`, the point `maxRange` along that direction).
     *
     * - `launchAngleDeg`: how far off the straight line the projectile leaves. **Positive =
     *   counter-clockwise on screen** (to the left, facing the aim), so it bends clockwise back onto the
     *   line. This is the opposite sign to `withAimOffset`. 90 makes the throw line the circle's diameter.
     * - `travel: 'toAim'` (default): range = arc length to the aim + `overshootPx` (default 0), flying on
     *   round the same circle past the aim. `'loop'`: one full circle back to the launch point, ending a
     *   projectile radius short of it. Replaces `withTravelFullRange`.
     *
     * - `arcLengthPx` (optional, `'toAim'` only): fix the flight instead of the angle. The launch angle is
     *   solved per throw (`launchAngleForArcLength`) so the arc to the aim is this long: a closer aim leaves
     *   wider and bulges further out, so every throw takes about the same time. `launchAngleDeg` is then the
     *   narrowest angle (and gives the side), and `maxLaunchAngleDeg` (default 135) the widest.
     *   Preview with `curveLaunchAngleDeg` so the drawn curve matches.
     * - `launchAngleByChord` (optional, `'toAim'` only; wins over `arcLengthPx`): the launch angle by aim
     *   distance, as `{ chordPx, deg }` stops (linear between, flat past the ends). Use it to say exactly
     *   where the curve opens past 90 degrees and starts out backwards. `launchAngleDeg` gives the side.
     *
     * Composes with `withAimOffset` / `withRandomAimSpread` (the whole curve turns with the aim), with
     * `withPierce` / `withHitPolicy` / `withPassThroughEnemies`, `withHold` and `withEmergeFrom`.
     * Draw the matching preview with `drawCurvedShotPreview` (`abilities/curvedShotPreview.ts`).
     */
    withCurveToAim(opts: {
        launchAngleDeg: number;
        travel?: 'toAim' | 'loop';
        overshootPx?: number;
        arcLengthPx?: number;
        maxLaunchAngleDeg?: number;
        launchAngleByChord?: readonly CurveAngleStop[];
        /** Pull the curve's meeting point this far back toward the caster. The launch angle still uses the aim. */
        meetShortOfAimPx?: number | ((chordPx: number) => number);
    }): this {
        this.curve = {
            launchAngleDeg: opts.launchAngleDeg,
            travel: opts.travel ?? 'toAim',
            overshootPx: opts.overshootPx ?? 0,
            ...(opts.arcLengthPx !== undefined ? { arcLengthPx: opts.arcLengthPx } : {}),
            maxLaunchAngleDeg: opts.maxLaunchAngleDeg ?? DEFAULT_MAX_CURVE_LAUNCH_DEG,
            ...(opts.launchAngleByChord ? { launchAngleByChord: opts.launchAngleByChord } : {}),
            ...(opts.meetShortOfAimPx !== undefined ? { meetShortOfAimPx: opts.meetShortOfAimPx } : {}),
        };
        return this;
    }

    /** Launch direction, range and turn rate of the curved flight from `origin` through `aim`. */
    private resolveCurvedFlight(curve: CurveToAimOptions, origin: Point, aim: Point): CurvedFlight {
        const chord = Math.hypot(aim.x - origin.x, aim.y - origin.y);
        const shortfall = typeof curve.meetShortOfAimPx === 'function'
            ? curve.meetShortOfAimPx(chord)
            : (curve.meetShortOfAimPx ?? 0);
        // The angle follows the aim the player chose. The arc is solved through the point short of it.
        const meet = retreatAim(origin, aim, shortfall);
        const deg = curveLaunchAngleDeg(curve, chord);
        const sol = solveCurveToPoint(origin, meet, (deg * Math.PI) / 180, this.speed);
        const travelDistance = curve.travel === 'loop'
            ? Math.max(0, sol.loopLength - this.radius)
            : sol.arcLength + curve.overshootPx;
        return { dirX: sol.dirX, dirY: sol.dirY, travelDistance, turnRate: sol.turnRate };
    }

    /** Spawn point of the projectile. Default: the caster's position. */
    withOrigin(fn: (ctx: CastBehaviourSetupContext) => Point): this {
        this.originFn = fn;
        return this;
    }

    /**
     * Spawns each projectile `radii` caster radii out from its origin, along its own (post aim-offset)
     * flight direction: 1 puts it on the edge of the caster's circle, so a fan leaves the body's rim
     * instead of its centre. Without `withTravelFullRange` the flight is shortened by the same amount, so
     * it still ends at the aim point. Straight flights only (ignored with `withCurveToAim` / `withEmergeFrom`).
     */
    withSpawnAtCasterEdge(radii: number = 1): this {
        this.spawnOffsetCasterRadii = radii;
        return this;
    }

    /**
     * Fixed unit direction for the projectile. Replaces aiming at the target: the projectile flies
     * `maxRange` along it. Returning null (or a zero vector) skips the launch.
     * Default: toward the target.
     */
    withDirection(fn: (ctx: CastBehaviourSetupContext) => Point | null): this {
        this.directionFn = fn;
        return this;
    }

    /**
     * Holds the projectile at its origin (not moving, not colliding) until the window's last tick,
     * when it is released along its direction. If the cast is interrupted while it is held, the
     * projectile is cancelled and `onCancelled` runs, so the ability can settle what it left behind.
     */
    withHold(opts?: { onCancelled?: (ctx: CastBehaviourInterruptContext, projectile: Projectile) => void }): this {
        this.hold = { onCancelled: opts?.onCancelled };
        return this;
    }

    /**
     * Fires one projectile per lane origin `fn` returns, all flying parallel along the launch
     * direction with the same stats (each keeps its own hit budget). When more than one lane fires
     * they share a hit group, so the volley strikes each unit at most once. `fn` receives the
     * launch's origin and unit direction; return `[origin]` for a single shot, and leave out lanes
     * that should not fire (e.g. inside a wall). {@link parallelLaneOrigins} builds a side-by-side line.
     * Held launches hold and release every lane together. Not supported with `withEmergeFrom`.
     */
    withLanes(fn: (ctx: CastBehaviourSetupContext, origin: Point, dir: Point) => Point[]): this {
        this.lanesFn = fn;
        return this;
    }

    /**
     * Launches one projectile out of each unit `select` returns (in that order) instead of one from
     * the caster. Each starts at its host and flies host -> launch target, clamped to `maxRange` from
     * the host. The host is pre-marked in `hitUnitIds`, so the flight never hits the unit it emerged
     * from. `onEmerge` runs per host before its projectile launches (host damage, consuming a buff...);
     * it also runs when host and target coincide, in which case nothing launches.
     * Not supported together with `withHold`, `withOrigin` or `withDirection`.
     */
    withEmergeFrom(
        select: (ctx: CastBehaviourSetupContext) => Unit[],
        onEmerge?: (ctx: CastBehaviourSetupContext, host: Unit) => void,
    ): this {
        this.emerge = { select, onEmerge };
        return this;
    }

    private launchFromHosts(ctx: CastBehaviourSetupContext, emerge: NonNullable<typeof this.emerge>): void {
        const engine = ctx.engine as AbilityEngineContext;
        const targetPos = resolveLaunchTarget(ctx);
        for (const host of emerge.select(ctx)) {
            emerge.onEmerge?.(ctx, host);
            if (!targetPos) continue;
            const origin = { x: host.x, y: host.y };
            const clamped = clampToMaxRange(origin, targetPos, this.maxRange);
            // clampToMaxRange turns a zero-length aim into a full-range line, so test the raw distance.
            if (clamped.dist === 0) continue;
            const toTarget = getDirectionFromTo(origin.x, origin.y, clamped.endX, clamped.endY);
            const curved = this.curve
                ? this.resolveCurvedFlight(this.curve, origin, { x: clamped.endX, y: clamped.endY })
                : null;
            const travelDistance = curved
                ? curved.travelDistance
                : this.travelFullRange ? this.maxRange : Math.min(toTarget.dist, this.maxRange);
            const projectile = this.createProjectile(ctx, origin, {
                velocityX: (curved?.dirX ?? toTarget.dirX) * this.speed,
                velocityY: (curved?.dirY ?? toTarget.dirY) * this.speed,
                travelDistance,
                held: false,
                turnRate: curved?.turnRate ?? 0,
            });
            // The host counts against the hit budget, so grant one extra damaging hit to keep the flight's own.
            projectile.hitUnitIds.add(host.id);
            projectile.hitPolicy.damagingHits += 1;
            engine.addProjectile(projectile);
        }
    }

    onSetup(ctx: CastBehaviourSetupContext): void {
        if (this.emerge) {
            this.launchFromHosts(ctx, this.emerge);
            return;
        }
        const engine = ctx.engine as AbilityEngineContext;
        const from = this.originFn ? this.originFn(ctx) : ctx.caster;
        const origin = { x: from.x, y: from.y };

        let dirX: number;
        let dirY: number;
        let travelDistance: number;
        let turnRate = 0;
        if (this.directionFn) {
            const fixed = this.directionFn(ctx);
            if (!fixed || (fixed.x === 0 && fixed.y === 0)) return;
            dirX = fixed.x;
            dirY = fixed.y;
            travelDistance = this.maxRange;
            if (this.curve) {
                const len = Math.hypot(fixed.x, fixed.y);
                const aim = { x: origin.x + (fixed.x / len) * this.maxRange, y: origin.y + (fixed.y / len) * this.maxRange };
                ({ dirX, dirY, travelDistance, turnRate } = this.resolveCurvedFlight(this.curve, origin, aim));
            }
        } else {
            const targetPos = resolveLaunchTarget(ctx);
            if (!targetPos) return;
            const clamped = clampToMaxRange(origin, targetPos, this.maxRange);
            const toTarget = getDirectionFromTo(origin.x, origin.y, clamped.endX, clamped.endY);
            if (toTarget.dist === 0) return;
            dirX = toTarget.dirX;
            dirY = toTarget.dirY;
            travelDistance = this.travelFullRange ? this.maxRange : Math.min(toTarget.dist, this.maxRange);
            if (this.curve) {
                const aim = { x: clamped.endX, y: clamped.endY };
                ({ dirX, dirY, travelDistance, turnRate } = this.resolveCurvedFlight(this.curve, origin, aim));
            }
        }

        let offsetDeg = this.aimOffsetDeg;
        if (this.randomSpreadDeg > 0) {
            const roll = engine.generateRandomInteger(0, 10000) / 10000;
            offsetDeg += (roll * 2 - 1) * this.randomSpreadDeg;
        }
        if (offsetDeg !== 0) {
            const rad = (offsetDeg * Math.PI) / 180;
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);
            const rx = dirX * cos - dirY * sin;
            dirY = dirX * sin + dirY * cos;
            dirX = rx;
        }

        if (this.spawnOffsetCasterRadii !== 0 && !this.curve) {
            const len = Math.hypot(dirX, dirY) || 1;
            const push = ctx.caster.radius * this.spawnOffsetCasterRadii;
            origin.x += (dirX / len) * push;
            origin.y += (dirY / len) * push;
            if (!this.travelFullRange && !this.directionFn) travelDistance = Math.max(0, travelDistance - push);
        }

        const held = this.hold !== null;
        const origins = this.lanesFn ? this.lanesFn(ctx, origin, { x: dirX, y: dirY }) : [origin];
        const launched: Projectile[] = [];
        for (const laneOrigin of origins) {
            const projectile = this.createProjectile(ctx, laneOrigin, {
                // A held projectile sits still until released; its direction is kept in the payload.
                velocityX: held ? 0 : dirX * this.speed,
                velocityY: held ? 0 : dirY * this.speed,
                travelDistance,
                held,
                turnRate,
            });
            engine.addProjectile(projectile);
            launched.push(projectile);
        }
        // The engine assigns ids on add; the volley's hit group is the centre lane's id.
        if (launched.length > 1) for (const p of launched) p.hitGroupId = launched[0]!.id;
        if (held && launched.length > 0) {
            const payload: ProjectileLaunchPayload = { projectileIds: launched.map((p) => p.id), dirX, dirY };
            ctx.setBehaviourPayload(payload);
        }
    }

    private createProjectile(
        ctx: CastBehaviourSetupContext,
        origin: Point,
        flight: { velocityX: number; velocityY: number; travelDistance: number; held: boolean; turnRate: number },
    ): Projectile {
        const damage = this.resolveDamage ? this.resolveDamage(ctx) : this.baseDamage;
        const projectile = new Projectile({
            x: origin.x,
            y: origin.y,
            velocityX: flight.velocityX,
            velocityY: flight.velocityY,
            ...(flight.turnRate !== 0 ? { turnRate: flight.turnRate } : {}),
            damage,
            sourceTeamId: ctx.caster.teamId,
            sourceUnitId: ctx.caster.id,
            sourceAbilityId: this.sourceAbilityId ?? ctx.abilityId,
            maxDistance: flight.travelDistance,
            projectileType: this.projectileType,
            arcHeight: this.arcHeight,
            rotationSpeed: this.rotationSpeed,
            spriteConfig: this.spriteConfig,
            ...(this.particleTrail ? { particleTrail: this.particleTrail } : {}),
            passThroughEnemies: this.passThroughEnemies,
            pierce: this.pierce,
            hitPolicy: this.hitPolicy,
            modifiers: this.modifiers.length > 0 ? this.modifiers : undefined,
            collidesWithTerrain: this.collidesWithTerrain.length > 0 ? this.collidesWithTerrain : undefined,
            heldBy: flight.held ? { unitId: ctx.caster.id, abilityId: ctx.abilityId } : undefined,
            clearsTerrainEffects: this.terrainClear,
            ...(this.trailColor !== undefined ? { trailColor: this.trailColor } : {}),
            ...(this.hitRule ? { hitRule: this.hitRule } : {}),
            ...(this.station ? { station: this.station } : {}),
            ...(this.radiusOverFlight ? { radiusOverFlight: this.radiusOverFlight } : {}),
            ...(this.gravityWell ? { gravityWell: this.gravityWell } : {}),
        });
        projectile.radius = this.radius;
        if (ctx.onProjectileHit?.length) {
            projectile.onHitEffects = ctx.onProjectileHit;
        }
        return projectile;
    }

    /** Held launches release on the window's last tick (windows with a `timingEnd` exit with `isLastTick`). */
    onTick(ctx: CastBehaviourTickContext): void {
        if (!this.hold || !ctx.isLastTick) return;
        const payload = ctx.behaviourPayload as ProjectileLaunchPayload | undefined;
        if (!payload || payload.dirX == null || payload.dirY == null) return;
        for (const id of heldIdsOf(payload)) {
            const projectile = findProjectile(ctx.engine, id);
            if (projectile?.isHeld) projectile.release(payload.dirX * this.speed, payload.dirY * this.speed);
        }
    }

    /** Cancels each still-held lane, then runs the hold's `onCancelled` for it. No-op once released. */
    onInterrupt(ctx: CastBehaviourInterruptContext): void {
        if (!this.hold) return;
        const payload = ctx.behaviourPayload as ProjectileLaunchPayload | undefined;
        for (const id of heldIdsOf(payload)) {
            const projectile = findProjectile(ctx.engine, id);
            if (!projectile?.isHeld) continue;
            projectile.cancelHeld();
            this.hold.onCancelled?.(ctx, projectile);
        }
    }
}
