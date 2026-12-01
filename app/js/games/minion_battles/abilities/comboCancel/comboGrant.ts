import type { AbilityModifier } from '../../../../researchTrees/types';
import type { Unit } from '../../game/units/Unit';
import type { AbilityStatic } from '../Ability';

/** A Combo grant on an ability. `max` is the total chain length cap, or `null` for unlimited. */
export interface ComboGrant {
    max: number | null;
}

/** The ability fields a Combo grant reads (`AbilityStatic.innateCombo`). */
export type InnateComboSource = Pick<AbilityStatic, 'innateCombo'>;

/** Reads a Combo grant from an ability modifier (`comboUnlimited` wins over `comboMax`). */
export function getComboGrant(mod?: AbilityModifier): ComboGrant | null {
    if (!mod) return null;
    if (mod.comboUnlimited) return { max: null };
    if ((mod.comboMax ?? 0) > 0) return { max: mod.comboMax as number };
    return null;
}

/**
 * The Combo built into a card (`AbilityStatic.innateCombo`): `innateCombo: N` is a chain of `N + 1` casts.
 * Null when the ability has none.
 */
export function getInnateComboGrant(ability?: InnateComboSource | null): ComboGrant | null {
    const n = ability?.innateCombo ?? 0;
    return n > 0 ? { max: n + 1 } : null;
}

/** Merges two Combo grants: unlimited wins, otherwise the larger `max`. Returns an input when it wins (no allocation). */
export function mergeComboGrants(a: ComboGrant | null, b: ComboGrant | null): ComboGrant | null {
    if (a === null) return b;
    if (b === null) return a;
    if (a.max === null) return a;
    if (b.max === null) return b;
    return a.max >= b.max ? a : b;
}

/** An ability's Combo grant: its research grant (`mod`) merged with the one built into the card. */
export function abilityComboGrant(ability: InnateComboSource | null | undefined, mod?: AbilityModifier): ComboGrant | null {
    return mergeComboGrants(getInnateComboGrant(ability), getComboGrant(mod));
}

/**
 * The unit's Combo grant for an ability: from research, merged with the ability's innate Combo when
 * `ability` is given.
 */
export function unitComboGrant(unit: Unit, abilityId: string, ability?: InnateComboSource | null): ComboGrant | null {
    return abilityComboGrant(ability, unit.abilityModifiers[abilityId]);
}

/**
 * True when an ability that has appeared `appearances` times in the chain (this cast included) may still open
 * a combo window. `{Combo N}` (grant max N + 1) lets an ability appear N times and keep the chain going.
 */
export function comboWindowOpen(grant: ComboGrant, appearances: number): boolean {
    return grant.max === null || appearances < grant.max;
}

/** The chain fields of a cast that `comboAppearances` reads (`ActiveAbility`). */
export interface ComboChainCast {
    abilityId: string;
    comboCount?: number;
    comboChainIds?: readonly string[];
}

/**
 * How many times this cast's ability has appeared in its combo chain, this cast included. Combo limits are
 * per ability: Slash -> Blade -> Slash is Slash's second appearance. A cast without a recorded chain (a
 * fresh cast, or one restored from before chains were recorded) falls back to its chain depth.
 */
export function comboAppearances(cast: ComboChainCast | undefined): number {
    if (!cast) return 1;
    if (!cast.comboChainIds) return cast.comboCount ?? 1;
    let n = 1;
    for (const id of cast.comboChainIds) if (id === cast.abilityId) n++;
    return n;
}
