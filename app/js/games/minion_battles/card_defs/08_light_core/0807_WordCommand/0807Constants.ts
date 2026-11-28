import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';

export const WORD_COMMAND_ABILITY_ID = `${formatGroupId(AbilityGroupId.Light)}07`;

/** Pet def (`PET_DEFS`) of the Lanternites Word: Command binds. */
export const WORD_COMMAND_PET_DEF_ID = 'lanternite';
/** Only this unit can be the cast's target. */
export const WORD_COMMAND_NEST_CHARACTER_ID = 'lanternite_nest';
export const WORD_COMMAND_TARGET_LABEL = 'Lanternite Nest';

/** Bound Lanternites the caster has after a cast: a recast only replaces the fallen. */
export const WORD_COMMAND_PET_COUNT = 3;
/** Shield of Light each new Lanternite gets (no drain: it lasts until broken). */
export const WORD_COMMAND_SHIELD_HP = 20;

/** Max distance (px) from the caster to the nest's centre. */
export const WORD_COMMAND_RANGE = 300;
export const WORD_COMMAND_WINDUP = 0.75;
export const WORD_COMMAND_ACTIVE = 0.05;
/** Recovery after the word, so the new Lanternites start walking over before the caster moves on. */
export const WORD_COMMAND_COOLDOWN = 0.5;
export const WORD_COMMAND_LIGHT_COST = 2;

/** New Lanternites appear in a ring this far outside the nest's body (px). */
export const WORD_COMMAND_SPAWN_RING_INNER = 8;
export const WORD_COMMAND_SPAWN_RING_OUTER = 40;
export const WORD_COMMAND_SPAWN_MIN_SPACING = 18;

/** Light Core gold, shared with Shield of Light. */
export const WORD_COMMAND_COLOR = 0xffe066;
export const WORD_COMMAND_COLOR_CORE = 0xfffbe6;
