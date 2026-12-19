import { PassiveStatKey } from './types';
import { DOG_BITE_BASE_DAMAGE } from '../games/minion_battles/card_defs/07_command_core/0701_DogBite/0701Constants';

/** Player-facing names for passive research stats. Shared by the Stat Bonuses tab and research hover previews. */
export const PASSIVE_STAT_LABELS: Record<PassiveStatKey, string> = {
    [PassiveStatKey.MaxHealth]: 'Max Health',
    [PassiveStatKey.MaxHunger]: 'Max Hunger',
    [PassiveStatKey.AllDamage]: 'All Damage',
    [PassiveStatKey.Attack]: 'Attack',
    [PassiveStatKey.EarthDamage]: 'Earth Damage',
    [PassiveStatKey.PetMaxHealth]: 'Pet Max Health',
    [PassiveStatKey.Ability0701Damage]: 'Dog Bite Damage',
    [PassiveStatKey.MaxMovementPoints]: 'Max Movement Points',
    [PassiveStatKey.MovementRegenPerRound]: 'Movement Regen / Round',
    [PassiveStatKey.HealthRegenPerRound]: 'Health Regen / Round',
    [PassiveStatKey.InjuryPct]: 'Injury %',
    [PassiveStatKey.LightRegenEnabled]: 'Light Regen',
    [PassiveStatKey.GravityMinPerRound]: 'Min Gravity / Round',
    [PassiveStatKey.GravityMaxPerRound]: 'Max Gravity / Round',
    [PassiveStatKey.EnemyUnitSlimeMaxHealthBonus]: 'Enemy Slime Max Health',
    [PassiveStatKey.EnemyUnitSlimeExtraProjectiles]: 'Enemy Slime Extra Projectiles',
};

/**
 * Baseline value of passive stats that are real numbers rather than bonuses. A stat listed here previews as
 * its total (`base + add`, e.g. "Dog Bite Damage 1 -> 3") instead of a signed bonus ("+0 -> +2").
 */
export const PASSIVE_STAT_BASES: Partial<Record<PassiveStatKey, number>> = {
    [PassiveStatKey.Ability0701Damage]: DOG_BITE_BASE_DAMAGE,
};
