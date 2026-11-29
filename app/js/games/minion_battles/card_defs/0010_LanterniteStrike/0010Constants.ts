import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';

export const LANTERNITE_STRIKE_ID = `${formatGroupId(AbilityGroupId.Enemy)}10`;

/**
 * Strikes per round, one each quarter round: the strike holds a single use and a quarter-round charge restores it
 * at 0%, 25%, 50% and 75% of the round, so a Lanternite waits for the next quarter between strikes.
 */
export const LANTERNITE_STRIKE_ATTACKS_PER_ROUND = 4;
