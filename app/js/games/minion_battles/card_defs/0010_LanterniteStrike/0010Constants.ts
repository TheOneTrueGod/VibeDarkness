import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';

export const LANTERNITE_STRIKE_ID = `${formatGroupId(AbilityGroupId.Enemy)}10`;

/** Strikes per round. Round start refills all of them (stamina recovery is a full refill). */
export const LANTERNITE_STRIKE_ATTACKS_PER_ROUND = 3;
