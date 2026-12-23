/**
 * Gravity well: a projectile that tugs nearby units toward its centre as it flies (Singularity's micro
 * black hole; any future vortex, magnet or whirlpool shot).
 *
 * Every `pulseIntervalSec` of the projectile's local time (the first pulse on its first flight step), each
 * unit the projectile may hit whose edge is within `reachBeyondRadius` of the projectile's edge gets one
 * non-interrupting nudge (`applyNudgeToUnit`: not CC, respects `resistsNudge`, juggernaut and forced-move
 * immunity) toward the centre, and `pulseDamage` if set (only the nearest `maxTargetsPerPulse`, if set). A unit's n-th pulse nudges it `nudgeDistances[n]` px
 * (never past the centre), so the list both sets the falloff and caps how many pulses one unit takes: it is
 * pulled a little, never dragged along behind the projectile. With `releaseOnHit`, a unit the projectile has
 * hit is no longer pulled but still takes its remaining pulses' damage. Per-unit counts live on the instance
 * and are serialized.
 *
 * Runs only in flight (not while held, not during a station's stay). For visuals, the state records
 * when the last pulse and the last applied nudge happened, in the projectile's local time.
 */

import type { Projectile } from './Projectile';
import type { Unit } from '../units/Unit';
import { compareHitPriority } from '../units/hitPriority';
import type { TerrainManager } from '../../terrain/TerrainManager';
import { canHit } from '../hitRule';
import { applyNudgeToUnit, clampNudgeVectorToTerrain } from '../units/unitNudge';

export interface ProjectileGravityWell {
    /** The pull reaches this far (px) past the projectile's current radius, measured to the unit's edge. */
    reachBeyondRadius: number;
    /** Local seconds between pulses. */
    pulseIntervalSec: number;
    /**
     * Distance (px) of each successive pulse's nudge on one unit: entry 0 is its first, entry 1 its second...
     * Its length is the most pulses one unit can take (nudges and pulse damage). See {@link decayingNudgeDistances}.
     */
    nudgeDistances: readonly number[];
    /** Seconds each nudge takes to play out. */
    nudgeDurationSec: number;
    /**
     * When true, a unit the projectile has struck (a damaging hit, or a knockback-only hit past its hit limit)
     * is let go: it takes no further nudges from this well. It still takes `pulseDamage` from its remaining pulses.
     */
    releaseOnHit?: boolean;
    /**
     * Damage each pulse deals to every unit it reaches (before the caster's damage modifiers), up to the per-unit
     * pulse cap. Lands as an attack from the projectile (blocks, hit events). Omitted = pulses only pull.
     */
    pulseDamage?: number;
    /**
     * Most units one pulse can reach (nudge and/or damage), nearest to the projectile's centre first.
     * Omitted = every eligible unit in reach.
     */
    maxTargetsPerPulse?: number;
}

/** {@link ProjectileGravityWell} plus its progress. Serialized with the projectile. */
export interface ProjectileGravityWellState extends ProjectileGravityWell {
    /** Local seconds of flight the well has run. */
    elapsed: number;
    /** Pulses fired so far. */
    pulses: number;
    /** Pulses each unit (by id) has taken from this projectile (a nudge or pulse damage landed). */
    nudgeCounts: Record<string, number>;
    /** Projectile local time of the last pulse, null before the first. Render-only use. */
    lastPulseAt: number | null;
    /** Projectile local time of the last pulse that reached anyone (nudged or damaged), null before the first. Render-only use. */
    lastNudgeAt: number | null;
}

/** `count` nudge distances starting at `first`, each `factor` times the one before (a falloff preset). */
export function decayingNudgeDistances(first: number, count: number, factor: number): number[] {
    const out: number[] = [];
    let d = first;
    for (let i = 0; i < count; i++) {
        out.push(d);
        d *= factor;
    }
    return out;
}

export function createGravityWellState(def: ProjectileGravityWell): ProjectileGravityWellState {
    return {
        reachBeyondRadius: def.reachBeyondRadius,
        pulseIntervalSec: def.pulseIntervalSec,
        nudgeDistances: [...def.nudgeDistances],
        nudgeDurationSec: def.nudgeDurationSec,
        ...(def.releaseOnHit ? { releaseOnHit: true } : {}),
        ...(def.pulseDamage ? { pulseDamage: def.pulseDamage } : {}),
        ...(def.maxTargetsPerPulse !== undefined ? { maxTargetsPerPulse: def.maxTargetsPerPulse } : {}),
        elapsed: 0,
        pulses: 0,
        nudgeCounts: {},
        lastPulseAt: null,
        lastNudgeAt: null,
    };
}

export function cloneGravityWellState(state: ProjectileGravityWellState): ProjectileGravityWellState {
    return {
        ...state,
        nudgeDistances: [...state.nudgeDistances],
        nudgeCounts: { ...state.nudgeCounts },
    };
}

/** Reads a saved well; null when `data` is not one. */
export function parseGravityWellState(data: unknown): ProjectileGravityWellState | null {
    const d = data as Partial<ProjectileGravityWellState> | null | undefined;
    if (
        !d
        || typeof d.reachBeyondRadius !== 'number'
        || typeof d.pulseIntervalSec !== 'number'
        || !Array.isArray(d.nudgeDistances)
        || typeof d.nudgeDurationSec !== 'number'
    ) {
        return null;
    }
    return {
        reachBeyondRadius: d.reachBeyondRadius,
        pulseIntervalSec: d.pulseIntervalSec,
        nudgeDistances: [...d.nudgeDistances],
        nudgeDurationSec: d.nudgeDurationSec,
        ...(d.releaseOnHit ? { releaseOnHit: true } : {}),
        ...(typeof d.pulseDamage === 'number' && d.pulseDamage > 0 ? { pulseDamage: d.pulseDamage } : {}),
        ...(typeof d.maxTargetsPerPulse === 'number' ? { maxTargetsPerPulse: d.maxTargetsPerPulse } : {}),
        elapsed: d.elapsed ?? 0,
        pulses: d.pulses ?? 0,
        nudgeCounts: { ...(d.nudgeCounts ?? {}) },
        lastPulseAt: d.lastPulseAt ?? null,
        lastNudgeAt: d.lastNudgeAt ?? null,
    };
}

/** True when `unit`'s edge is within the well's reach of the projectile's edge. */
export function isInGravityWellReach(
    proj: Pick<Projectile, 'x' | 'y' | 'radius'>,
    well: Pick<ProjectileGravityWell, 'reachBeyondRadius'>,
    unit: Pick<Unit, 'x' | 'y' | 'radius'>,
): boolean {
    const dist = Math.hypot(unit.x - proj.x, unit.y - proj.y);
    return dist - unit.radius <= proj.radius + well.reachBeyondRadius;
}

interface GravityWellEngine {
    units?: Unit[];
    gameTime?: number;
    terrainManager?: TerrainManager | null;
}

/**
 * Lands `amount` pulse damage on `unit` as the projectile's attack. Returns true when the pulse counts against
 * the unit (damage landed or was blocked), false when it could not reach them (e.g. i-frames).
 */
export type GravityWellDamageFn = (unit: Unit, amount: number) => boolean;

/**
 * Advance `proj.gravityWell` by `dt` local seconds and fire every pulse that has come due. Call once per
 * flight step, after the projectile has moved. No-op without a well or without units on the engine.
 * `dealDamage` lands `pulseDamage` (the projectile passes its own attack path); without it pulses only pull.
 */
export function tickProjectileGravityWell(proj: Projectile, dt: number, engine: unknown, dealDamage?: GravityWellDamageFn): void {
    const well = proj.gravityWell;
    if (!well || well.pulseIntervalSec <= 0) return;
    well.elapsed += dt;
    while (well.elapsed + 1e-6 >= well.pulses * well.pulseIntervalSec) {
        pulseGravityWell(proj, well, engine as GravityWellEngine | null, dealDamage);
        well.pulses++;
    }
}

/** Nudges `unit` toward the centre by `distance` px (never past it). True when a nudge was applied. */
function nudgeTowardCentre(
    proj: Projectile,
    well: ProjectileGravityWellState,
    unit: Unit,
    distance: number,
    gameTime: number,
    terrainManager: TerrainManager | null,
): boolean {
    const dx = proj.x - unit.x;
    const dy = proj.y - unit.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return false;
    const step = Math.min(distance, dist);
    if (step <= 0) return false;
    const clamped = clampNudgeVectorToTerrain(
        unit,
        { x: (dx / dist) * step, y: (dy / dist) * step },
        terrainManager,
        terrainManager?.grid ?? null,
    );
    if (Math.hypot(clamped.x, clamped.y) < 0.01) return false;
    return applyNudgeToUnit(unit, clamped, well.nudgeDurationSec, gameTime);
}

/**
 * One pulse: every eligible unit in reach with pulses left is nudged toward the centre by its next distance
 * in the list (unless released on hit) and takes the pulse damage. A unit's count advances when either lands.
 */
function pulseGravityWell(
    proj: Projectile,
    well: ProjectileGravityWellState,
    engine: GravityWellEngine | null,
    dealDamage: GravityWellDamageFn | undefined,
): void {
    well.lastPulseAt = proj.localTime;
    const units = engine?.units;
    if (!units) return;
    const gameTime = engine?.gameTime ?? 0;
    const terrainManager = engine?.terrainManager ?? null;
    const pulseDamage = dealDamage ? (well.pulseDamage ?? 0) : 0;
    let reachedAny = false;
    // Snapshot: pulse damage can kill (and remove) units mid-loop.
    const candidates: { unit: Unit; released: boolean; count: number }[] = [];
    for (const unit of [...units]) {
        if (!unit.isAlive() || unit.isUntargetable()) continue;
        if (!canHit(proj.hitRule, proj.sourceTeamId, unit)) continue;
        const released = well.releaseOnHit === true && (proj.hitUnitIds.has(unit.id) || proj.knockbackOnlyUnitIds.has(unit.id));
        if (released && pulseDamage <= 0) continue;
        const count = well.nudgeCounts[unit.id] ?? 0;
        if (count >= well.nudgeDistances.length) continue;
        if (!isInGravityWellReach(proj, well, unit)) continue;
        candidates.push({ unit, released, count });
    }
    const max = well.maxTargetsPerPulse;
    if (max !== undefined && candidates.length > max) {
        const distSq = (u: Unit) => (u.x - proj.x) ** 2 + (u.y - proj.y) ** 2;
        candidates.sort((a, b) => compareHitPriority(a.unit, b.unit) || distSq(a.unit) - distSq(b.unit) || (a.unit.id < b.unit.id ? -1 : a.unit.id > b.unit.id ? 1 : 0));
        candidates.length = Math.max(0, max);
    }
    for (const { unit, released, count } of candidates) {
        if (!unit.isAlive()) continue;
        let landed = !released && nudgeTowardCentre(proj, well, unit, well.nudgeDistances[count]!, gameTime, terrainManager);
        if (pulseDamage > 0 && dealDamage!(unit, pulseDamage)) landed = true;
        if (!landed) continue;
        well.nudgeCounts[unit.id] = count + 1;
        reachedAny = true;
    }
    if (reachedAny) well.lastNudgeAt = proj.localTime;
}
