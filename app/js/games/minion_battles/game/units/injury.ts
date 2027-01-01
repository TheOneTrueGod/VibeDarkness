/**
 * Injury: the share of HP damage a player unit loses for the rest of the battle. It lowers
 * `Unit.getEffectiveMaxHp()` (never the real `maxHp`), so healing cannot restore it.
 *
 * The ratio for a hit is the attack's (`injuryRatio` on the ability or damage options, else
 * `DEFAULT_DAMAGE_INJURY_RATIO`), then the defender's `PassiveStatKey.InjuryPct` bonus from upgrades
 * and cores: `add` in percentage points, then `mult`. Applied by `applyDamageToUnitDetailed`.
 *
 * Something that is not damage can injure by a fixed amount (`addInjury`; `loseLife` in `lifeLoss.ts` does).
 */
import { PassiveStatKey } from '../../../../researchTrees/types';
import type { DamageApplyOptions } from '../EventBus';
import type { Unit } from './Unit';

/** Fraction of lost HP banked as injury when the attack declares no ratio of its own. */
export const DEFAULT_DAMAGE_INJURY_RATIO = 0.3;

/** Effective max HP can never be pushed below this fraction of the unit's real maxHp. */
export const MIN_EFFECTIVE_MAX_HP_PCT = 0.5;

/** Damage options carrying an attack's own injury ratio (`AbilityStatic.injuryRatio`), if it declares one. */
export function attackInjuryOptions(attack: { injuryRatio?: number } | undefined): DamageApplyOptions | undefined {
    return attack?.injuryRatio === undefined ? undefined : { injuryRatio: attack.injuryRatio };
}

/** The fraction of lost HP `unit` banks as injury from a hit with the given attack ratio. Never negative. */
export function resolveInjuryRatio(
    unit: Pick<Unit, 'passiveBonuses'>,
    attackRatio: number = DEFAULT_DAMAGE_INJURY_RATIO,
): number {
    const bonus = unit.passiveBonuses?.[PassiveStatKey.InjuryPct];
    // Not `applyPassiveBonusToBase`: that floors to integers, and ratios are fractional.
    const ratio = bonus ? (attackRatio + bonus.add / 100) * bonus.mult : attackRatio;
    return Math.max(0, ratio);
}

/**
 * Make sure `unit` can hold `hp` health: injury gives way first, then the real max. For effects that promise a
 * fixed amount of health (a revive). Not a heal: current HP is left alone.
 */
export function ensureEffectiveMaxHp(unit: Unit, hp: number): void {
    if (unit.getEffectiveMaxHp() >= hp) return;
    unit.maxHp = Math.max(unit.maxHp, hp);
    unit.hpInjury = Math.max(0, Math.min(unit.hpInjury, unit.maxHp - hp));
}

/** Bank injury for `hpLost` HP of damage. */
export function applyDamageInjury(unit: Unit, hpLost: number, attackRatio?: number): void {
    if (hpLost > 0) addInjury(unit, hpLost * resolveInjuryRatio(unit, attackRatio));
}

/**
 * Bank exactly this much injury, down to the floor (`MIN_EFFECTIVE_MAX_HP_PCT`). Only player-controlled units are
 * injured. HP is clamped to the new effective max.
 */
export function addInjury(unit: Unit, added: number): void {
    if (added <= 0 || !unit.isPlayerControlled()) return;
    const cap = Math.max(0, unit.maxHp) * (1 - MIN_EFFECTIVE_MAX_HP_PCT);
    unit.hpInjury = Math.min(cap, unit.hpInjury + added);
    unit.hp = Math.min(unit.hp, unit.getEffectiveMaxHp());
}
