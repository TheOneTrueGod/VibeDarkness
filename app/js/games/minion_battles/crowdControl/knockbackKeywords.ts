import type { Unit, KnockbackSource } from '../game/units/Unit';
import { isCcImmune, isImmuneToForcedMovement } from '../game/units/unitTag';
import { ExposedBuff } from '../buffs/ExposedBuff';
import { getDirectionFromTo } from '../abilities/targetHelpers';
import { getEffectiveHardCcThreshold, onSuccessfulHardCcLand, recordHardCcArmourEvent } from './ccArmourState';
import type { ApplyKnockbackParams } from '../game/units/unitTypes';

export type ForcedMovementCollisionOpts = Pick<
    ApplyKnockbackParams,
    'collideWithUnits' | 'bounceOffTerrain' | 'unitCollisionStartFraction'
>;

/** Launch options for tier knockback: collision handling plus an optional distance scale. */
export interface KnockbackLaunchOpts extends ForcedMovementCollisionOpts {
    /**
     * Multiplies the tier's launch magnitude (distance) without changing the tier itself, so CC armour,
     * resistance and tooltips still read the tier. Use for small tuning between tiers. Default 1.
     */
    magnitudeScale?: number;
}

// ---- Tier table ----

export interface KnockbackTierDef {
    airTime: number;
    slideTime: number;
    magnitude: number;
}

const KNOCKBACK_TIER_DEFS: Record<number, KnockbackTierDef> = {
    1: { airTime: 0.10, slideTime: 0.05, magnitude: 12 },
    2: { airTime: 0.25, slideTime: 0.15, magnitude: 28 },
    3: { airTime: 0.50, slideTime: 0.30, magnitude: 45 },
    4: { airTime: 0.65, slideTime: 0.40, magnitude: 65 },
};

export function getKnockbackTierDef(tier: number): KnockbackTierDef | null {
    return KNOCKBACK_TIER_DEFS[tier] ?? null;
}

/** Slide phase applies half the air vector; total displacement = air + slide = (1 + this) × vector magnitude. */
export const KNOCKBACK_SLIDE_DISPLACEMENT_FRACTION = 0.5;

export const KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR = 1 + KNOCKBACK_SLIDE_DISPLACEMENT_FRACTION;

// ---- Result type ----

export type KnockbackAttemptOutcome = 'fully_resisted' | 'absorbed' | 'applied';
export type KnockbackAttemptResult = { outcome: KnockbackAttemptOutcome };

// ---- Engine context ----

export interface KnockbackEngineCtx {
    gameTime: number;
    roundNumber: number;
    eventBus: unknown;
    interruptUnitAndRefundAbilities?(unit: Unit): void;
    /**
     * When true (default), targets with active iFrames fully resist tier forced movement
     * (no launch, no interrupt, no armour consume) — same class as juggernaut.
     * Set false for rare true-strike (unused by live cards).
     */
    respectIFrames?: boolean;
}

// ---- Engine context factory ----

/**
 * Build a `KnockbackEngineCtx` from any object that satisfies `AbilityEngineContext`.
 * Centralises the `roundNumber ?? 1` fallback and `bind` call that appear in every
 * `applyKnockbackToHits` / `tryApplyKnockbackByTier` call site.
 */
export function knockbackCtxFromEngine(engine: {
    gameTime: number;
    roundNumber?: number;
    eventBus: unknown;
    interruptUnitAndRefundAbilities?(unit: Unit): void;
}): KnockbackEngineCtx {
    return {
        gameTime: engine.gameTime,
        roundNumber: engine.roundNumber ?? 1,
        eventBus: engine.eventBus,
        interruptUnitAndRefundAbilities: engine.interruptUnitAndRefundAbilities?.bind(engine),
    };
}

// ---- Main entry point ----

/**
 * Apply knockback by tier, honouring the target's knockbackResistance and CC armour gate.
 *
 * - Effective tier = tier − target.knockbackResistance.
 * - Effective tier ≤ 0 → fully resisted; CC armour is NOT consumed.
 * - Effective tier > 0 → treated as hard CC (shares hardCcArmourConsumed with stun).
 *   - Target already exposed: physically launch (break-stun window is the payoff; no armour change).
 *   - No armour: knockback launches the target.
 *   - Absorbed: nothing happens.
 *   - Armour break, ccArmourBreakStunDuration > 0: ExposedBuff + break stun (no physical launch).
 *   - Armour break, ccArmourBreakStunDuration = 0: knockback launches target + ExposedBuff.
 */
type TierForcedMovementLaunch = (target: Unit, tierDef: KnockbackTierDef) => void;

function _tryApplyTierForcedMovement(
    target: Unit,
    tier: number,
    engine: KnockbackEngineCtx,
    launch: TierForcedMovementLaunch,
): KnockbackAttemptResult {
    // CcImmune units never move and never spend armour.
    if (isCcImmune(target)) {
        return { outcome: 'fully_resisted' };
    }

    // Units in a juggernaut window are immune to knockback — no armour consumed, no launch.
    if (target.isInJuggernautWindow(engine.gameTime)) {
        return { outcome: 'fully_resisted' };
    }

    // Nests and other structures never launch (knockback or pull).
    if (isImmuneToForcedMovement(target)) {
        return { outcome: 'fully_resisted' };
    }

    // Active iFrames resist combat knockback/pull the same way (unless true-strike opt-out).
    const respectIFrames = engine.respectIFrames !== false;
    if (respectIFrames && target.hasIFrames(engine.gameTime)) {
        return { outcome: 'fully_resisted' };
    }

    const effectiveTier = tier - target.knockbackResistance;
    if (effectiveTier <= 0) return { outcome: 'fully_resisted' };

    const tierDef = getKnockbackTierDef(effectiveTier);
    if (!tierDef) return { outcome: 'fully_resisted' };

    if (target.hasBuff('exposed')) {
        // Boss is in their break-stun window — physically launch them without
        // touching the armour counter or stacking another ExposedBuff.
        launch(target, tierDef);
        return { outcome: 'applied' };
    }

    const threshold = getEffectiveHardCcThreshold(target);

    if (threshold <= 0) {
        launch(target, tierDef);
        return { outcome: 'applied' };
    }

    if (target.ccArmour.hardConsumed < threshold) {
        target.ccArmour.hardConsumed += 1;
        recordHardCcArmourEvent(target, 'absorbed', engine.gameTime);
        return { outcome: 'absorbed' };
    }

    // Armour breaks.
    target.ccArmour.hardConsumed = 0;
    onSuccessfulHardCcLand(target);
    recordHardCcArmourEvent(target, 'landed', engine.gameTime);
    if (target.ccArmour.breakStunDuration > 0) {
        // A fixed break stun is defined — apply it instead of physical knockback.
        target.addBuff(new ExposedBuff(target.ccArmour.breakStunDuration), engine.gameTime, engine.roundNumber);
        engine.interruptUnitAndRefundAbilities?.(target);
    } else {
        // No break stun defined — the knockback itself is the CC payoff.
        launch(target, tierDef);
        target.addBuff(new ExposedBuff(tierDef.airTime + tierDef.slideTime), engine.gameTime, engine.roundNumber);
    }
    return { outcome: 'applied' };
}

export function tryApplyKnockbackByTier(
    target: Unit,
    tier: number,
    source: KnockbackSource,
    casterX: number,
    casterY: number,
    engine: KnockbackEngineCtx,
    collisionOpts?: KnockbackLaunchOpts,
): KnockbackAttemptResult {
    return _tryApplyTierForcedMovement(target, tier, engine, (t, tierDef) => {
        _launchKnockback(t, tierDef, source, casterX, casterY, engine, collisionOpts);
    });
}

/**
 * Apply pull by tier — same resistance/CC-armour/exposed gating as knockback, but the launch
 * vector points toward `pullPoint` and its magnitude is clamped so total displacement never
 * overshoots the point (air + slide accounted via {@link KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR}).
 */
export function tryApplyPullByTier(
    target: Unit,
    tier: number,
    source: KnockbackSource,
    pullPoint: { x: number; y: number },
    engine: KnockbackEngineCtx,
    collisionOpts?: ForcedMovementCollisionOpts,
): KnockbackAttemptResult {
    return _tryApplyTierForcedMovement(target, tier, engine, (t, tierDef) => {
        _launchPull(t, tierDef, source, pullPoint, engine, collisionOpts);
    });
}

/**
 * Unit vector perpendicular to the line from `caster` to `target`, clockwise on screen
 * (the direction world angle increases). Null when the two positions are the same.
 */
export function clockwiseAroundCasterDirection(
    caster: { x: number; y: number },
    target: { x: number; y: number },
): { x: number; y: number } | null {
    const dx = target.x - caster.x;
    const dy = target.y - caster.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return null;
    return { x: -dy / dist, y: dx / dist };
}

/**
 * Apply knockback along an explicit unit-vector direction rather than away from a source point.
 * Implemented by synthesising a source point one pixel behind the target along the direction,
 * so `_launchKnockback`'s away-from-source computation resolves to `direction`.
 */
export function applyDirectionalKnockback(
    target: Unit,
    tier: number,
    direction: { x: number; y: number },
    source: KnockbackSource,
    engine: KnockbackEngineCtx,
    collisionOpts?: ForcedMovementCollisionOpts,
): KnockbackAttemptResult {
    // Place a synthetic source one unit behind the target along the direction vector,
    // so the computed away-vector equals the passed direction.
    const synthX = target.x - direction.x;
    const synthY = target.y - direction.y;
    return tryApplyKnockbackByTier(target, tier, source, synthX, synthY, engine, collisionOpts);
}

/**
 * Where a projectile's hit knockback points, relative to its direction of travel.
 * - `travel`: along the direction of travel.
 * - `sideOfTravel`: `angleDeg` off the travel direction, toward the victim's side of the projectile.
 */
export type KnockbackDirectionStrategy =
    | { kind: 'travel' }
    | { kind: 'sideOfTravel'; angleDeg: number }
    | ReelToSourceKnockback;

/**
 * Hook / harpoon / grapple: instead of being pushed, the victim is reeled back to the projectile's
 * source unit, landing `standoffPx` short of it (measured from the source's centre, along the line
 * to the victim). A reel is an aimed knockback (`tryApplyAimedKnockbackByTier`), so the tier still
 * drives CC armour, resistance and flight time. Falls back to `travel` reversed when the source
 * unit is gone.
 */
export interface ReelToSourceKnockback {
    kind: 'reelToSource';
    /** Gap (px, from the source's centre) the victim lands short of the source. */
    standoffPx: number;
    /** Longest reel (px). Victims further out are pulled this far. Default {@link DEFAULT_REEL_MAX_DISTANCE_PX}. */
    maxDistancePx?: number;
    /** Fixed reel flight time (seconds), so long and short reels arrive together. Default {@link DEFAULT_REEL_DURATION_SEC}. */
    durationSec?: number;
}

export const DEFAULT_REEL_MAX_DISTANCE_PX = 400;
export const DEFAULT_REEL_DURATION_SEC = 0.35;

/**
 * Where a reeled victim lands: `standoffPx` from `source` toward the victim. A victim already
 * inside the standoff stays put (landing = its own position). Pure.
 */
export function resolveReelLanding(
    source: { x: number; y: number },
    victim: { x: number; y: number },
    standoffPx: number,
): { x: number; y: number } {
    const dx = victim.x - source.x;
    const dy = victim.y - source.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= standoffPx || dist < 1e-6) return { x: victim.x, y: victim.y };
    return { x: source.x + (dx / dist) * standoffPx, y: source.y + (dy / dist) * standoffPx };
}

/**
 * Resolve a knockback direction (unit vector) for a victim hit by a projectile. Pure: no engine
 * state. `travelDir` is the projectile's unit direction of travel.
 *
 * For `sideOfTravel`, the side is the sign of the victim's offset along the projectile's left
 * perpendicular (travel rotated 90 degrees, screen y-down). A victim exactly on the projectile's
 * centre line takes the left side (+perpendicular), matching the historical tie-break.
 */
export function resolveHitKnockbackDirection(
    strategy: KnockbackDirectionStrategy,
    travelDir: { x: number; y: number },
    projectilePos: { x: number; y: number },
    victimPos: { x: number; y: number },
): { x: number; y: number } {
    if (strategy.kind === 'travel') {
        return { x: travelDir.x, y: travelDir.y };
    }
    if (strategy.kind === 'reelToSource') {
        // Direction-only fallback (no source unit to aim at): back the way the projectile came.
        return { x: -travelDir.x, y: -travelDir.y };
    }
    const perpX = -travelDir.y;
    const perpY = travelDir.x;
    const side = (victimPos.x - projectilePos.x) * perpX + (victimPos.y - projectilePos.y) * perpY >= 0 ? 1 : -1;
    const angle = (strategy.angleDeg * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
        x: travelDir.x * cos + side * perpX * sin,
        y: travelDir.y * cos + side * perpY * sin,
    };
}

export interface AimedKnockbackOptions {
    landingMinDistance: number;
    landingMaxDistance: number;
    /** Air-time multiplier at max landing distance relative to tier baseline (e.g. 1.25). */
    distanceScale: number;
    /**
     * Optional fixed flight time in seconds (air + slide combined, so the target lands exactly this
     * long after launch regardless of distance). The air/slide split keeps the tier's ratio.
     * When omitted, air time scales with distance as before.
     */
    durationOverride?: number;
    /**
     * Multiplies the flight time (air + slide) after the distance scaling: below 1 flies faster over
     * the same distance. Ignored when `durationOverride` is set. Default 1.
     */
    timeScale?: number;
}

/**
 * Compute knockback vector and timings so total displacement aims toward `landing`.
 * Distance is clamped to `[landingMinDistance, landingMaxDistance]`; air time scales with distance.
 */
export function computeAimedKnockbackParams(
    start: { x: number; y: number },
    landing: { x: number; y: number },
    tierDef: KnockbackTierDef,
    options: AimedKnockbackOptions,
): Pick<ApplyKnockbackParams, 'knockbackVector' | 'knockbackAirTime' | 'knockbackSlideTime'> {
    const dx = landing.x - start.x;
    const dy = landing.y - start.y;
    let dist = Math.hypot(dx, dy);
    dist = Math.min(options.landingMaxDistance, Math.max(options.landingMinDistance, dist));

    const rawDist = Math.hypot(dx, dy);
    const dirX = rawDist < 1e-6 ? 1 : dx / rawDist;
    const dirY = rawDist < 1e-6 ? 0 : dy / rawDist;

    const magnitude = dist / KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR;
    const t = options.landingMaxDistance > 0 ? dist / options.landingMaxDistance : 0;
    const slideRatio = tierDef.airTime > 0 ? tierDef.slideTime / tierDef.airTime : 0;
    const airTime =
        options.durationOverride != null
            ? options.durationOverride / (1 + slideRatio)
            : tierDef.airTime * (1 + (options.distanceScale - 1) * t) * (options.timeScale ?? 1);
    const slideTime = airTime * slideRatio;

    return {
        knockbackVector: { x: dirX * magnitude, y: dirY * magnitude },
        knockbackAirTime: airTime,
        knockbackSlideTime: slideTime,
    };
}

/**
 * Apply aimed knockback with tier-based CC gating; vector and timings reach toward `landing`.
 */
export function tryApplyAimedKnockbackByTier(
    target: Unit,
    ccTier: number,
    landing: { x: number; y: number },
    source: KnockbackSource,
    engine: KnockbackEngineCtx,
    options: AimedKnockbackOptions,
    collisionOpts?: ForcedMovementCollisionOpts,
): KnockbackAttemptResult {
    return _tryApplyTierForcedMovement(target, ccTier, engine, (t, tierDef) => {
        const params = computeAimedKnockbackParams(
            { x: t.x, y: t.y },
            landing,
            tierDef,
            options,
        );
        t.applyKnockback(
            {
                ...params,
                knockbackSource: source,
                collideWithUnits: collisionOpts?.collideWithUnits,
                bounceOffTerrain: collisionOpts?.bounceOffTerrain,
                unitCollisionStartFraction: collisionOpts?.unitCollisionStartFraction,
            },
            engine.eventBus as never,
            (u) => engine.interruptUnitAndRefundAbilities?.(u),
        );
    });
}

function _launchKnockback(
    target: Unit,
    tierDef: KnockbackTierDef,
    source: KnockbackSource,
    casterX: number,
    casterY: number,
    engine: KnockbackEngineCtx,
    collisionOpts?: KnockbackLaunchOpts,
): void {
    const { dirX, dirY } = getDirectionFromTo(casterX, casterY, target.x, target.y);
    const magnitude = tierDef.magnitude * (collisionOpts?.magnitudeScale ?? 1);
    target.applyKnockback(
        {
            knockbackVector: { x: dirX * magnitude, y: dirY * magnitude },
            knockbackAirTime: tierDef.airTime,
            knockbackSlideTime: tierDef.slideTime,
            knockbackSource: source,
            collideWithUnits: collisionOpts?.collideWithUnits,
            bounceOffTerrain: collisionOpts?.bounceOffTerrain,
            unitCollisionStartFraction: collisionOpts?.unitCollisionStartFraction,
        },
        engine.eventBus as never,
        (u) => engine.interruptUnitAndRefundAbilities?.(u),
    );
}

function _launchPull(
    target: Unit,
    tierDef: KnockbackTierDef,
    source: KnockbackSource,
    pullPoint: { x: number; y: number },
    engine: KnockbackEngineCtx,
    collisionOpts?: ForcedMovementCollisionOpts,
): void {
    const { dirX, dirY, dist } = getDirectionFromTo(target.x, target.y, pullPoint.x, pullPoint.y);
    if (dist <= 0) return;

    const maxVectorMag = dist / KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR;
    const magnitude = Math.min(tierDef.magnitude, maxVectorMag);

    target.applyKnockback(
        {
            knockbackVector: { x: dirX * magnitude, y: dirY * magnitude },
            knockbackAirTime: tierDef.airTime,
            knockbackSlideTime: tierDef.slideTime,
            knockbackSource: source,
            collideWithUnits: collisionOpts?.collideWithUnits,
            bounceOffTerrain: collisionOpts?.bounceOffTerrain,
            unitCollisionStartFraction: collisionOpts?.unitCollisionStartFraction,
        },
        engine.eventBus as never,
        (u) => engine.interruptUnitAndRefundAbilities?.(u),
    );
}
