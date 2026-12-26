import type { PetSummonSpec } from '../../../game/units/petSpawn';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';

export const WORD_COMMAND_ABILITY_ID = `${formatGroupId(AbilityGroupId.Light)}07`;

/** Pet def (`PET_DEFS`) of the Lanternites Word: Command binds. */
export const WORD_COMMAND_PET_DEF_ID = 'lanternite';
/** The only unit that can be the cast's target; anywhere else the cast takes the ground. */
export const WORD_COMMAND_NEST_CHARACTER_ID = 'lanternite_nest';
export const WORD_COMMAND_TARGET_LABEL = 'Nest or ground';

/** Bound Lanternites the caster has after a cast: a recast only replaces the fallen. */
export const WORD_COMMAND_PET_COUNT = 3;
/** Lanternites one cast on the ground summons (never past `WORD_COMMAND_PET_COUNT` in all). */
export const WORD_COMMAND_GROUND_PET_COUNT = 1;
/** Shield of Light each new Lanternite gets (no drain: it lasts until broken). */
export const WORD_COMMAND_SHIELD_HP = 20;

/** The friend Word: Command calls, also given at mission start by Lanternite Affinity (`research/characterKeywords.ts`). */
export const WORD_COMMAND_SUMMON: PetSummonSpec = {
    petDefId: WORD_COMMAND_PET_DEF_ID,
    shield: { hp: WORD_COMMAND_SHIELD_HP, theme: 'light', abilityId: WORD_COMMAND_ABILITY_ID },
};

/** Max distance (px) from the caster to the nest's centre or the ground point. */
export const WORD_COMMAND_RANGE = 150;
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
/** Marker where a ground cast will summon. */
export const WORD_COMMAND_GROUND_MARKER_RADIUS = 10;
export const WORD_COMMAND_GROUND_MARKER_ALPHA = 0.45;
