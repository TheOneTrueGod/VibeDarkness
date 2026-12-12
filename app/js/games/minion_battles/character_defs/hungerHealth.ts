/** Max health every hero has, with or without food. */
export const PLAYER_BASE_HP = 40;
/** Extra max health a hero has while they have any food. */
export const PLAYER_FOOD_HP = 10;

export const HUNGER_BAR_TOOLTIP =
    'Hunger: How well fed this character is.\n' +
    'Eat well to heal your wounds after a fight.\n' +
    `Having food: +${PLAYER_FOOD_HP} max health`;

/** Max HP missing at fight start for this Hunger: the food bonus when out of food, otherwise 0. */
export function getHungerPenalty(hunger: number, maxHunger: number): number {
    const hasFood = Number.isFinite(hunger) && Number.isFinite(maxHunger) && maxHunger > 0 && hunger > 0;
    return hasFood ? 0 : PLAYER_FOOD_HP;
}

/** In-battle line such as "No food: −10 max health" (with a true minus sign), or null when there is no penalty. */
export function describeHungerPenalty(penalty: number): string | null {
    return penalty > 0 ? `No food: −${penalty} max health` : null;
}

/**
 * Take the food bonus off a freshly built unit's maxHp (and set hp to it) when it has no food,
 * and record the amount on `unit.hungerPenalty`. A unit's maxHp is built with the bonus included.
 */
export function applyFightStartHunger(
    unit: { maxHp: number; hp: number; hungerPenalty: number },
    hunger: number,
    maxHunger: number,
): void {
    const penalty = getHungerPenalty(hunger, maxHunger);
    unit.hungerPenalty = penalty;
    if (penalty <= 0) {
        return;
    }
    unit.maxHp = Math.max(1, unit.maxHp - penalty);
    unit.hp = unit.maxHp;
}
