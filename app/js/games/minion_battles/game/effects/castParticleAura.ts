/**
 * Cast particle auras - render-only particles a unit wears because of what it is casting, chained after the
 * buff and unit-def auras in `BuffRenderEmitterSystem.update` (see `GameEngine.doRenderTick`):
 *
 * 1. `AbilityStatic.activeParticleAura` of the unit's first active ability that declares one (breeze lines on
 *    a dash or a slide).
 * 2. Otherwise, the **Swift look**: a unit inside the windup-movement window of a Swift ability
 *    (`isSwiftAbility`) wears `BUFF_PARTICLE_AURA_PRESETS.swiftBreeze()`, sparse breeze lines that show only
 *    while it moves. Every tree's Swift abilities read as wind this way.
 *
 * Purely visual and derived from the unit's active abilities each frame, so nothing is serialized.
 */

import type { AbilityStatic } from '../../abilities/Ability';
import { getAbility } from '../../abilities/AbilityRegistry';
import { getWindupMovementWindowEnd, isSwiftAbility } from '../../abilities/windupMovement';
import { getCastElapsed } from '../time/actorClock';
import type { Unit } from '../units/Unit';
import { BUFF_PARTICLE_AURA_PRESETS, type BuffParticleAuraDef } from './buffParticleAura';

/** Looks an ability up by id (the registry by default; injectable for tests). */
export type CastAuraAbilityLookup = (abilityId: string) => AbilityStatic | undefined;

let swiftAura: BuffParticleAuraDef | undefined;

/** The Swift look, built once (the resolver runs every render frame for every unit). */
function swiftBreezeAura(): BuffParticleAuraDef {
    swiftAura ??= BUFF_PARTICLE_AURA_PRESETS.swiftBreeze();
    return swiftAura;
}

/**
 * The aura `unit` wears for its casts: the first active ability's `activeParticleAura`, else the Swift look
 * while it is in a Swift windup window, else undefined.
 */
export function resolveCastParticleAura(
    unit: Pick<Unit, 'activeAbilities' | 'localClockActive' | 'localTime'>,
    engine: { gameTime: number },
    lookup: CastAuraAbilityLookup = getAbility,
): BuffParticleAuraDef | undefined {
    const actives = unit.activeAbilities;
    if (actives.length === 0) return undefined;
    for (const active of actives) {
        const aura = lookup(active.abilityId)?.activeParticleAura;
        if (aura) return aura;
    }
    for (const active of actives) {
        const ability = lookup(active.abilityId);
        if (!ability || !isSwiftAbility(ability)) continue;
        const elapsed = getCastElapsed(unit, active, engine);
        if (elapsed >= 0 && elapsed < getWindupMovementWindowEnd(ability)) return swiftBreezeAura();
    }
    return undefined;
}
