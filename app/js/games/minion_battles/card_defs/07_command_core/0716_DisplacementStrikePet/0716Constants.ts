/**
 * Displacement Strike constants shared by the ability, the card (0715) and the Command Core research tree.
 * Kept free of engine imports so the research tree can read them without pulling in the ability module.
 */
import { ROUND_DURATION } from '../../../game/gameConstants';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';

export const DISPLACEMENT_STRIKE_PET_ABILITY_ID = `${formatGroupId(AbilityGroupId.Command)}16`;
/** The player card that commands it (0715). */
export const DISPLACEMENT_STRIKE_CARD_ID = `${formatGroupId(AbilityGroupId.Command)}15`;
export const DISPLACEMENT_STRIKE_CLONE_COUNT = 1;
/** Rounds the clone lasts (then it finishes its cast, if any, and fades). */
export const DISPLACEMENT_STRIKE_CLONE_ROUNDS = 1.5;
/** The same lifetime in seconds of game time. */
export const DISPLACEMENT_STRIKE_CLONE_SECONDS = DISPLACEMENT_STRIKE_CLONE_ROUNDS * ROUND_DURATION;
