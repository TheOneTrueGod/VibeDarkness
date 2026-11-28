/**
 * A whole-number tuning value that ramps with how much health a unit has lost, e.g. a boss that
 * keeps fewer summons alive early in the fight and more as it is worn down.
 *
 * Data fields take `CountOrHpScaled`: a plain number is fixed; an `HpScaledCount` splits the unit's
 * lost-HP fraction into equal bands, one per listed value, first band = unhurt. `[2, 4, 6, 8]` reads 2
 * until a quarter of the HP is gone, 4 until half, 6 until three quarters, then 8.
 */

export interface HpScaledCount {
    /** One value per equal band of lost HP, from unhurt to nearly dead. Must not be empty. */
    byLostHp: readonly number[];
}

export type CountOrHpScaled = number | HpScaledCount;

/** The unit's lost-HP fraction in [0, 1] (0 when it has no max HP). */
function lostHpFraction(unit: { hp: number; maxHp: number }): number {
    if (unit.maxHp <= 0) return 0;
    return Math.max(0, Math.min(1, 1 - unit.hp / unit.maxHp));
}

/** Resolve a fixed or HP-scaled count against `unit`'s current health. */
export function resolveHpScaledCount(value: CountOrHpScaled, unit: { hp: number; maxHp: number }): number {
    if (typeof value === 'number') return value;
    const bands = value.byLostHp;
    const index = Math.min(bands.length - 1, Math.floor(lostHpFraction(unit) * bands.length));
    return bands[index] ?? 0;
}

/** The value while unhurt (first band), for tooltips. */
export function hpScaledCountAtFullHp(value: CountOrHpScaled): number {
    return typeof value === 'number' ? value : value.byLostHp[0] ?? 0;
}

/** The value in the last band, for tooltips. */
export function hpScaledCountAtLowHp(value: CountOrHpScaled): number {
    return typeof value === 'number' ? value : value.byLostHp[value.byLostHp.length - 1] ?? 0;
}
