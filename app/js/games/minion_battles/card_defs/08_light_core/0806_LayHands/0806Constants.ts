import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';

export const LAY_HANDS_ABILITY_ID = `${formatGroupId(AbilityGroupId.Light)}06`;

export const LAY_HANDS_PUNCH_DAMAGE = 8;
/** Damage of the light projectile the locked emitter turns into. */
export const LAY_HANDS_LIGHT_DAMAGE = 6;
export const LAY_HANDS_LIGHT_RADIUS = 6;
/** px/s. */
export const LAY_HANDS_LIGHT_SPEED = 420;
/** Flight range from the emitter (px): crosses the 5x5 reach and carries on past the target. */
export const LAY_HANDS_LIGHT_RANGE = 260;
/** Punch lunge is 10 px; Lay Hands triples it. */
export const LAY_HANDS_LUNGE_DISTANCE = 30;
export const LAY_HANDS_RANGE = 30;
export const LAY_HANDS_THICKNESS = 20;
export const LAY_HANDS_MAX_USES = 4;

export const LAY_HANDS_WINDUP = 0.2;
export const LAY_HANDS_ACTIVE = 0.2;
export const LAY_HANDS_COOLDOWN = 0.8;
/** Fraction of the strike window at which both the punch and the light projectile's launch land. */
export const LAY_HANDS_IMPACT_AT = 0.75;

/** Juice palette: warm gold. */
export const LAY_HANDS_COLOR = 0xffe066;
/** Size (px) of the ring that draws the emitter's light inward before it launches. */
export const LAY_HANDS_GATHER_RADIUS = 30;
