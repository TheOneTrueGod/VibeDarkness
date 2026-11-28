import { ROUND_DURATION } from '../../../game/gameConstants';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';

export const SHIELD_OF_LIGHT_ABILITY_ID = `${formatGroupId(AbilityGroupId.Light)}05`;

/**
 * Seconds the Light spell circle plays for. The block and the HP shield do not wait for it: both start at
 * cast start, and the circle plays over the first moments of the block.
 */
export const LIGHT_SHIELD_SPELL_CIRCLE_SECONDS = 0.5;
/** Seconds the directional block lasts once the windup ends (same numbers as Create Shield). */
export const LIGHT_SHIELD_BLOCK_DURATION = 3;
/** Seconds into the block when the cast pauses: another ability ends it, a pass keeps blocking. */
export const LIGHT_SHIELD_BLOCK_INTERRUPT_AT = LIGHT_SHIELD_BLOCK_DURATION / 2;
export const LIGHT_SHIELD_HP = 20;
export const LIGHT_SHIELD_DURATION_ROUNDS = 1;
/**
 * Share of the shield's life spent at full strength before it starts draining.
 * The cast builds this with `shieldHoldThenDrain` (same inputs).
 */
export const LIGHT_SHIELD_HOLD_FRACTION = 0.5;
export const LIGHT_SHIELD_DURATION_SECONDS = LIGHT_SHIELD_DURATION_ROUNDS * ROUND_DURATION;
/** Seconds after cast before the pool starts to fall. */
export const LIGHT_SHIELD_DRAIN_DELAY_SECONDS = LIGHT_SHIELD_DURATION_SECONDS * LIGHT_SHIELD_HOLD_FRACTION;
/** Undamaged shield fades to 0 across the draining half of its life. */
export const LIGHT_SHIELD_DRAIN_PER_SECOND =
    LIGHT_SHIELD_HP / (LIGHT_SHIELD_DURATION_SECONDS - LIGHT_SHIELD_DRAIN_DELAY_SECONDS);
export const LIGHT_SHIELD_LIGHT_COST = 2;
/** Yellow shell / juice shared by the buff visual and cast VFX. */
export const LIGHT_SHIELD_COLOR = 0xffe066;
export const LIGHT_SHIELD_COLOR_INNER = 0xfff1a8;

export const LIGHT_SHIELD_FLARE_DAMAGE = 8;
export const LIGHT_SHIELD_FLARE_KNOCKBACK_TIER = 2;
export const LIGHT_SHIELD_FLARE_RADIUS = 55;
export const LIGHT_SHIELD_FLARE_TAG = 'LightShieldFlare';
