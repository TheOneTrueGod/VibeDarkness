/**
 * SpinProjectileBlock - a blade spinning round the caster swats enemy projectiles out of the air.
 * Each tick it blocks every enemy projectile the blade covers (`blockProjectile`: blocked-attack hooks,
 * erased, block spark).
 *
 * `coverage: 'head'` (default): the head is a point `headRadius(caster)` from the caster's centre, and it
 * touches a projectile within `headReachPx` of it (plus the projectile's radius).
 * `coverage: 'sector'`: the cone from the caster's centre out to the outside of the slash
 * (`outerRadius`, or `headRadius + headReachPx`). The cone spans the slash, from `tailAngleAt` (or where
 * the head was last tick) to where the head is now.
 *
 * Pass the window's length as `windowSec` so the behaviour can read seconds from the window's progress.
 * Stateless between ticks (the previous angle comes from `prevWindowProgress`), so checkpoints mid-spin
 * resume it.
 */

import type { Unit } from '../../game/units/Unit';
import { areEnemies } from '../../game/teams';
import { blockProjectile } from '../projectileBlock';
import type { CastBehaviour, CastBehaviourTickContext } from '../castBehaviourTypes';

export type SpinProjectileBlockCoverage = 'head' | 'sector';

export interface SpinProjectileBlockConfig {
    /** Length of the timing window, in seconds. */
    windowSec: number;
    /** World angle (radians) of the head `elapsedSec` into the window. Unbounded: two turns run 0..4 pi. */
    headAngleAt: (elapsedSec: number) => number;
    /**
     * Trailing edge of the slash, same clock as `headAngleAt`. Sector coverage uses it; without it the
     * sector is only the arc the head swept this tick.
     */
    tailAngleAt?: (elapsedSec: number) => number;
    /** Distance of the head from the caster's centre. */
    headRadius: (caster: Unit) => number;
    /** How far round the head point it touches a projectile, in px (the projectile's radius is added). */
    headReachPx: number;
    /**
     * Sector coverage: distance from the caster's centre to the outside of the slash. Defaults to
     * `headRadius + headReachPx`.
     */
    outerRadius?: (caster: Unit) => number;
    /** 'head' (default) is the head point. 'sector' is the cone from the centre to `outerRadius`. */
    coverage?: SpinProjectileBlockCoverage;
    /** Block spark colour (0xRRGGBB). */
    sparkColor: number;
}

const TWO_PI = Math.PI * 2;

/** True when world angle `angle` lies on the arc from `from` to `to` (either way round), padded by `pad`. */
export function isAngleOnSweep(angle: number, from: number, to: number, pad: number): boolean {
    const lo = Math.min(from, to) - pad;
    const span = Math.abs(to - from) + 2 * pad;
    if (span >= TWO_PI) return true;
    const delta = (((angle - lo) % TWO_PI) + TWO_PI) % TWO_PI;
    return delta <= span;
}

export class SpinProjectileBlockBehaviour implements CastBehaviour {
    constructor(readonly config: SpinProjectileBlockConfig) {}

    onTick(ctx: CastBehaviourTickContext): void {
        const projectiles = ctx.engine.projectiles;
        if (!projectiles?.length) return;
        const { caster } = ctx;
        const { windowSec, headAngleAt, headReachPx } = this.config;
        const coverage = this.config.coverage ?? 'head';
        const fromAngle = coverage === 'sector' ? (this.config.tailAngleAt ?? headAngleAt) : headAngleAt;
        const from = fromAngle(ctx.prevWindowProgress * windowSec);
        const to = headAngleAt(ctx.windowProgress * windowSec);
        const centreRadius = this.config.headRadius(caster);
        const outer = this.config.outerRadius?.(caster) ?? centreRadius + headReachPx;

        for (const projectile of [...projectiles]) {
            if (!projectile.active || projectile.heldBy) continue;
            if (!areEnemies(projectile.sourceTeamId, caster.teamId)) continue;
            const dx = projectile.x - caster.x;
            const dy = projectile.y - caster.y;
            const dist = Math.hypot(dx, dy);
            if (coverage === 'sector') {
                if (dist > outer + projectile.radius) continue;
                // On the caster, the angle is meaningless: the cone includes the centre.
                if (dist > 1) {
                    const pad = Math.asin(Math.min(1, projectile.radius / dist));
                    if (!isAngleOnSweep(Math.atan2(dy, dx), from, to, pad)) continue;
                }
            } else {
                const reach = headReachPx + projectile.radius;
                if (Math.abs(dist - centreRadius) > reach) continue;
                const pad = Math.asin(Math.min(1, reach / Math.max(centreRadius, 1)));
                if (!isAngleOnSweep(Math.atan2(dy, dx), from, to, pad)) continue;
            }
            blockProjectile(ctx.engine, caster, projectile, { sparkColor: this.config.sparkColor });
        }
    }
}
