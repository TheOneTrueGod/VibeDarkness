/**
 * Whom a unit's attacks can hit at all, so that its AI leaves everybody else alone.
 *
 * Each ability answers for itself (`AbilityStatic.canStrike`), by the rule its own hit uses: a grab cannot take hold
 * of everybody, a slowing cloud counts as hitting nobody, even if its landing grazes. Whoever picks targets asks here and never looks at what the target is, so
 * a new attack that some units shrug off needs no change to any AI.
 */

import type { Unit } from '../game/units/Unit';
import type { AbilityStatic } from './Ability';
import { hasCastTimeline } from './abilityTimings';
import { getAbility } from './AbilityRegistry';

/** Is there a point in aiming `ability` at `target`? Always for one that hits nobody: it has other work to do there. */
export function isWorthAimingAt(ability: AbilityStatic, caster: Unit, target: Unit): boolean {
    return typeof ability.canStrike !== 'function' || ability.canStrike(caster, target);
}

/**
 * Those of `targets` that at least one of the unit's attacks can hit, whether or not it can be cast right now. All of
 * them for a unit without an attack: it goes after them for another reason.
 */
export function strikeableBy(unit: Unit, targets: Unit[]): Unit[] {
    const attacks: AbilityStatic[] = [];
    for (const abilityId of unit.abilities) {
        const ability = getAbility(abilityId);
        // Passives are never cast, so they are no attack.
        if (!ability || ability.canStrike === false || !hasCastTimeline(ability, unit)) continue;
        // This one hits anybody, which is how nearly every enemy leaves here.
        if (!ability.canStrike) return targets;
        attacks.push(ability);
    }
    if (attacks.length === 0) return targets;
    return targets.filter((target) => attacks.some((ability) => isWorthAimingAt(ability, unit, target)));
}
