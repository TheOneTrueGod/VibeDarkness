/**
 * Live-battle side of the `abilityCostInHand` trigger and `abilityCardCosting` pointer: which resources the
 * cards in the local player's hand cost, and which card to point at. Read-only; tutorials never touch the
 * simulation.
 */
import { getAbilityResourceCosts, type AbilityStatic } from '../abilities/Ability';
import { getAbility } from '../abilities/AbilityRegistry';
import { resolveModeAbilityId } from '../abilities/resolveAbilityMode';
import type { GameEngine } from '../game/GameEngine';
import type { Unit } from '../game/units/Unit';

/**
 * Resources `ability` costs: its base costs (`getAbilityResourceCosts`, before the unit's modifiers) and the
 * toll for comboing out of it (`comboFollowUpCost`). Zero amounts do not count.
 */
export function abilityCostResourceIds(ability: AbilityStatic): string[] {
    const costs = [...getAbilityResourceCosts(ability), ...(ability.comboFollowUpCost ? [ability.comboFollowUpCost] : [])];
    return [...new Set(costs.filter((c) => c.amount > 0).map((c) => c.resourceId))];
}

/**
 * The ability ids a hand slot can show: the slot's own and each of its modes' (a mode can swap the card to
 * another ability, as Charged Rock and Throw Rock do). The hand registers each card's anchor under the id it shows.
 */
function slotShownAbilities(slotAbility: AbilityStatic): AbilityStatic[] {
    const ids = new Set([slotAbility.id]);
    for (const mode of slotAbility.abilityModes?.modes ?? []) ids.add(resolveModeAbilityId(slotAbility, mode));
    return [...ids].map((id) => getAbility(id)).filter((a): a is AbilityStatic => a != null);
}

/** Abilities in `unit`'s hand (its active ability slots, with every ability a slot can show), in bar order. */
export function handAbilities(unit: Unit): AbilityStatic[] {
    return unit.abilities
        .filter((id) => unit.abilityRuntime[id]?.active !== false)
        .map((id) => getAbility(id))
        .filter((a): a is AbilityStatic => a != null)
        .flatMap(slotShownAbilities);
}

/** Resources some card in the local player's hand costs (empty without a local unit). */
export function handCostResourceIds(engine: GameEngine): string[] {
    const unit = engine.getLocalPlayerUnit();
    if (!unit) return [];
    return [...new Set(handAbilities(unit).flatMap(abilityCostResourceIds))];
}

/** Ids of the cards in the local player's hand that cost `resourceId`, in bar order. */
export function handAbilityIdsCosting(engine: GameEngine, resourceId: string): string[] {
    const unit = engine.getLocalPlayerUnit();
    if (!unit) return [];
    return handAbilities(unit)
        .filter((a) => abilityCostResourceIds(a).includes(resourceId))
        .map((a) => a.id);
}
