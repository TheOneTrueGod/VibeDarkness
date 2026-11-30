/**
 * Winddancer core numbers and ids (plan `docs/plans/done/winddancer-core.md`). All starting values; tune here.
 */

export const WIND_BLADE_ABILITY_ID = '1701';
export const SWIFT_DASH_ABILITY_ID = '1702';
export const WIND_SLASH_ABILITY_ID = '1703';
export const GALE_SPIN_ABILITY_ID = '1704';
export const WHIRLING_EDGE_ABILITY_ID = '1705';

// Wind Slide: the short slide that opens Wind Blade, Wind Slash and Whirling Edge (`windSlide.ts`)
export const WIND_SLIDE_BODY_LENGTHS = 1.6;
export const WIND_SLIDE_DURATION = 0.36;

// Wind Blade
export const WIND_BLADE_MAX_USES = 3;
export const WIND_BLADE_DAMAGE = 5;
export const WIND_BLADE_NUDGE_PX = 6;
/** Enemies each blade passes through before it stops (`{Pierce 1}`: two hits per blade). */
export const WIND_BLADE_PIERCE = 1;
export const WIND_BLADE_MIN_RANGE = 40;
export const WIND_BLADE_RANGE = 220;
/** Each blade's launch angle off the aim line at full range; closer aims open it wider (see below). */
export const WIND_BLADE_CURVE_DEG = 28;
/** The widest a blade opens, for the closest aims: a short, fat throw. */
export const WIND_BLADE_MAX_CURVE_DEG = 135;
export const WIND_BLADE_SPEED = 480;
export const WIND_BLADE_OVERSHOOT_PX = 30;
/**
 * Path length of each blade to the aim: the arc of a full-range throw. Closer aims curve wider to fly the
 * same length, so every throw takes about the same time and the arc is the player's to shape.
 */
export const WIND_BLADE_FLIGHT_PX =
    (WIND_BLADE_RANGE * ((WIND_BLADE_CURVE_DEG * Math.PI) / 180)) / Math.sin((WIND_BLADE_CURVE_DEG * Math.PI) / 180);
export const WIND_BLADE_WINDUP = 0.25;
export const WIND_BLADE_SECOND_DELAY = 0.12;
/** The throw on its own, from its startup to the end of its cooldown (the slide comes before it). */
export const WIND_BLADE_THROW_DURATION = 0.75;
/** The whole cast: slide, then throw. */
export const WIND_BLADE_DURATION = WIND_SLIDE_DURATION + WIND_BLADE_THROW_DURATION;

// Swift Dash
export const SWIFT_DASH_MAX_USES = 2;
export const SWIFT_DASH_DISTANCE = 140;
export const SWIFT_DASH_DURATION = 0.4;
export const SWIFT_DASH_COLLISION_STEP = 4;
/** The dash's wings: length along the dash (centred on the caster) and width out from its edge, in body lengths. */
export const SWIFT_DASH_WING_LENGTH_BODY_LENGTHS = 2;
export const SWIFT_DASH_WING_WIDTH_BODY_LENGTHS = 1;
/** Share of the caster's movement an enemy on a wing slides each tick (below 1 it drifts off the back). */
export const SWIFT_DASH_WING_SLIDE_FRACTION = 0.75;

// Wind Slash
export const WIND_SLASH_MAX_USES = 4;
export const WIND_SLASH_REACH_PX = 46;
export const WIND_SLASH_SWEEP_DEG = 150;
export const WIND_SLASH_DAMAGE = 8;
export const WIND_SLASH_NUDGE_PX = 6;
/** Distinct enemies one slash can hit. */
export const WIND_SLASH_MAX_TARGETS = 2;
export const WIND_SLASH_COMBO = 1;
export const WIND_SLASH_DURATION = 0.6;

// Gale Spin
export const GALE_SPIN_MAX_USES = 1;
export const GALE_SPIN_WINDUP = 0.7;
export const GALE_SPIN_REACH_PX = 48;
export const GALE_SPIN_DAMAGE = 6;
export const GALE_SPIN_NUDGE_PX = 16;
/** Times the Cyclone blade goes round the caster. */
export const GALE_SPIN_TURNS = 2;
/** Seconds the blade takes for all its turns (the spin's Active window). */
export const GALE_SPIN_SPIN_SEC = 0.38 * GALE_SPIN_TURNS;
/** How far round the blade's head it swats an enemy projectile, in px (plus the projectile's radius). */
export const GALE_SPIN_BLOCK_REACH_PX = 14;
/** The click-to-confirm step right after the windup, just before the spin hits (one tick). */
export const GALE_SPIN_CONFIRM_SEC = 1 / 60;
/** When the spin lands: after the windup and the confirm step. */
export const GALE_SPIN_SPIN_AT = GALE_SPIN_WINDUP + GALE_SPIN_CONFIRM_SEC;
const GALE_SPIN_COOLDOWN = 0.5;
export const GALE_SPIN_DURATION = GALE_SPIN_SPIN_AT + GALE_SPIN_SPIN_SEC + GALE_SPIN_COOLDOWN;
export const GALE_SPIN_SPELL_CIRCLE_INTENSITY = 0.35;

// Whirling Edge
export const WHIRLING_EDGE_MAX_USES = 2;
export const WHIRLING_EDGE_RANGE = 160;
export const WHIRLING_EDGE_SPEED = 360;
export const WHIRLING_EDGE_DAMAGE = 8;
export const WHIRLING_EDGE_NUDGE_PX = 8;
export const WHIRLING_EDGE_MAX_HITS = 4;
export const WHIRLING_EDGE_WINDUP = 0.3;

/** Body length = the unit's diameter. */
export function bodyLengthPx(unit: { radius: number }): number {
    return 2 * unit.radius;
}
