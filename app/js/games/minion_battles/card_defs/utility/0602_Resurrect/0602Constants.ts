import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';

export const RESURRECT_ABILITY_ID = `${formatGroupId(AbilityGroupId.Utility)}02`;

/** Max distance (px) from the caster to the corpse's centre. */
export const RESURRECT_RANGE = 150;
/** Share of max health the fallen player comes back with. */
export const RESURRECT_HP_FRACTION = 0.5;
export const RESURRECT_WINDUP = 1;
export const RESURRECT_ACTIVE = 0.05;
export const RESURRECT_COOLDOWN = 0.5;

export const RESURRECT_COLOR = 0xffe066;
