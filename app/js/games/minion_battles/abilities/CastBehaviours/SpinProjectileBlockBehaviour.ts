/**
 * SpinProjectileBlock - the head of a blade spinning round the caster swats enemy projectiles out of the
 * air. Each tick the head turns from where it was last tick to where it is now (`headAngleAt`, the same
 * curve the cut's visual follows), and every enemy projectile it passes over is blocked
 * (`blockProjectile`: blocked-attack hooks, erased, block spark).
 *
 * The head is a point `headRadius(caster)` from the caster's centre, following the caster; it touches a
 * projectile within `headReachPx` of it (plus the projectile's radius). Pass the window's length as
 * `windowSec` so the behaviour can read seconds from the window's progress. Stateless between ticks (the
 * previous head angle comes from `prevWindowProgress`), so checkpoints mid-spin resume it.
 */

import type { Unit } from '../../game/units/Unit';
import { areEnemies } from '../../game/teams';
import { blockProjectile } from '../projectileBlock';
import type { CastBehaviour, CastBehaviourTickContext } from '../castBehaviourTypes';

export interface SpinProjectileBlockConfig {
    /** Length of the timing window, in seconds. */
    windowSec: number;
    /** World angle (radians) of the head `elapsedSec` into the window. Unbounded: two turns run 0..4 pi. */
    headAngleAt: (elapsedSec: number) => number;
    /** Distance of the head from the caster's centre. */
    headRadius: (caster: Unit) => number;
    /** How far round the head point it touches a projectile, in px (the projectile's radius is added). */
    headReachPx: number;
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
        const from = headAngleAt(ctx.prevWindowProgress * windowSec);
        const to = headAngleAt(ctx.windowProgress * windowSec);
        const radius = this.config.headRadius(caster);

        for (const projectile of [...projectiles]) {
            if (!projectile.active || projectile.heldBy) continue;
            if (!areEnemies(projectile.sourceTeamId, caster.teamId)) continue;
            const dx = projectile.x - caster.x;
            const dy = projectile.y - caster.y;
            const reach = headReachPx + projectile.radius;
            if (Math.abs(Math.hypot(dx, dy) - radius) > reach) continue;
            const pad = Math.asin(Math.min(1, reach / Math.max(radius, 1)));
            if (!isAngleOnSweep(Math.atan2(dy, dx), from, to, pad)) continue;
            blockProjectile(ctx.engine, caster, projectile, { sparkColor: this.config.sparkColor });
        }
    }
}
