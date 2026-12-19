/**
 * Battle statistics: counts of what a unit has done or had done to it this battle, for stats screens only. Nothing
 * in the simulation may read them. They live on the unit (`Unit.statistics`), so they survive its death and
 * revival, and are serialized with it (omitted when empty). Add a key here to track something new.
 */
export const UNIT_STAT_KEYS = [
    /** Times this unit brought another player back from the dead. */
    'playersRevived',
    /** Times this unit was brought back from the dead. */
    'timesRevived',
] as const;

export type UnitStatKey = (typeof UNIT_STAT_KEYS)[number];

/** A missing key means 0. */
export type UnitStatistics = Partial<Record<UnitStatKey, number>>;

export function addUnitStat(unit: { statistics: UnitStatistics }, key: UnitStatKey, amount = 1): void {
    unit.statistics[key] = (unit.statistics[key] ?? 0) + amount;
}

export function unitStatisticsFromJSON(data: unknown): UnitStatistics {
    const out: UnitStatistics = {};
    for (const key of UNIT_STAT_KEYS) {
        const value = (data as UnitStatistics | undefined)?.[key];
        if (typeof value === 'number' && Number.isFinite(value) && value !== 0) out[key] = value;
    }
    return out;
}
