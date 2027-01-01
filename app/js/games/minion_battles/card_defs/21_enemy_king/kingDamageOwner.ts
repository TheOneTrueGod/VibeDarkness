/**
 * Abilities nobody casts: they own the damage of something a director or a burst does, so that it can be blocked, is
 * named in the battle log and shows up in the bestiary.
 */

import type { AbilityStatic } from '../../abilities/Ability';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { defineAbility, type AbilityDefInput } from '../../abilities/defineAbility';

type DamageOwner = Pick<AbilityDefInput, 'id' | 'name' | 'image' | 'injuryRatio' | 'onAttackBlocked'> & { damage: number; tooltip: string };

export function defineDamageOwner({ damage, tooltip, ...text }: DamageOwner): AbilityStatic {
    return defineAbility({
        ...text,
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0,
        // Never runs (nobody casts it); every registered ability has at least one interval.
        abilityTimings: [{ id: 'land', start: 0, end: 0.1, abilityPhase: AbilityPhase.Active }],
        targets: [],
        getRange: () => null,
        // Nobody is held for a beat: not its owner, who may be nowhere near it, and not a hero on the way out of a big
        // attack.
        hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 },
        getDamage: () => damage,
        getTooltipText: () => [tooltip],
    });
}
