/** A ring of plain shots out of one spot: what a burst throws round itself. And small lines to show where they will fly. */

import { Projectile } from '../game/projectiles/Projectile';
import type { Unit } from '../game/units/Unit';
import type { IAbilityPreviewGraphics } from './Ability';
import type { AbilityEngineContext } from './AbilityEngineContext';
import { fireProjectileRing, projectileRingDirections, type ProjectileRingSpec } from './projectileRing';
import type { Point } from './strikeShapes';

export interface RingShot {
    /** Projectile def (`game/projectiles/projectile_defs`). */
    type: string;
    /** Owns the damage: blocks, the battle log and the tooltip go by it. */
    abilityId: string;
    damage: number;
    speed: number;
    radius: number;
    /** How far it flies when no wall stops it. */
    rangePx: number;
    /** Stone it hits breaks after this many of them. Omit for shots that leave it alone. */
    rockHitsToBreak?: number;
}

export interface RingAimLook {
    color: number;
    alpha: number;
    width: number;
    /** From the middle of the ring to where its lines start, and how long they are. */
    fromPx: number;
    lengthPx: number;
}

/** One small line for every shot of the ring, the way it will fly. Give it the same `ring` as {@link fireShotRing}. */
export function drawShotRingAims(
    gr: IAbilityPreviewGraphics,
    from: Point,
    ring: ProjectileRingSpec,
    { color, alpha, width, fromPx, lengthPx }: RingAimLook,
): void {
    for (const { x, y } of projectileRingDirections(ring)) {
        gr.moveTo(from.x + x * fromPx, from.y + y * fromPx);
        gr.lineTo(from.x + x * (fromPx + lengthPx), from.y + y * (fromPx + lengthPx));
        gr.stroke({ color, width, alpha });
    }
}

/**
 * One ring hits nobody twice, however close they stand. `spare`: units it leaves alone altogether, e.g. those the blast
 * it comes out of has already struck.
 */
export function fireShotRing(
    engine: Pick<AbilityEngineContext, 'addProjectile'>,
    caster: Unit,
    from: Point,
    ring: ProjectileRingSpec,
    { type, abilityId, damage, speed, radius, rangePx, rockHitsToBreak }: RingShot,
    spare: readonly Unit[] = [],
): void {
    // The ring is one hit group, named after its first shot.
    let hitGroupId: string | undefined;
    fireProjectileRing(ring, (dx, dy) => {
        const shot = new Projectile({
            x: from.x,
            y: from.y,
            velocityX: dx * speed,
            velocityY: dy * speed,
            damage,
            sourceTeamId: caster.teamId,
            sourceUnitId: caster.id,
            sourceAbilityId: abilityId,
            maxDistance: rangePx,
            projectileType: type,
            modifiers: ['stopsAtWalls'],
            rockHitsToBreak,
        });
        shot.radius = radius;
        shot.hitGroupId = hitGroupId ??= shot.id;
        for (const unit of spare) shot.groupHitUnitIds.add(unit.id);
        engine.addProjectile(shot);
    });
}
