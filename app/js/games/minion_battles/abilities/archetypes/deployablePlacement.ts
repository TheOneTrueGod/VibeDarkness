/**
 * Placement check shared by abilities that put a deployable on a tile: the pick must be within
 * `range` of the caster and on an open landing (walkable, no unit standing there).
 */
import type { ResolvedTarget } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { isOpenLanding } from '../../game/fieldObjects/landing';

export interface DeployablePlacementContext {
    caster: Unit;
    engine: unknown;
    pick: ResolvedTarget;
}

/** True when the pick is a ground point on an open landing (walkable, no unit standing there). No range check. */
export function isOpenGroundPick(ctx: Pick<DeployablePlacementContext, 'engine' | 'pick'>): boolean {
    const point = ctx.pick.position;
    if (!point) return false;
    const engine = ctx.engine as {
        terrainManager?: Parameters<typeof isOpenLanding>[0]['terrainManager'];
        units?: Unit[];
    };
    return isOpenLanding(
        { terrainManager: engine.terrainManager ?? null, units: engine.units ?? [] },
        point.x,
        point.y,
    );
}

/**
 * `validatePick` for a select that takes a unit or, when no unit is under the cursor, open ground
 * (`allowMiss: true`). Units are already vetted by the hitbox and filters; the ground pick is already
 * clamped to range, so only its landing is checked.
 */
export function unitOrOpenGroundValidator(ctx: Pick<DeployablePlacementContext, 'engine' | 'pick'>): boolean {
    return ctx.pick.type === 'unit' || isOpenGroundPick(ctx);
}

export function deployablePlacementValidator(range: number): (ctx: DeployablePlacementContext) => boolean {
    return (ctx) => {
        const point = ctx.pick.position;
        if (!point) return false;
        const dx = point.x - ctx.caster.x;
        const dy = point.y - ctx.caster.y;
        if (dx * dx + dy * dy > range * range) return false;
        return isOpenGroundPick(ctx);
    };
}
