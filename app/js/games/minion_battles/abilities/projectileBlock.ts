/**
 * Blocking a projectile out of the air: the defender's attack swats an enemy projectile before it lands.
 * It counts as a block (the attacker's `onAttackBlocked` and ON_ATTACK_BLOCKED rules fire, as for a shield
 * block, via `executeBlock`), the projectile is erased with no expire effect or hit, and the shared block
 * spark (`CollisionClash`, the shield's block impact) bursts where it was.
 */

import type { Projectile } from '../game/projectiles/Projectile';
import type { Unit } from '../game/units/Unit';
import { Effect } from '../game/effects/Effect';
import { executeBlock } from './blockingHelpers';

/** `COLLISION_CLASH_EFFECT_TYPE` in `game/effect_defs/impactEffects.ts` (string here to keep pixi out of ability code). */
const BLOCK_SPARK_EFFECT_TYPE = 'CollisionClash';
const BLOCK_SPARK_DURATION_SEC = 0.35;

export interface ProjectileBlockOptions {
    /** Spark colour (0xRRGGBB). */
    sparkColor: number;
}

/** Blocks `projectile` for `defender`: blocked-attack hooks, erase, and a block spark at the projectile. */
export function blockProjectile(
    engine: unknown,
    defender: Unit,
    projectile: Projectile,
    options: ProjectileBlockOptions,
): void {
    const { x, y } = projectile;
    projectile.erase();
    executeBlock(
        engine,
        defender,
        { type: 'projectile', projectile, sourceUnitId: projectile.sourceUnitId, attackSourceX: x, attackSourceY: y },
        projectile.sourceAbilityId,
        null,
    );
    const eng = engine as { addEffect?: (effect: Effect) => void };
    eng.addEffect?.(new Effect({
        x,
        y,
        duration: BLOCK_SPARK_DURATION_SEC,
        effectType: BLOCK_SPARK_EFFECT_TYPE,
        effectData: { color: options.sparkColor },
    }));
}
