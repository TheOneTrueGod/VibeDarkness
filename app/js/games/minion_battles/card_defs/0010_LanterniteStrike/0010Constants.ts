import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';

export const LANTERNITE_STRIKE_ID = `${formatGroupId(AbilityGroupId.Enemy)}10`;

/**
 * Strikes per round: the strike holds a single use that takes this fraction of a round to recover, so a
 * Lanternite waits a quarter round between strikes.
 */
export const LANTERNITE_STRIKE_ATTACKS_PER_ROUND = 4;
