/** Who and where a gaoler's scripted cast is aimed: the heroes he fights, the one he picked, and the stake they are on. */

import type { AbilityAISettings } from '../../abilities/Ability';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import type { CastBehaviourBaseContext } from '../../abilities/castBehaviourTypes';
import type { Point } from '../../abilities/strikeShapes';
import { liveChainOn } from '../../game/chains/chainGeometry';
import { areEnemies } from '../../game/teams';
import { peekPetState } from '../../game/units/components/petComponent';
import type { Unit } from '../../game/units/Unit';
import { isCloneUnit } from '../../game/units/unitTag';

/** Farther than any two spots he fights over: his script picks the target, and no cast loses it to a range. */
export const SCRIPT_REACH_PX = 2000;
/** The instant a strike has landed, between the warning and the recovery. */
export const STRIKE_SEC = 1 / 60;

/** `aiSettings` of everything an attack script casts: the script picks when and at whom. */
export const SCRIPTED_CAST: AbilityAISettings = { minRange: 0, maxRange: SCRIPT_REACH_PX, ninjutsu: { ignore: true } };
/** `aiSettings` of what a unit component casts beside the script (`proximityCast`, `hpStep`): never picked by an AI. */
export const COMPONENT_CAST: AbilityAISettings = {
    minRange: 0,
    maxRange: 0,
    ninjutsu: { ignore: true },
    canUse: () => false,
};

/** The living heroes: no pets, no illusions. */
export function livingHeroes(engine: Pick<AbilityEngineContext, 'units'>, caster: Unit): Unit[] {
    return engine.units.filter(
        (u) =>
            u.isAlive() &&
            u.isPlayerControlled() &&
            areEnemies(caster.teamId, u.teamId) &&
            !isCloneUnit(u) &&
            peekPetState(u)?.ownerUnitId === undefined,
    );
}

/** The unit this cast was aimed at, if it is still there. */
export function castTargetUnit({ allTargets, engine }: Pick<CastBehaviourBaseContext, 'allTargets' | 'engine'>): Unit | null {
    const id = allTargets[0]?.unitId;
    return (id !== undefined && engine.getUnit(id)) || null;
}

/** Where this cast was aimed: its unit's spot right now, else the point it was given, else his own feet. */
export function castTargetSpot(ctx: Pick<CastBehaviourBaseContext, 'allTargets' | 'engine' | 'caster'>): Point {
    const { x, y } = castTargetUnit(ctx) ?? ctx.allTargets[0]?.position ?? ctx.caster;
    return { x, y };
}

/** The stake the target is chained to. Its own spot when it is not chained, or chained to him instead of a stake. */
export function stakeSpot(ctx: Pick<CastBehaviourBaseContext, 'allTargets' | 'engine' | 'caster'>): Point {
    const target = castTargetUnit(ctx);
    const chain = target ? liveChainOn(ctx.engine, target) : null;
    return chain && chain.bind.anchorUnitId !== ctx.caster.id ? { x: chain.ax, y: chain.ay } : castTargetSpot(ctx);
}
