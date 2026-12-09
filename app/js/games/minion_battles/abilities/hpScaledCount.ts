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
    /**
     * Optional uneven bands: ascending lost-HP fractions at which bands 2, 3, ... begin (length = values - 1),
     * e.g. to line the bands up with a unit's phases. Omitted = equal bands.
     */
    bandStarts?: readonly number[];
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
    const lost = lostHpFraction(unit);
    const starts = value.bandStarts;
    if (starts !== undefined) {
        let i = 0;
        // Epsilon so a unit sitting exactly on a phase threshold counts as inside the new band.
        while (i < starts.length && i < bands.length - 1 && lost + 1e-9 >= starts[i]!) i++;
        return bands[i] ?? 0;
    }
    const index = Math.min(bands.length - 1, Math.floor(lost * bands.length));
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
